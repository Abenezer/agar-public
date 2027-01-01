import type { JSONValue, ToolSet } from 'ai'

interface StructuredToolResult {
  isError?: boolean
  structuredContent?: unknown
}

interface ModelOutputOptions {
  toolCallId: string
  input: unknown
  output: unknown
}

interface ToolDiscoveringClient {
  tools(): Promise<unknown>
}

/**
 * Converts a connected MCP client's discovered tools into an AI SDK ToolSet.
 *
 * Nothing about tool names or inputs is hard-coded here: the server owns the
 * tool list and schemas. For successful calls, prefer the server's
 * `structuredContent` payload over the text summary so the model receives the
 * full structured result.
 */
export async function discoverMcpTools(
  client: ToolDiscoveringClient,
): Promise<ToolSet> {
  // @ai-sdk/mcp types its result against its own provider-utils copy;
  // the runtime shape is the AI SDK ToolSet that generateText expects.
  const discovered = (await client.tools()) as unknown as ToolSet
  const tools: ToolSet = {}

  for (const [name, discoveredTool] of Object.entries(discovered)) {
    tools[name] = {
      ...discoveredTool,
      toModelOutput: (options: ModelOutputOptions) => {
        const result = options.output as
          | StructuredToolResult
          | null
          | undefined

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

  return tools
}
