export interface ToolCall {
  name: string
  input: unknown
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  toolCalls?: ToolCall[]
}

export interface ChatSession {
  id: string
  messages: ChatMessage[]
  createdAt: string
  updatedAt: string
}

export type ChatStreamEvent =
  | { type: 'text-delta'; delta: string }
  | { type: 'tool-call'; name: string; input: unknown }
  | { type: 'done'; message: ChatMessage }
  | { type: 'error'; error: string }

export interface ChatClient {
  createSession(): Promise<ChatSession>
  getSession(id: string): Promise<ChatSession | null>
  sendMessage(
    sessionId: string,
    content: string,
    onEvent: (event: ChatStreamEvent) => void,
  ): Promise<void>
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')
  try {
    const data = JSON.parse(text) as { error?: unknown }
    if (typeof data.error === 'string') return data.error
  } catch {
    // Not JSON; fall through to raw text.
  }
  return text || `Request failed (${response.status})`
}

export function createChatClient(baseUrl: string): ChatClient {
  const root = baseUrl.replace(/\/$/, '')

  return {
    async createSession() {
      const response = await fetch(`${root}/v1/sessions`, { method: 'POST' })
      if (!response.ok) throw new Error(await readError(response))
      return (await response.json()) as ChatSession
    },

    async getSession(id) {
      const response = await fetch(
        `${root}/v1/sessions/${encodeURIComponent(id)}`,
      )
      if (response.status === 404) return null
      if (!response.ok) throw new Error(await readError(response))
      return (await response.json()) as ChatSession
    },

    async sendMessage(sessionId, content, onEvent) {
      const response = await fetch(
        `${root}/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ content }),
        },
      )
      if (!response.ok) throw new Error(await readError(response))
      if (!response.body) throw new Error('Streaming is not supported here.')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          let boundary = buffer.indexOf('\n\n')
          while (boundary !== -1) {
            const block = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)

            const dataLines = block
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart())

            if (dataLines.length > 0) {
              const event = JSON.parse(dataLines.join('\n')) as ChatStreamEvent
              onEvent(event)
            }

            boundary = buffer.indexOf('\n\n')
          }
        }
      } finally {
        reader.releaseLock()
      }
    },
  }
}
