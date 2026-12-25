import type { RateLimitConfig } from './config.ts'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const PRUNE_INTERVAL_MS = 60 * 1000
const BUSY_RETRY_AFTER_SECONDS = 5

export interface QuotaSnapshot {
  limit: number
  remaining: number
  resetAt: number
}

export type AdmissionResult =
  | {
      allowed: true
      quota: QuotaSnapshot
      release: () => void
    }
  | {
      allowed: false
      reason: 'visitor_limit' | 'ip_limit' | 'busy'
      quota: QuotaSnapshot
      retryAfterSeconds: number
    }

export interface RateLimiter {
  quota(visitorId: string, nowMs: number): QuotaSnapshot
  acquire(input: {
    visitorId: string
    ipKey: string
    nowMs: number
  }): AdmissionResult
}

interface CounterEntry {
  windowEnd: number
  count: number
}

interface Window {
  start: number
  end: number
}

/**
 * Fixed windows anchored to UTC. Windows up to a day start at UTC midnight
 * and divide the day (5h -> 00, 05, 10, 15, 20, last window 4h) so resets stay
 * predictable. Longer windows anchor to Unix epoch multiples.
 */
function windowAt(nowMs: number, windowHours: number): Window {
  const windowMs = windowHours * HOUR_MS
  if (windowMs <= DAY_MS) {
    const dayStart = Math.floor(nowMs / DAY_MS) * DAY_MS
    const offset = nowMs - dayStart
    const index = Math.floor(offset / windowMs)
    const start = dayStart + index * windowMs
    return { start, end: Math.min(start + windowMs, dayStart + DAY_MS) }
  }
  const index = Math.floor(nowMs / windowMs)
  return { start: index * windowMs, end: (index + 1) * windowMs }
}

function readCount(
  counters: Map<string, CounterEntry>,
  key: string,
  window: Window,
): number {
  const entry = counters.get(key)
  if (!entry || entry.windowEnd !== window.end) return 0
  return entry.count
}

export function createRateLimiter(config: RateLimitConfig): RateLimiter {
  const visitorCounters = new Map<string, CounterEntry>()
  const ipCounters = new Map<string, CounterEntry>()
  let activeTurns = 0
  let lastPrunedAt = 0

  function snapshot(used: number, window: Window): QuotaSnapshot {
    return {
      limit: config.visitorLimit,
      remaining: Math.max(0, config.visitorLimit - used),
      resetAt: window.end,
    }
  }

  function retryAfterSeconds(nowMs: number, window: Window): number {
    return Math.max(1, Math.ceil((window.end - nowMs) / 1000))
  }

  function prune(nowMs: number): void {
    if (nowMs - lastPrunedAt < PRUNE_INTERVAL_MS) return
    lastPrunedAt = nowMs
    for (const counters of [visitorCounters, ipCounters]) {
      for (const [key, entry] of counters) {
        if (entry.windowEnd <= nowMs) counters.delete(key)
      }
    }
  }

  return {
    quota(visitorId, nowMs) {
      prune(nowMs)
      const window = windowAt(nowMs, config.windowHours)
      const used = readCount(visitorCounters, visitorId, window)
      return snapshot(used, window)
    },

    acquire({ visitorId, ipKey, nowMs }) {
      prune(nowMs)
      const window = windowAt(nowMs, config.windowHours)
      const visitorUsed = readCount(visitorCounters, visitorId, window)
      const quota = snapshot(visitorUsed, window)

      if (visitorUsed >= config.visitorLimit) {
        return {
          allowed: false,
          reason: 'visitor_limit',
          quota,
          retryAfterSeconds: retryAfterSeconds(nowMs, window),
        }
      }

      const ipUsed = readCount(ipCounters, ipKey, window)
      if (ipUsed >= config.ipLimit) {
        return {
          allowed: false,
          reason: 'ip_limit',
          quota,
          retryAfterSeconds: retryAfterSeconds(nowMs, window),
        }
      }

      if (activeTurns >= config.maxConcurrentTurns) {
        return {
          allowed: false,
          reason: 'busy',
          quota,
          retryAfterSeconds: BUSY_RETRY_AFTER_SECONDS,
        }
      }

      const nextVisitorUsed = visitorUsed + 1
      visitorCounters.set(visitorId, {
        windowEnd: window.end,
        count: nextVisitorUsed,
      })
      ipCounters.set(ipKey, { windowEnd: window.end, count: ipUsed + 1 })
      activeTurns += 1

      let released = false
      return {
        allowed: true,
        quota: snapshot(nextVisitorUsed, window),
        release() {
          if (released) return
          released = true
          activeTurns = Math.max(0, activeTurns - 1)
        },
      }
    },
  }
}
