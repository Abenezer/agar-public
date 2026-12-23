import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import {
  connectPayrollMcp,
  createHarness,
  type HarnessMessage,
  type ToolSet,
} from '@payroll/harness'

export const runtime = 'nodejs'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable ${name}.`)
  return value
}

/**
 * The web channel's composition root. All environment access, provider
 * wiring and MCP connection live here; the harness only sees a ToolSet.
 */
function buildHarness(tools: ToolSet) {
  const provider = createOpenAICompatible({
    name: 'opencode-go',
    baseURL:
      process.env.OPENCODE_BASE_URL ??
      'https://opencode.ai/inference/go/openai/v1',
    apiKey: required('OPENCODE_API_KEY'),
    headers: { 'x-opencode-session': 'payroll-harness-web' },
  })

  return createHarness({
    model: provider(process.env.OPENCODE_MODEL ?? 'deepseek-v4.1-flash'),
    tools,
  })
}

function parseMessages(body: unknown): HarnessMessage[] | null {
  if (typeof body !== 'object' || body === null || !('messages' in body)) {
    return null
  }

  const messages = (body as { messages?: unknown }).messages
  if (!Array.isArray(messages) || messages.length === 0) return null

  const parsed: HarnessMessage[] = []
  for (const message of messages) {
    if (
      typeof message !== 'object' ||
      message === null ||
      !('role' in message) ||
      !('content' in message)
    ) {
      return null
    }

    const { role, content } = message as { role?: unknown; content?: unknown }
    if (
      (role !== 'user' && role !== 'assistant') ||
      typeof content !== 'string' ||
      content.trim().length === 0
    ) {
      return null
    }

    parsed.push({ role, content })
  }

  return parsed
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body: unknown = await request.json().catch(() => null)
    const messages = parseMessages(body)

    if (!messages) {
      return Response.json(
        { error: 'Expected { messages: [{ role, content }, ...] }.' },
        { status: 400 },
      )
    }

    const mcp = await connectPayrollMcp({
      url: required('PAYROLL_MCP_URL'),
      apiKey: required('PAYROLL_API_KEY'),
    })

    try {
      const result = await buildHarness(mcp.tools).runTurn({ messages })

      return Response.json({
        reply: result.text,
        toolCalls: result.toolCalls,
      })
    } finally {
      await mcp.close().catch(() => {})
    }
  } catch (error) {
    console.error('chat turn failed', error)
    return Response.json(
      { error: 'The harness failed to answer. Check the server console.' },
      { status: 500 },
    )
  }
}
