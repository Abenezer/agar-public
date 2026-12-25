import { describe, expect, it } from 'vitest'

import { createApp } from '../src/app.ts'
import type { RateLimitConfig } from '../src/config.ts'
import { createMemorySessionStore } from '../src/session-store.ts'
import type { PayrollRuntime } from '../src/runtime.ts'

const NOW = Date.UTC(2026, 0, 1, 12, 0, 0)

function fakeRuntime(): PayrollRuntime {
  return {
    async runTurn() {
      return { text: '', toolCalls: [] }
    },
    async *streamTurn() {
      yield { type: 'done', text: '', toolCalls: [] }
    },
    async *streamEstimate() {
      yield { type: 'done', text: '' }
    },
    async close() {},
  }
}

interface TestAppOverrides {
  now?: () => number
  rateLimit?: Partial<RateLimitConfig>
  trustedProxyHeader?: string
  enableDevChat?: boolean
  cookieSecure?: boolean
  runtime?: PayrollRuntime
}

function testApp(overrides: TestAppOverrides = {}) {
  return createApp({
    runtime: overrides.runtime ?? fakeRuntime(),
    store: createMemorySessionStore(),
    corsOrigins: ['http://localhost:5173'],
    rateLimit: {
      windowHours: 24,
      visitorLimit: 6,
      ipLimit: 30,
      maxConcurrentTurns: 4,
      ...overrides.rateLimit,
    },
    trustedProxyHeader: overrides.trustedProxyHeader,
    enableDevChat: overrides.enableDevChat ?? false,
    cookieSecure: overrides.cookieSecure,
    now: overrides.now ?? (() => NOW),
  })
}

function cookieFrom(response: Response): string {
  const header = response.headers.get('set-cookie')
  if (!header) throw new Error('missing set-cookie header')
  return header.split(';')[0]!
}

describe('public quota endpoint', () => {
  it('issues a signed anon_id cookie and reports the remaining quota', async () => {
    const app = testApp()

    const response = await app.request('/v1/public/quota')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/^anon_id=[^;]+;/)
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).toContain('Max-Age=2592000')
  })
})

function estimateRequest(
  cookie: string | undefined,
  extraHeaders: Record<string, string> = {},
): RequestInit {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...extraHeaders,
  }
  if (cookie) headers.cookie = cookie
  return {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'What is my severance?' }],
    }),
  }
}

