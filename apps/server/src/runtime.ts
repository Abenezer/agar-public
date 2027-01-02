import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { calendarTools } from '@agar/small-tools/ai'

import {
  connectKnowledgeBaseMcp,
  connectPayrollMcp,
  createHarness,
  shouldUseKnowledgeBase,
  type Harness,
  type HarnessEstimateEvent,
  type HarnessMessage,
  type HarnessStreamEvent,
  type HarnessTurnResult,
  type KnowledgeBaseMcpConnection,
  type PayrollMcpConnection,
} from '@payroll/harness'

import type { ServerConfig } from './config.ts'

export interface PayrollRuntime {
  runTurn(messages: HarnessMessage[]): Promise<HarnessTurnResult>
  streamTurn(messages: HarnessMessage[]): AsyncGenerator<HarnessStreamEvent>
  streamEstimate(
    messages: HarnessMessage[],
  ): AsyncGenerator<HarnessEstimateEvent>
  close(): Promise<void>
}

interface McpConnection {
  close: () => Promise<void>
}

interface ResolvedRuntime {
  connections: McpConnection[]
  harness: Harness
}

/**
 * Composition root for the agent server: provider credentials, MCP connections
 * and harness wiring live here. Connections are shared across turns and opened
 * lazily on the first turn.
 */
export function createPayrollRuntime(
  config: ServerConfig,
): PayrollRuntime {
  const provider = createOpenAICompatible({
    name: 'opencode-go',
    baseURL: config.opencode.baseURL,
    apiKey: config.opencode.apiKey,
    headers: { 'x-opencode-session': 'payroll-harness-server' },
  })

  let resolved: Promise<ResolvedRuntime> | null = null

  function getRuntime(): Promise<ResolvedRuntime> {
    if (!resolved) {
      resolved = (async () => {
        const connections: McpConnection[] = []

        const closeAll = async () => {
          await Promise.allSettled(
            connections.map((connection) => connection.close()),
          )
        }

        try {
          const payrollConnection: PayrollMcpConnection =
            await connectPayrollMcp({
              url: config.payrollMcp.url,
              apiKey: config.payrollMcp.apiKey,
            })
          connections.push(payrollConnection)

          const knowledgeBaseConnection: KnowledgeBaseMcpConnection | null =
            config.knowledgeBaseMcp
              ? await connectKnowledgeBaseMcp({
                  url: config.knowledgeBaseMcp.url,
                  apiKey: config.knowledgeBaseMcp.apiKey,
                })
              : null
          if (knowledgeBaseConnection) {
            connections.push(knowledgeBaseConnection)
          }

          const baseTools = {
            ...payrollConnection.tools,
            ...calendarTools,
          }
          const knowledgeBaseTools = knowledgeBaseConnection?.tools ?? {}
          const hasKnowledgeBaseTools =
            Object.keys(knowledgeBaseTools).length > 0

          const harness = createHarness({
            model: provider(config.opencode.model),
            tools: { ...baseTools, ...knowledgeBaseTools },
            selectTools: (messages) =>
              hasKnowledgeBaseTools && shouldUseKnowledgeBase(messages)
                ? { ...baseTools, ...knowledgeBaseTools }
                : baseTools,
          })
          return { connections, harness }
        } catch (error) {
          await closeAll()
          throw error
        }
      })().catch((error: unknown) => {
        resolved = null
        throw error
      })
    }

    return resolved
  }

  return {
    async runTurn(messages) {
      const { harness } = await getRuntime()
      return harness.runTurn({ messages })
    },

    async *streamTurn(messages) {
      const { harness } = await getRuntime()
      yield* harness.streamTurn({ messages })
    },

    async *streamEstimate(messages) {
      const { harness } = await getRuntime()
      yield* harness.streamEstimate({ messages })
    },

    async close() {
      const pending = resolved
      resolved = null
      if (!pending) return

      try {
        const { connections } = await pending
        await Promise.allSettled(
          connections.map((connection) => connection.close()),
        )
      } catch {
        // A failed connection attempt has nothing to close.
      }
    },
  }
}
