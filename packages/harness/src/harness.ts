import {
  generateText,
  hasToolCall,
  stepCountIs,
  streamText,
  tool,
  type LanguageModel,
  type ToolSet,
} from 'ai'
import { z } from 'zod'

import {
  breakdownSchema,
  type BreakdownPayload,
} from '@payroll/agent-ui/schema'

import { BREAKDOWN_INSTRUCTIONS, INSTRUCTIONS } from './instructions.ts'

/**
 * The channel-neutral message shape. Channels translate their own transport
 * (HTTP body, Telegram, Novu…) into these, and never pass provider types in.
 */
export interface HarnessMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface HarnessTurnInput {
  messages: HarnessMessage[]
}

export interface HarnessToolCall {
  name: string
  input: unknown
}

export interface HarnessTurnResult {
  text: string
  toolCalls: HarnessToolCall[]
}

export type HarnessStreamEvent =
  | { type: 'text-delta'; delta: string }
  | ({ type: 'tool-call' } & HarnessToolCall)
  | { type: 'done'; text: string; toolCalls: HarnessToolCall[] }

export type HarnessEstimateEvent =
  | { type: 'tool-call'; name: string; input: unknown }
  | { type: 'breakdown'; breakdown: BreakdownPayload }
  | { type: 'message-delta'; delta: string }
  | { type: 'done'; text: string; suggestions?: string[] }

const estimateOutputSchema = z.object({
  breakdown: breakdownSchema.nullable(),
})

const emitBreakdownTool = tool({
  description:
    'Emit the final structured breakdown card payload for the user. Call this exactly once after gathering numbers with the payroll tools.',
  inputSchema: estimateOutputSchema,
  execute: async (input) => input,
})

export interface HarnessConfig {
  model: LanguageModel
  tools: ToolSet
  /** Defaults to the payroll assistant instructions. */
  instructions?: string
  /** Maximum model steps (tool call + answer), defaults to 3. */
  maxSteps?: number
}

export interface Harness {
  runTurn(input: HarnessTurnInput): Promise<HarnessTurnResult>
  streamTurn(input: HarnessTurnInput): AsyncGenerator<HarnessStreamEvent>
  streamEstimate(input: HarnessTurnInput): AsyncGenerator<HarnessEstimateEvent>
}

/**
 * The engine: model + instructions + tools + tool loop. It knows nothing
 * about channels, Next.js, HTTP requests, or environment variables.
 */
export function createHarness(config: HarnessConfig): Harness {
  const instructions = config.instructions ?? INSTRUCTIONS
  const maxSteps = config.maxSteps ?? 3

  async function generateBreakdown(
    messages: HarnessMessage[],
  ): Promise<{
    breakdown: BreakdownPayload | null
    toolCalls: HarnessToolCall[]
  } | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const result = await generateText({
          model: config.model,
          instructions: BREAKDOWN_INSTRUCTIONS,
          messages,
          tools: { ...config.tools, emit_breakdown: emitBreakdownTool },
          stopWhen: [
            stepCountIs(maxSteps + 1),
            hasToolCall('emit_breakdown'),
          ],
        })
        const allCalls = result.steps.flatMap((step) => step.toolCalls)
        const emitCall = allCalls.find((call) => call.toolName === 'emit_breakdown')
        if (!emitCall) continue
        const parsed = estimateOutputSchema.safeParse(emitCall.input)
        if (parsed.success) {
          return {
            breakdown: parsed.data.breakdown,
            toolCalls: allCalls
              .filter((call) => call.toolName !== 'emit_breakdown')
              .map((call) => ({ name: call.toolName, input: call.input })),
          }
        }
      } catch {
        // Retry once, then degrade to a text-only answer.
      }
    }

    return null
  }

  async function* streamTurnEvents({
    messages,
  }: HarnessTurnInput): AsyncGenerator<HarnessStreamEvent> {
    const result = streamText({
      model: config.model,
      instructions,
      messages,
      tools: config.tools,
      stopWhen: stepCountIs(maxSteps),
    })

    let text = ''
    const toolCalls: HarnessToolCall[] = []

    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') {
        text += part.text
        yield { type: 'text-delta', delta: part.text }
      } else if (part.type === 'tool-call') {
        const call: HarnessToolCall = {
          name: part.toolName,
          input: part.input,
        }
        toolCalls.push(call)
        yield { type: 'tool-call', ...call }
      } else if (part.type === 'error') {
        throw part.error
      }
    }

    yield { type: 'done', text, toolCalls }
  }

  return {
    async runTurn({ messages }) {
      const result = await generateText({
        model: config.model,
        instructions,
        messages,
        tools: config.tools,
        stopWhen: stepCountIs(maxSteps),
      })

      return {
        text: result.text,
        toolCalls: result.steps.flatMap((step) =>
          step.toolCalls.map((call) => ({
            name: call.toolName,
            input: call.input,
          })),
        ),
      }
    },

    streamTurn(input) {
      return streamTurnEvents(input)
    },

    async *streamEstimate({ messages }) {
      const generated = await generateBreakdown(messages)
      const breakdown = generated?.breakdown ?? null

      if (!breakdown) {
        // Text-only fallback: run the regular tool-enabled streaming turn.
        for await (const event of streamTurnEvents({ messages })) {
          if (event.type === 'text-delta') {
            yield { type: 'message-delta', delta: event.delta }
          } else if (event.type === 'tool-call') {
            yield { type: 'tool-call', name: event.name, input: event.input }
          } else if (event.type === 'done') {
            yield { type: 'done', text: event.text }
          }
        }
        return
      }

      for (const call of generated?.toolCalls ?? []) {
        yield { type: 'tool-call', ...call }
      }

      yield { type: 'breakdown', breakdown }

      const explanationInstructions = `${instructions}

The structured estimate breakdown below has already been computed from the payroll tools.
Use its numbers as the source of truth for your explanation. Do not recalculate or invent numbers and do not print raw JSON.

${JSON.stringify(breakdown, null, 2)}

Write a concise explanation of the estimate in the user's language, using Markdown sparingly. Mention key assumptions or caveats from the payload when relevant.`

      const result = streamText({
        model: config.model,
        instructions: explanationInstructions,
        messages,
      })

      let text = ''
      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          text += part.text
          yield { type: 'message-delta', delta: part.text }
        } else if (part.type === 'error') {
          throw part.error
        }
      }

      yield { type: 'done', text }
    },
  }
}
