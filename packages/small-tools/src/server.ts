import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import {
  ethiopianToGregorianTool,
  getCurrentDateTool,
  gregorianToEthiopianTool,
} from './tool-definitions.ts'

const SERVER_NAME = 'agar-small-tools'
const SERVER_VERSION = '0.1.0'

const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

function jsonResult(payload: object) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload as Record<string, unknown>,
  }
}

export function createSmallToolsServer(): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  })

  server.registerTool(
    ethiopianToGregorianTool.name,
    {
      title: ethiopianToGregorianTool.title,
      description: ethiopianToGregorianTool.description,
      inputSchema: ethiopianToGregorianTool.inputSchema,
      outputSchema: ethiopianToGregorianTool.outputSchema,
      annotations: readOnlyAnnotations,
    },
    async (input) => jsonResult(await ethiopianToGregorianTool.execute(input)),
  )

  server.registerTool(
    gregorianToEthiopianTool.name,
    {
      title: gregorianToEthiopianTool.title,
      description: gregorianToEthiopianTool.description,
      inputSchema: gregorianToEthiopianTool.inputSchema,
      outputSchema: gregorianToEthiopianTool.outputSchema,
      annotations: readOnlyAnnotations,
    },
    async (input) => jsonResult(await gregorianToEthiopianTool.execute(input)),
  )

  server.registerTool(
    getCurrentDateTool.name,
    {
      title: getCurrentDateTool.title,
      description: getCurrentDateTool.description,
      inputSchema: getCurrentDateTool.inputSchema,
      outputSchema: getCurrentDateTool.outputSchema,
      annotations: readOnlyAnnotations,
    },
    async (input) => jsonResult(await getCurrentDateTool.execute(input)),
  )

  return server
}
