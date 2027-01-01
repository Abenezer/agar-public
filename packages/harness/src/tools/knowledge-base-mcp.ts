import { createMCPClient } from '@ai-sdk/mcp'
import type { ToolSet } from 'ai'

import { discoverMcpTools } from './mcp-tools.ts'

export interface KnowledgeBaseMcpConfig {
  /** Streamable HTTP MCP endpoint, e.g. http://127.0.0.1:8001/mcp */
  url: string
  /** API key sent as a Bearer token to the MCP server. */
  apiKey: string
}

export interface KnowledgeBaseMcpConnection {
  /** The server's tools, ready to hand to createHarness(). */
  tools: ToolSet
  close: () => Promise<void>
}

/**
 * Opens an MCP connection to the Truwise knowledge-base server over Streamable
 * HTTP and discovers its tools. The caller owns the connection and must close
 * it when the turn is finished.
 */
export async function connectKnowledgeBaseMcp(
  config: KnowledgeBaseMcpConfig,
): Promise<KnowledgeBaseMcpConnection> {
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