describe('public estimate rate limiting', () => {
  it('allows six turns per visitor per UTC day, then rejects with 429 and quota headers', async () => {
    const app = testApp()
    const quotaResponse = await app.request('/v1/public/quota')
    const cookie = cookieFrom(quotaResponse)
    const resetEpoch = String(Date.UTC(2026, 0, 2) / 1000)

    for (let i = 0; i < 6; i += 1) {
      const response = await app.request(
        '/v1/public/estimate',
        estimateRequest(cookie),
      )
      expect(response.status).toBe(200)
      await response.text()
      expect(response.headers.get('x-ratelimit-limit')).toBe('6')
      expect(response.headers.get('x-ratelimit-remaining')).toBe(
        String(5 - i),
      )
      expect(response.headers.get('x-ratelimit-reset')).toBe(resetEpoch)
    }

    const rejected = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(rejected.status).toBe(429)
    expect(await rejected.json()).toEqual({
      error:
        'You have used all 6 requests for this period. Try again at 2026-01-02T00:00:00.000Z.',
      code: 'visitor_limit',
      resetAt: '2026-01-02T00:00:00.000Z',
    })
    expect(rejected.headers.get('retry-after')).toBe('43200')
    expect(rejected.headers.get('x-ratelimit-remaining')).toBe('0')
    expect(rejected.headers.get('set-cookie')).toBeNull()

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 0,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('does not consume quota for invalid requests', async () => {
    const app = testApp()
    const quotaResponse = await app.request('/v1/public/quota')
    const cookie = cookieFrom(quotaResponse)

    for (let i = 0; i < 8; i += 1) {
      const invalid = await app.request('/v1/public/estimate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ messages: [] }),
      })
      expect(invalid.status).toBe(400)
    }

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('mints a new anon_id for missing or tampered cookies instead of reusing them', async () => {
    const app = testApp()
    const quotaResponse = await app.request('/v1/public/quota')
    const cookie = cookieFrom(quotaResponse)

    for (let i = 0; i < 6; i += 1) {
      const response = await app.request(
        '/v1/public/estimate',
        estimateRequest(cookie),
      )
      await response.text()
    }
    const exhausted = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(exhausted.status).toBe(429)

    const tampered = `${cookie}tampered`
    const fresh = await app.request(
      '/v1/public/estimate',
      estimateRequest(tampered),
    )
    expect(fresh.status).toBe(200)
    await fresh.text()
    const newCookie = cookieFrom(fresh)
    expect(newCookie).not.toBe(cookie)

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie: newCookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 5,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })
})

async function freshCookie(app: ReturnType<typeof testApp>): Promise<string> {
  return cookieFrom(await app.request('/v1/public/quota'))
}

describe('per-IP backstop', () => {
  it('rejects fresh visitor cookies from one IP once the IP limit is reached without consuming their quota', async () => {
    const app = testApp({ rateLimit: { ipLimit: 2 } })
    const cookieA = await freshCookie(app)
    const cookieB = await freshCookie(app)
    const cookieC = await freshCookie(app)

    for (const cookie of [cookieA, cookieB]) {
      const allowed = await app.request(
        '/v1/public/estimate',
        estimateRequest(cookie),
      )
      expect(allowed.status).toBe(200)
      await allowed.text()
    }

    const rejected = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookieC),
    )
    expect(rejected.status).toBe(429)
    expect(await rejected.json()).toEqual({
      error:
        'Too many requests from this network. Try again at 2026-01-02T00:00:00.000Z.',
      code: 'ip_limit',
      resetAt: '2026-01-02T00:00:00.000Z',
    })
    expect(rejected.headers.get('x-ratelimit-remaining')).toBe('6')
    expect(rejected.headers.get('retry-after')).toBe('43200')

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie: cookieC },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('uses the configured trusted proxy header and ignores forwarded headers when none is configured', async () => {
    const proxied = testApp({
      rateLimit: { ipLimit: 1 },
      trustedProxyHeader: 'x-forwarded-for',
    })
    const first = await freshCookie(proxied)
    const second = await freshCookie(proxied)
    const third = await freshCookie(proxied)

    const allowed = await proxied.request(
      '/v1/public/estimate',
      estimateRequest(first, { 'x-forwarded-for': '1.1.1.1' }),
    )
    expect(allowed.status).toBe(200)
    await allowed.text()

    // Spoofed prefix must not matter: the rightmost entry is the proxy-observed client.
    const sameIp = await proxied.request(
      '/v1/public/estimate',
      estimateRequest(second, { 'x-forwarded-for': '9.9.9.9, 1.1.1.1' }),
    )
    expect(sameIp.status).toBe(429)
    expect((await sameIp.json()) as { code: string }).toMatchObject({
      code: 'ip_limit',
    })

    const otherIp = await proxied.request(
      '/v1/public/estimate',
      estimateRequest(third, { 'x-forwarded-for': '2.2.2.2' }),
    )
    expect(otherIp.status).toBe(200)
    await otherIp.text()

    const unproxied = testApp({ rateLimit: { ipLimit: 1 } })
    const fourth = await freshCookie(unproxied)
    const fifth = await freshCookie(unproxied)
    const firstUnproxied = await unproxied.request(
      '/v1/public/estimate',
      estimateRequest(fourth, { 'x-forwarded-for': '1.1.1.1' }),
    )
    expect(firstUnproxied.status).toBe(200)
    await firstUnproxied.text()
    const secondUnproxied = await unproxied.request(
      '/v1/public/estimate',
      estimateRequest(fifth, { 'x-forwarded-for': '2.2.2.2' }),
    )
    expect(secondUnproxied.status).toBe(429)
  })
})

describe('rate-limit windows', () => {
  it('resets the visitor quota at 00:00 UTC', async () => {
    let now = Date.UTC(2026, 0, 1, 23, 59, 0)
    const app = testApp({ now: () => now })
    const cookie = await freshCookie(app)

    for (let i = 0; i < 6; i += 1) {
      const response = await app.request(
        '/v1/public/estimate',
        estimateRequest(cookie),
      )
      await response.text()
    }
    const rejected = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(rejected.status).toBe(429)
    expect(rejected.headers.get('retry-after')).toBe('60')

    now = Date.UTC(2026, 0, 2, 0, 0, 0)
    const quota = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-03T00:00:00.000Z',
    })
    const allowedAgain = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(allowedAgain.status).toBe(200)
    await allowedAgain.text()
  })

  it('divides UTC days into shorter configured windows', async () => {
    let now = Date.UTC(2026, 0, 1, 4, 59, 0)
    const app = testApp({
      now: () => now,
      rateLimit: { windowHours: 5 },
    })
    const cookie = await freshCookie(app)

    const beforeBoundary = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await beforeBoundary.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-01T05:00:00.000Z',
    })

    for (let i = 0; i < 6; i += 1) {
      const response = await app.request(
        '/v1/public/estimate',
        estimateRequest(cookie),
      )
      await response.text()
    }
    const rejected = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(rejected.headers.get('retry-after')).toBe('60')

    now = Date.UTC(2026, 0, 1, 5, 0, 0)
    const afterBoundary = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await afterBoundary.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-01T10:00:00.000Z',
    })

    now = Date.UTC(2026, 0, 1, 21, 0, 0)
    const lastWindow = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await lastWindow.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })
})

