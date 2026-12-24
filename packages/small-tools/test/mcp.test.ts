import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createSmallToolsServer } from '../src/server.ts'

function firstTextContent(result: unknown): string {
  const content = (result as { content?: unknown }).content
  if (!Array.isArray(content)) {
    throw new Error('Expected tool result content to be an array.')
  }
  const first = content[0] as { type?: unknown; text?: unknown } | undefined
  if (!first || first.type !== 'text' || typeof first.text !== 'string') {
    throw new Error('Expected a text content item.')
  }
  return first.text
}

async function connectClient() {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  const server = createSmallToolsServer()
  const client = new Client({ name: 'small-tools-test', version: '0.1.0' })

  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)])

  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

describe('small-tools MCP server', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('lists the three calendar tools with schemas', async () => {
    const { client, close } = await connectClient()
    try {
      const { tools } = await client.listTools()

      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'ethiopian_to_gregorian',
        'get_current_date',
        'gregorian_to_ethiopian',
      ])
      for (const tool of tools) {
        expect(tool.description).toBeTruthy()
        expect(tool.inputSchema).toMatchObject({ type: 'object' })
        expect(tool.outputSchema).toMatchObject({ type: 'object' })
      }
    } finally {
      await close()
    }
  })

  it('returns structured content and JSON text content', async () => {
    const { client, close } = await connectClient()
    try {
      const result = await client.callTool({
        name: 'gregorian_to_ethiopian',
        arguments: { date: '2025-09-11' },
      })

      expect(result.isError).toBeFalsy()
      expect(result.structuredContent).toMatchObject({
        gregorian: { date: '2025-09-11' },
        ethiopian: {
          date: '2018-01-01',
          monthName: 'Meskerem',
          weekday: 'Thursday',
          formatted: 'Meskerem 1, 2018 EC',
        },
      })

      expect(JSON.parse(firstTextContent(result))).toEqual(
        result.structuredContent,
      )
    } finally {
      await close()
    }
  })

  it('returns today in both calendars', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T21:30:00Z'))

    const { client, close } = await connectClient()
    try {
      const result = await client.callTool({
        name: 'get_current_date',
        arguments: {},
      })

      expect(result.structuredContent).toMatchObject({
        timeZone: 'Africa/Addis_Ababa',
        gregorian: { date: '2026-12-25' },
        ethiopian: { date: '2019-04-16' },
      })
    } finally {
      await close()
    }
  })

  it('reports invalid calendar dates as tool errors', async () => {
    const { client, close } = await connectClient()
    try {
      const result = await client.callTool({
        name: 'ethiopian_to_gregorian',
        arguments: { date: '2016-13-06' },
      })

      expect(result.isError).toBe(true)
      expect(firstTextContent(result)).toMatch(/Pagume/)
    } finally {
      await close()
    }
  })

  it('reports malformed input as a tool error', async () => {
    const { client, close } = await connectClient()
    try {
      const result = await client.callTool({
        name: 'gregorian_to_ethiopian',
        arguments: { date: '2025-9-11' },
      })

      expect(result.isError).toBe(true)
      expect(firstTextContent(result)).toMatch(/validation error|YYYY-MM-DD/i)
    } finally {
      await close()
    }
  })
})
