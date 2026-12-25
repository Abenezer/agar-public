import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  EstimateRequestError,
  fetchPublicQuota,
  quotaEndpointFor,
  quotaFromHeaders,
  streamEstimate,
} from '../src/client.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('quotaEndpointFor', () => {
  it('maps the public estimate endpoint to the quota endpoint', () => {
    expect(quotaEndpointFor('/v1/public/estimate')).toBe('/v1/public/quota')
    expect(quotaEndpointFor('https://api.example.com/v1/public/estimate')).toBe(
      'https://api.example.com/v1/public/quota',
    )
  })
})

describe('quotaFromHeaders', () => {
  it('parses limit, remaining, and reset epoch headers', () => {
    const headers = new Headers({
      'x-ratelimit-limit': '6',
      'x-ratelimit-remaining': '4',
      'x-ratelimit-reset': String(Date.UTC(2026, 0, 2) / 1000),
    })
    expect(quotaFromHeaders(headers)).toEqual({
      limit: 6,
      remaining: 4,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
  })

  it('returns null when any quota header is missing', () => {
    expect(quotaFromHeaders(new Headers())).toBeNull()
    expect(
      quotaFromHeaders(new Headers({ 'x-ratelimit-limit': '6' })),
    ).toBeNull()
  })
})

describe('fetchPublicQuota', () => {
  it('fetches and validates the quota response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          limit: 6,
          remaining: 2,
          resetAt: '2026-01-02T00:00:00.000Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      fetchPublicQuota({ endpoint: '/v1/public/quota' }),
    ).resolves.toEqual({
      limit: 6,
      remaining: 2,
      resetAt: '2026-01-02T00:00:00.000Z',
    })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/v1/public/quota')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('same-origin')
  })

  it('rejects malformed quota payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ limit: 6 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    )
    await expect(
      fetchPublicQuota({ endpoint: '/v1/public/quota' }),
    ).rejects.toThrow('Invalid quota response.')
  })
})

describe('streamEstimate errors', () => {
  const messages = [{ role: 'user' as const, content: 'hello' }]

  it('uses the server error message and quota details for a 429', async () => {
    const resetAt = '2026-01-02T00:00:00.000Z'
    const onResponse = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'You have used all 6 requests for this period.',
            code: 'visitor_limit',
            resetAt,
          }),
          {
            status: 429,
            headers: {
              'content-type': 'application/json',
              'x-ratelimit-limit': '6',
              'x-ratelimit-remaining': '0',
              'x-ratelimit-reset': String(Date.parse(resetAt) / 1000),
            },
          },
        ),
      ),
    )

    const error = await streamEstimate({
      endpoint: '/v1/public/estimate',
      messages,
      onResponse,
      onEvent: vi.fn(),
    }).catch((caught: unknown) => caught)

    expect(onResponse).toHaveBeenCalledTimes(1)
    expect(error).toBeInstanceOf(EstimateRequestError)
    expect(error).toMatchObject({
      message: 'You have used all 6 requests for this period.',
      status: 429,
      code: 'visitor_limit',
      quota: { limit: 6, remaining: 0, resetAt },
    })
  })

  it('falls back to friendly copy when an error has no JSON body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('oops', { status: 500 })),
    )
    const error = await streamEstimate({
      endpoint: '/v1/public/estimate',
      messages,
      onEvent: vi.fn(),
    }).catch((caught: unknown) => caught)
    expect(error).toMatchObject({
      message: 'The assistant had a hiccup. Please try again in a moment.',
      status: 500,
    })
  })
})
