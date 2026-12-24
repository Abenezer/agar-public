import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { calendarTools } from '@agar/small-tools/ai'

import {
  connectPayrollMcp,
  createHarness,
  type Harness,
  type HarnessEstimateEvent,
  type HarnessMessage,
  type HarnessStreamEvent,
  type HarnessTurnResult,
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

interface ResolvedRuntime {
  connection: PayrollMcpConnection
  harness: Harness
}

/**
 * Composition root for the agent server: provider credentials, MCP connection
 * and harness wiring live here. One MCP connection is shared across turns and
 * opened lazily on the first turn.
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
        const connection = await connectPayrollMcp({
          url: config.payrollMcp.url,
          apiKey: config.payrollMcp.apiKey,
        })

        try {
          const harness = createHarness({
            model: provider(config.opencode.model),
            tools: { ...connection.tools, ...calendarTools },
          })
          return { connection, harness }
        } catch (error) {
          await connection.close().catch(() => {})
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
        const { connection } = await pending
        await connection.close()
      } catch {
        // A failed connection attempt has nothing to close.
      }
    },
  }
}
