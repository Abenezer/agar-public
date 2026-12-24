import {
  breakdownSchema,
  publicSseEventSchemas,
  type BreakdownPayload,
  type PublicToolCall,
} from './schema.ts'

export type PublicStreamEvent =
  | { type: 'breakdown'; breakdown: BreakdownPayload }
  | ({ type: 'tool-call' } & PublicToolCall)
  | { type: 'message'; delta: string }
  | { type: 'done'; suggestions?: string[] }
  | { type: 'error'; error: string }

export interface PublicSseParser {
  feed(chunk: string): PublicStreamEvent[]
  flush(): PublicStreamEvent[]
}

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data)
  } catch {
    return undefined
  }
}

function parseBlock(block: string): PublicStreamEvent | null {
  let eventName = 'message'
  const dataLines: string[] = []

  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue

    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)

    if (field === 'event') {
      eventName = value
    } else if (field === 'data') {
      dataLines.push(value)
    }
  }

  if (dataLines.length === 0) return null
  const data = parseJson(dataLines.join('\n'))
  if (data === undefined) return null

  if (eventName === 'breakdown') {
    const parsed = publicSseEventSchemas.breakdown.safeParse(data)
    return parsed.success ? { type: 'breakdown', breakdown: parsed.data } : null
  }
  if (eventName === 'tool-call') {
    const parsed = publicSseEventSchemas.toolCall.safeParse(data)
    return parsed.success
      ? { type: 'tool-call', name: parsed.data.name, input: parsed.data.input }
      : null
  }
  if (eventName === 'message') {
    const parsed = publicSseEventSchemas.message.safeParse(data)
    return parsed.success ? { type: 'message', delta: parsed.data.delta } : null
  }
  if (eventName === 'done') {
    const parsed = publicSseEventSchemas.done.safeParse(data)
    return parsed.success
      ? { type: 'done', ...(parsed.data.suggestions ? { suggestions: parsed.data.suggestions } : {}) }
      : null
  }
  if (eventName === 'error') {
    const parsed = publicSseEventSchemas.error.safeParse(data)
    return parsed.success ? { type: 'error', error: parsed.data.error } : null
  }

  return null
}

export function createPublicSseParser(): PublicSseParser {
  let buffer = ''
  let pendingCR = false

  function drain(): PublicStreamEvent[] {
    const events: PublicStreamEvent[] = []
    let boundary = buffer.indexOf('\n\n')
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      const event = parseBlock(block)
      if (event) events.push(event)
      boundary = buffer.indexOf('\n\n')
    }
    return events
  }

  return {
    feed(chunk) {
      const combined = pendingCR ? `\r${chunk}` : chunk
      pendingCR = combined.endsWith('\r')
      const input = pendingCR ? combined.slice(0, -1) : combined
      buffer += input.replace(/\r\n?/g, '\n')
      return drain()
    },

    flush() {
      if (pendingCR) {
        buffer += '\n'
        pendingCR = false
      }
      const events = drain()
      if (buffer.trim().length > 0) {
        const event = parseBlock(buffer)
        if (event) events.push(event)
      }
      buffer = ''
      return events
    },
  }
}

// Keeps the breakdown schema re-exported through this module for callers
// that only need to parse tokens alongside validating payloads.
export { breakdownSchema }
