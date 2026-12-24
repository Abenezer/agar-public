import { useEffect, useState, type FormEvent } from 'react'

import {
  createChatClient,
  type ChatMessage,
  type ChatStreamEvent,
  type ToolCall,
} from './api.ts'

const STORAGE_KEY = 'payroll.sessionId'
const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000'
const client = createChatClient(apiBaseUrl)

function isLastAssistant(messages: ChatMessage[]): boolean {
  return messages[messages.length - 1]?.role === 'assistant'
}

export interface ChatPageProps {
  onNavigate?: (to: string) => void
}

export default function ChatPage({ onNavigate }: ChatPageProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [loadingSession, setLoadingSession] = useState(() =>
    Boolean(localStorage.getItem(STORAGE_KEY)),
  )

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) {
      setLoadingSession(false)
      return
    }

    let cancelled = false
    client
      .getSession(saved)
      .then((session) => {
        if (cancelled) return
        if (session) {
          setSessionId(saved)
          setMessages(session.messages)
        } else {
          localStorage.removeItem(STORAGE_KEY)
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof Error
            ? err.message
            : 'Could not reach the agent server.',
        )
      })
      .finally(() => {
        if (!cancelled) setLoadingSession(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  function handleEvent(event: ChatStreamEvent) {
    if (event.type === 'text-delta') {
      setMessages((prev) =>
        prev.map((message, index) =>
          index === prev.length - 1 && message.role === 'assistant'
            ? { ...message, content: message.content + event.delta }
            : message,
        ),
      )
    } else if (event.type === 'tool-call') {
      setMessages((prev) =>
        prev.map((message, index) => {
          if (index !== prev.length - 1 || message.role !== 'assistant') {
            return message
          }
          const toolCalls: ToolCall[] = [
            ...(message.toolCalls ?? []),
            { name: event.name, input: event.input },
          ]
          return { ...message, toolCalls }
        }),
      )
    } else if (event.type === 'done') {
      setMessages((prev) =>
        prev.map((message, index) =>
          index === prev.length - 1
            ? {
                role: 'assistant',
                content: event.message.content,
                toolCalls: event.message.toolCalls,
              }
            : message,
        ),
      )
    } else if (event.type === 'error') {
      setError(event.error)
      setMessages((prev) =>
        isLastAssistant(prev) ? prev.slice(0, -1) : prev,
      )
    }
  }

  async function send(text: string) {
    setPending(true)
    setError(null)

    let id = sessionId
    let appended = false

    try {
      if (!id) {
        const session = await client.createSession()
        id = session.id
        setSessionId(id)
        localStorage.setItem(STORAGE_KEY, id)
      }

      setMessages((prev) => [
        ...prev,
        { role: 'user', content: text },
        { role: 'assistant', content: '' },
      ])
      appended = true

      await client.sendMessage(id, text, handleEvent)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
      if (appended) {
        setMessages((prev) =>
          isLastAssistant(prev) ? prev.slice(0, -1) : prev,
        )
      }
    } finally {
      setPending(false)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const text = input.trim()
    if (!text || pending) return
    setInput('')
    void send(text)
  }

  function newChat() {
    if (pending) return
    localStorage.removeItem(STORAGE_KEY)
    setSessionId(null)
    setMessages([])
    setError(null)
  }

  return (
    <main className="page">
      <header className="header">
        <a
          className="backLink"
          href="/"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/')
          }}
        >
          ← Scenario estimator
        </a>
        <div className="headerRow">
          <div>
            <h1>Payroll Harness</h1>
            <p>
              Web UI → agent server → harness → OpenCode Go + payroll MCP
              tools. Sessions live on the server.
            </p>
          </div>
          <button
            type="button"
            className="newChat"
            onClick={newChat}
            disabled={pending}
          >
            New chat
          </button>
        </div>
      </header>

      <section className="messages">
        {loadingSession && <p className="empty">Loading conversation…</p>}

        {!loadingSession && messages.length === 0 && (
          <p className="empty">
            Ask about payroll, severance, leave encashment, default policy, or
            rule sets. Examples: &ldquo;What is the default payroll
            policy?&rdquo; or &ldquo;An employee earns 12,000 ETB per month,
            started 2020-07-01 and was terminated 2025-07-01. What is their
            severance and net pay?&rdquo;
          </p>
        )}

        {messages.map((message, index) => (
          <div
            key={index}
            className={`bubble ${message.role === 'user' ? 'user' : 'assistant'}`}
          >
            {message.content ||
              (message.role === 'assistant' && pending ? '…' : '')}
            {message.toolCalls?.map((call, callIndex) => (
              <details key={callIndex} className="toolCall">
                <summary>tool call: {call.name}</summary>
                <pre>{JSON.stringify(call.input, null, 2)}</pre>
              </details>
            ))}
          </div>
        ))}

        {error && <p className="error">{error}</p>}
      </section>

      <form className="form" onSubmit={onSubmit}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about payroll, severance, leave encashment, or policy…"
          disabled={pending}
        />
        <button type="submit" disabled={pending || input.trim().length === 0}>
          {pending ? 'Thinking…' : 'Send'}
        </button>
      </form>
    </main>
  )
}
