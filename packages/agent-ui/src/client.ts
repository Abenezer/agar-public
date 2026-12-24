import type { PublicEstimateMessage } from './schema.ts'
import { createPublicSseParser, type PublicStreamEvent } from './sse.ts'

export class EstimateRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EstimateRequestError'
  }
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  if (response.status === 429) {
    return 'Lots of people are asking right now. Please wait a moment and try again.'
  }
  if (response.status >= 500) {
    return 'The assistant had a hiccup. Please try again in a moment.'
  }
  try {
    const data = JSON.parse(text) as { error?: unknown }
    if (typeof data.error === 'string') return data.error
  } catch {
    // Not JSON; fall through to raw text.
  }
  return text || `Request failed (${response.status})`
}

export interface StreamEstimateOptions {
  endpoint: string
  messages: PublicEstimateMessage[]
  signal?: AbortSignal
  onEvent: (event: PublicStreamEvent) => void
}

export async function streamEstimate({
  endpoint,
  messages,
  signal,
  onEvent,
}: StreamEstimateOptions): Promise<void> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages }),
    signal,
  })

  if (!response.ok) {
    throw new EstimateRequestError(await readError(response))
  }
  if (!response.body) {
    throw new EstimateRequestError('Streaming is not supported here.')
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
