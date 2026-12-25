import type { PublicEstimateMessage } from './schema.ts'
import { createPublicSseParser, type PublicStreamEvent } from './sse.ts'

export interface PublicQuota {
  limit: number
  remaining: number
  resetAt: string
}

export interface EstimateErrorDetails {
  status: number
  code?: string
  quota?: PublicQuota
}

export class EstimateRequestError extends Error {
  status: number
  code?: string
  quota?: PublicQuota

  constructor(message: string, details: EstimateErrorDetails) {
    super(message)
    this.name = 'EstimateRequestError'
    this.status = details.status
    this.code = details.code
    this.quota = details.quota
  }
}

function parseHeaderInt(
  headers: Headers,
  name: string,
): number | undefined {
  const raw = headers.get(name)
  if (raw === null) return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

export function quotaFromHeaders(headers: Headers): PublicQuota | null {
  const limit = parseHeaderInt(headers, 'x-ratelimit-limit')
  const remaining = parseHeaderInt(headers, 'x-ratelimit-remaining')
  const resetEpoch = parseHeaderInt(headers, 'x-ratelimit-reset')
  if (limit === undefined || remaining === undefined || resetEpoch === undefined) {
    return null
  }
  return {
    limit,
    remaining,
    resetAt: new Date(resetEpoch * 1000).toISOString(),
  }
}

function isValidQuota(value: unknown): value is PublicQuota {
  if (typeof value !== 'object' || value === null) return false
  const quota = value as Partial<PublicQuota>
  return (
    typeof quota.limit === 'number' &&
    Number.isFinite(quota.limit) &&
    typeof quota.remaining === 'number' &&
    Number.isFinite(quota.remaining) &&
    typeof quota.resetAt === 'string' &&
    !Number.isNaN(new Date(quota.resetAt).getTime())
  )
}

export function quotaEndpointFor(endpoint: string): string {
  const publicEstimate = '/v1/public/estimate'
  if (endpoint.endsWith(publicEstimate)) {
    return `${endpoint.slice(0, -publicEstimate.length)}/v1/public/quota`
  }
  return '/v1/public/quota'
}

interface ErrorPayload {
  error?: unknown
  code?: unknown
  resetAt?: unknown
}

async function readError(response: Response): Promise<EstimateRequestError> {
  const text = await response.text().catch(() => '')
  let parsed: ErrorPayload | null = null
  try {
    parsed = JSON.parse(text) as ErrorPayload
  } catch {
    // Not JSON; fall through to raw text.
  }

  const serverError =
    typeof parsed?.error === 'string' ? parsed.error : undefined
  const code = typeof parsed?.code === 'string' ? parsed.code : undefined
  const headerQuota = quotaFromHeaders(response.headers)
  const bodyResetAt =
    typeof parsed?.resetAt === 'string' && parsed.resetAt.length > 0
      ? parsed.resetAt
      : undefined
  const quota = headerQuota
    ? bodyResetAt
      ? { ...headerQuota, resetAt: bodyResetAt }
      : headerQuota
    : undefined

  let message = serverError
  if (!message) {
    if (response.status === 429) {
      message =
        'Lots of people are asking right now. Please wait a moment and try again.'
    } else if (response.status >= 500) {
      message = 'The assistant had a hiccup. Please try again in a moment.'
    } else {
      message = text || `Request failed (${response.status})`
    }
  }

  return new EstimateRequestError(message, {
    status: response.status,
    code,
    quota,
  })
}

export interface StreamEstimateOptions {
  endpoint: string
  messages: PublicEstimateMessage[]
  signal?: AbortSignal
  onResponse?: (response: Response) => void
  onEvent: (event: PublicStreamEvent) => void
}

export async function streamEstimate({
  endpoint,
  messages,
  signal,
  onResponse,
  onEvent,
}: StreamEstimateOptions): Promise<void> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ messages }),
    signal,
  })

  onResponse?.(response)

  if (!response.ok) {
    throw await readError(response)
  }
  if (!response.body) {
    throw new EstimateRequestError('Streaming is not supported here.', {
      status: response.status,
    })
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const parser = createPublicSseParser()

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      for (const event of parser.feed(decoder.decode(value, { stream: true }))) {
        onEvent(event)
      }
    }
    for (const event of parser.feed(decoder.decode())) onEvent(event)
    for (const event of parser.flush()) onEvent(event)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export interface FetchPublicQuotaOptions {
  endpoint: string
  signal?: AbortSignal
}

export async function fetchPublicQuota({
  endpoint,
  signal,
}: FetchPublicQuotaOptions): Promise<PublicQuota> {
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
    signal,
  })
  if (!response.ok) {
    throw await readError(response)
  }
  const data: unknown = await response.json()
  if (!isValidQuota(data)) {
    throw new Error('Invalid quota response.')
  }
  return data
}
