import { createMCPClient } from '@ai-sdk/mcp'
import type { ToolSet } from 'ai'

import { discoverMcpTools } from './mcp-tools.ts'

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
    const tools = await discoverMcpTools(client)
    return {
      tools,
      close: () => client.close(),
    }
  } catch (error) {
    await client.close().catch(() => {})
    throw error
  }
}