describe('global concurrency cap', () => {
  it('rejects over the cap without consuming quota and releases the slot when the stream finishes', async () => {
    let releaseGate: (() => void) | undefined
    let markStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    let estimateCalls = 0
    const runtime: PayrollRuntime = {
      async runTurn() {
        return { text: '', toolCalls: [] }
      },
      async *streamTurn() {
        yield { type: 'done', text: '', toolCalls: [] }
      },
      async *streamEstimate() {
        estimateCalls += 1
        if (estimateCalls === 1) {
          markStarted?.()
          await new Promise<void>((resolve) => {
            releaseGate = resolve
          })
        }
        yield { type: 'done', text: '' }
      },
      async close() {},
    }
    const app = testApp({
      runtime,
      rateLimit: { maxConcurrentTurns: 1 },
    })
    const cookieA = await freshCookie(app)
    const cookieB = await freshCookie(app)

    const first = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookieA),
    )
    expect(first.status).toBe(200)
    await started

    const busy = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookieB),
    )
    expect(busy.status).toBe(429)
    expect(await busy.json()).toEqual({
      error: 'The estimator is busy right now. Please try again in a moment.',
      code: 'busy',
    })
    expect(busy.headers.get('retry-after')).toBe('5')
    expect(busy.headers.get('x-ratelimit-remaining')).toBe('6')

    const quotaB = await app.request('/v1/public/quota', {
      headers: { cookie: cookieB },
    })
    expect(await quotaB.json()).toEqual({
      limit: 6,
      remaining: 6,
      resetAt: '2026-01-02T00:00:00.000Z',
    })

    releaseGate?.()
    await first.text()

    const retried = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookieB),
    )
    expect(retried.status).toBe(200)
    await retried.text()
  })

  it('counts a turn that fails mid-stream against quota and releases the slot', async () => {
    const runtime: PayrollRuntime = {
      async runTurn() {
        return { text: '', toolCalls: [] }
      },
      async *streamTurn() {
        yield { type: 'done', text: '', toolCalls: [] }
      },
      async *streamEstimate() {
        yield { type: 'done', text: '' }
        throw new Error('model exploded')
      },
      async close() {},
    }
    const app = testApp({ runtime })
    const cookie = await freshCookie(app)

    const response = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(response.status).toBe(200)
    const body = await response.text()
    expect(body).toContain('event: error')

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 5,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('counts an aborted stream against quota and releases the concurrency slot', async () => {
    let releaseGate: (() => void) | undefined
    let markStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    let estimateCalls = 0
    const runtime: PayrollRuntime = {
      async runTurn() {
        return { text: '', toolCalls: [] }
      },
      async *streamTurn() {
        yield { type: 'done', text: '', toolCalls: [] }
      },
      async *streamEstimate() {
        estimateCalls += 1
        if (estimateCalls === 1) {
          markStarted?.()
          yield { type: 'message-delta', delta: 'Partial answer' }
          await new Promise<void>((resolve) => {
            releaseGate = resolve
          })
        }
        yield { type: 'done', text: '' }
      },
      async close() {},
    }
    const app = testApp({
      runtime,
      rateLimit: { maxConcurrentTurns: 1 },
    })
    const cookie = await freshCookie(app)

    const response = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(response.status).toBe(200)
    await started
    await response.body?.cancel()
    releaseGate?.()
    await new Promise((resolve) => setTimeout(resolve, 0))

    const quota = await app.request('/v1/public/quota', {
      headers: { cookie },
    })
    expect(await quota.json()).toEqual({
      limit: 6,
      remaining: 5,
      resetAt: '2026-01-02T00:00:00.000Z',
    })

    const next = await app.request(
      '/v1/public/estimate',
      estimateRequest(cookie),
    )
    expect(next.status).toBe(200)
    await next.text()
  })
})

describe('dev chat gating', () => {
  it('does not mount /v1/sessions routes unless ENABLE_DEV_CHAT is on', async () => {
    const app = testApp()
    const create = await app.request('/v1/sessions', { method: 'POST' })
    expect(create.status).toBe(404)

    const enqueue = await app.request('/v1/sessions/anything/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'hello' }),
    })
    expect(enqueue.status).toBe(404)

    expect((await app.request('/health')).status).toBe(200)
  })

  it('serves /v1/sessions routes when enabled', async () => {
    const app = testApp({ enableDevChat: true })
    const create = await app.request('/v1/sessions', { method: 'POST' })
    expect(create.status).toBe(201)
    const session = (await create.json()) as { id: string }
    expect(session.id).toBeTruthy()
  })
})

describe('anon_id cookie flags', () => {
  it('sets Secure when configured and ignores untrusted forwarded proto headers', async () => {
    const forced = testApp({ cookieSecure: true })
    const forcedCookie = (await forced.request('/v1/public/quota')).headers.get(
      'set-cookie',
    )
    expect(forcedCookie).toContain('Secure')

    const proxied = testApp()
    const proxiedCookie = (
      await proxied.request('/v1/public/quota', {
        headers: { 'x-forwarded-proto': 'https' },
      })
    ).headers.get('set-cookie')
    expect(proxiedCookie).not.toContain('Secure')

    const local = testApp()
    const localCookie = (
      await local.request('/v1/public/quota')
    ).headers.get('set-cookie')
    expect(localCookie).not.toContain('Secure')
  })
})
