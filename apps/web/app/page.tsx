'use client'

import { useState, type FormEvent } from 'react'

interface ToolCall {
  name: string
  input: unknown
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  toolCalls?: ToolCall[]
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(text: string) {
    const history: ChatMessage[] = [
      ...messages,
      { role: 'user', content: text },
    ]
    setMessages(history)
    setPending(true)
    setError(null)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: history.map(({ role, content }) => ({ role, content })),
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data?.error ?? `Request failed (${response.status})`)
      }

      setMessages([
        ...history,
        {
          role: 'assistant',
          content: data.reply,
          toolCalls: data.toolCalls,
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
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

  return (
    <main className="page">
      <header className="header">
        <h1>Payroll Harness Test</h1>
        <p>
          Web channel → <code>POST /api/chat</code> → harness → OpenCode Go +
          payroll MCP tools. History lives in this browser tab only.
        </p>
      </header>

      <section className="messages">
        {messages.length === 0 && (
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
            {message.content}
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
