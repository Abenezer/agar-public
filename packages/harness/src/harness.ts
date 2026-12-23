import { generateText, stepCountIs, type LanguageModel, type ToolSet } from 'ai'

import { INSTRUCTIONS } from './instructions.ts'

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
}

/**
 * The engine: model + instructions + tools + tool loop. It knows nothing
 * about channels, Next.js, HTTP requests, or environment variables.
 */
export function createHarness(config: HarnessConfig): Harness {
  const instructions = config.instructions ?? INSTRUCTIONS

  return {
    async runTurn({ messages }) {
      const result = await generateText({
        model: config.model,
        instructions,
        messages,
        tools: config.tools,
        stopWhen: stepCountIs(config.maxSteps ?? 3),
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
  }
}
