import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Context } from 'hono'

export const ANON_ID_COOKIE = 'anon_id'
export const ANON_ID_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

export interface MintedAnonId {
  id: string
  cookieValue: string
}

export interface AnonIdSigner {
  mint(): MintedAnonId
  verify(cookieValue: string | undefined): string | null
}

/**
 * Anonymous visitor IDs are random IDs signed with HMAC-SHA256. The browser
 * only ever holds the signed cookie value; the unsigned id is what rate-limit
 * counters are keyed by, so a client cannot forge arbitrary keys.
 */
export function createAnonIdSigner(secret: string): AnonIdSigner {
  function sign(id: string): string {
    return createHmac('sha256', secret).update(id).digest('base64url')
  }

  return {
    mint() {
      const id = randomBytes(16).toString('base64url')
      return { id, cookieValue: `${id}.${sign(id)}` }
    },

    verify(cookieValue) {
      if (!cookieValue) return null
      const dot = cookieValue.lastIndexOf('.')
      if (dot <= 0 || dot === cookieValue.length - 1) return null

      const id = cookieValue.slice(0, dot)
      const signature = cookieValue.slice(dot + 1)
      const expected = sign(id)
      const actualBuffer = Buffer.from(signature)
      const expectedBuffer = Buffer.from(expected)
      if (
        actualBuffer.length !== expectedBuffer.length ||
        !timingSafeEqual(actualBuffer, expectedBuffer)
      ) {
        return null
      }
      return id
    },
  }
}

export function resolveAnonSecret(secret: string | undefined): string {
  if (secret && secret.length > 0) return secret
  return randomBytes(32).toString('hex')
}

/**
 * Reads the client IP from the configured trusted proxy header, falling back
 * to the socket peer address. Forwarded headers are ignored unless a proxy
 * header was explicitly configured, so clients cannot spoof their IP.
 */
export function resolveClientIp(
  c: Context,
  trustedProxyHeader: string | undefined,
): string {
  if (trustedProxyHeader) {
    const raw = c.req.header(trustedProxyHeader)
    if (raw) {
      const entries = raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
      if (entries.length > 0) {
        const client =
          trustedProxyHeader === 'x-forwarded-for'
            ? entries[entries.length - 1]
            : entries[0]
        if (client) return client
      }
    }
  }

  const env = c.env as
    | { incoming?: { socket?: { remoteAddress?: string } } }
    | undefined
  return env?.incoming?.socket?.remoteAddress ?? 'unknown'
}

export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(ip).digest('base64url')
}
