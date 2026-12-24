#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { createSmallToolsServer } from './server.ts'

const server = createSmallToolsServer()
const transport = new StdioServerTransport()

try {
  await server.connect(transport)
} catch (error) {
  console.error(
    `agar-small-tools MCP server failed: ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exit(1)
}
