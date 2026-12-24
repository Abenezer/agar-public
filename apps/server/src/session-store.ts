import type { HarnessToolCall } from '@payroll/harness'

export interface StoredMessage {
  role: 'user' | 'assistant'
  content: string
  toolCalls?: HarnessToolCall[]
}

export interface ChatSession {
  id: string
  messages: StoredMessage[]
  createdAt: string
  updatedAt: string
}

/**
 * Server-owned conversation state. Any channel (web, Telegram, a webhook)
 * works with the same session by using its id.
 */
export interface SessionStore {
  create(): ChatSession
  get(id: string): ChatSession | undefined
  append(id: string, message: StoredMessage): ChatSession | undefined
}

export function createMemorySessionStore(): SessionStore {
  const sessions = new Map<string, ChatSession>()

  return {
    create() {
      const now = new Date().toISOString()
      const session: ChatSession = {
        id: crypto.randomUUID(),
        messages: [],
        createdAt: now,
        updatedAt: now,
      }
      sessions.set(session.id, session)
      return session
    },

    get(id) {
      return sessions.get(id)
    },

    append(id, message) {
      const session = sessions.get(id)
      if (!session) return undefined

      session.messages.push(message)
      session.updatedAt = new Date().toISOString()
      return session
    },
  }
}
