import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { streamSSE } from 'hono/streaming'

import { estimateRequestSchema } from '@payroll/agent-ui/schema'
import type { HarnessMessage } from '@payroll/harness'

import type { PayrollRuntime } from './runtime.ts'
import type { SessionStore, StoredMessage } from './session-store.ts'

export interface AppDeps {
  runtime: PayrollRuntime
  store: SessionStore
  corsOrigins: string[]
}

function parseContent(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('content' in body)) {
    return null
  }

  const content = (body as { content?: unknown }).content
  if (typeof content !== 'string') return null

  const trimmed = content.trim()
  return trimmed.length > 0 ? trimmed : null
}

function toHarnessMessages(
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
    breakdown?: unknown
  }>,
): HarnessMessage[] {
  return messages.map((message) => {
    if (message.role === 'user') {
      return { role: 'user', content: message.content }
    }

    const content = message.breakdown
      ? `${message.content}\n\nStructured breakdown (JSON):\n${JSON.stringify(message.breakdown)}`
      : message.content
    return { role: 'assistant', content }
  })
}

export function createApp({ runtime, store, corsOrigins }: AppDeps): Hono {
  const app = new Hono()
  const activeSessions = new Set<string>()

  app.use(
    '*',
    cors({
      origin: corsOrigins,
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  )

  app.get('/health', (c) => c.json({ ok: true }))

  app.post('/v1/sessions', (c) => {
    const session = store.create()
    return c.json(session, 201)
  })

  app.get('/v1/sessions/:id', (c) => {
    const session = store.get(c.req.param('id'))
    if (!session) {
      return c.json({ error: 'Session not found.' }, 404)
    }
    return c.json(session)
  })

  app.post('/v1/sessions/:id/messages', async (c) => {
    const id = c.req.param('id')
    const session = store.get(id)
    if (!session) {
      return c.json({ error: 'Session not found.' }, 404)
    }

    const body: unknown = await c.req.json().catch(() => null)
    const content = parseContent(body)
    if (!content) {
      return c.json({ error: 'Expected { content: string }.' }, 400)
    }

    if (activeSessions.has(id)) {
      return c.json(
        { error: 'Session already has a turn in progress.' },
        409,
      )
    }

    activeSessions.add(id)
    store.append(id, { role: 'user', content })

    const history = session.messages.map(({ role, content: text }) => ({
      role,
      content: text,
    }))

    return streamSSE(c, async (stream) => {
      try {
        for await (const event of runtime.streamTurn(history)) {
          if (event.type === 'text-delta') {
            await stream.writeSSE({
              event: 'text-delta',
              data: JSON.stringify(event),
            })
          } else if (event.type === 'tool-call') {
            await stream.writeSSE({
              event: 'tool-call',
              data: JSON.stringify(event),
            })
          } else {
            const message: StoredMessage = {
              role: 'assistant',
              content: event.text,
              toolCalls: event.toolCalls.length > 0 ? event.toolCalls : undefined,
            }
            store.append(id, message)
            await stream.writeSSE({
              event: 'done',
              data: JSON.stringify({ type: 'done', message }),
            })
          }
        }
      } catch (error) {
        console.error('chat turn failed', error)
        await stream
          .writeSSE({
            event: 'error',
            data: JSON.stringify({
              type: 'error',
              error: 'The harness failed to answer. Check the server console.',
            }),
          })
          .catch(() => {})
      } finally {
        activeSessions.delete(id)
      }
    })
  })

  app.post('/v1/public/estimate', async (c) => {
    const body: unknown = await c.req.json().catch(() => null)
    const parsed = estimateRequestSchema.safeParse(body)
    if (!parsed.success) {
      return c.json(
        {
          error:
            'Expected { messages: [{ role, content, breakdown? }] } with a final user message.',
        },
        400,
      )
    }

    const history = toHarnessMessages(parsed.data.messages)

    return streamSSE(c, async (stream) => {
      let sawDone = false
      try {
        for await (const event of runtime.streamEstimate(history)) {
          if (event.type === 'tool-call') {
            await stream.writeSSE({
              event: 'tool-call',
              data: JSON.stringify({ name: event.name, input: event.input }),
            })
          } else if (event.type === 'breakdown') {
            await stream.writeSSE({
              event: 'breakdown',
              data: JSON.stringify(event.breakdown),
            })
          } else if (event.type === 'message-delta') {
            await stream.writeSSE({
              event: 'message',
              data: JSON.stringify({ delta: event.delta }),
            })
          } else {
            sawDone = true
            await stream.writeSSE({
              event: 'done',
              data: JSON.stringify(
                event.suggestions ? { suggestions: event.suggestions } : {},
              ),
            })
          }
        }
        if (!sawDone) {
          await stream.writeSSE({
            event: 'done',
            data: JSON.stringify({}),
          })
        }
      } catch (error) {
        console.error('public estimate turn failed', error)
        await stream
          .writeSSE({
            event: 'error',
            data: JSON.stringify({
              error: 'The estimator failed to answer. Please try again.',
            }),
          })
          .catch(() => {})
      }
    })
  })

  app.notFound((c) => c.json({ error: 'Not found.' }, 404))

  app.onError((error, c) => {
    console.error('request failed', error)
    return c.json({ error: 'Internal server error.' }, 500)
  })

  return app
}
