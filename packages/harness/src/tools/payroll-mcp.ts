import { createMCPClient } from '@ai-sdk/mcp'
import type { JSONValue, ToolSet } from 'ai'

export interface PayrollMcpConfig {
  /** Streamable HTTP MCP endpoint, e.g. http://localhost:5000/mcp */
  url: string
  apiKey: string
}

export interface PayrollMcpConnection {
  /** The server's tools, ready to hand to createHarness(). */
  tools: ToolSet
  close: () => Promise<void>
}

interface StructuredToolResult {
  isError?: boolean
  structuredContent?: unknown
}

interface ModelOutputOptions {
  toolCallId: string
  input: unknown
  output: unknown
}

/**
 * Opens an MCP connection and discovers the payroll tools from the server.
 *
 * Nothing about tool names or inputs is hard-coded here: the server owns the
 * tool list and schemas, and the model receives whatever tools/list returned.
 * The caller must close the connection when the turn is finished.
 */
export async function connectPayrollMcp(
  config: PayrollMcpConfig,
): Promise<PayrollMcpConnection> {
  const client = await createMCPClient({
    clientName: 'payroll-harness',
    transport: {
      type: 'http',
      url: config.url,
      headers: { Authorization: `Bearer ${config.apiKey}` },
    },
  })

  try {
    // @ai-sdk/mcp types its result against its own provider-utils copy;
    // the runtime shape is the AI SDK ToolSet that generateText expects.
    const discovered = (await client.tools()) as unknown as ToolSet
    const tools: ToolSet = {}

    for (const [name, discoveredTool] of Object.entries(discovered)) {
      tools[name] = {
        ...discoveredTool,
        toModelOutput: (options: ModelOutputOptions) => {
          const result = options.output as StructuredToolResult | null | undefined

          // The server's text `content` is often just a summary (e.g. it says
          // "breakdown: included" without the numbers). Prefer the full
          // structuredContent payload when the call succeeded.
          if (
            result &&
            result.isError !== true &&
            result.structuredContent !== undefined
          ) {
            return {
              type: 'json' as const,
              value: result.structuredContent as JSONValue,
            }
          }

          if (typeof discoveredTool.toModelOutput === 'function') {
            return discoveredTool.toModelOutput(options as never)
          }

          return { type: 'json' as const, value: options.output as JSONValue }
        },
      }
    }

    return {
      tools,
      close: () => client.close(),
    }
  } catch (error) {
    await client.close().catch(() => {})
    throw error
  }
}
