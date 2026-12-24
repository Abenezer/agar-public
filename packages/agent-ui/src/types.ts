import type { BreakdownPayload, PublicToolCall } from './schema.ts'

export interface AssistantTurnState {
  status: 'streaming' | 'done' | 'error'
  text: string
  breakdown: BreakdownPayload | null
  toolCalls: PublicToolCall[]
  error: string | null
  suggestions?: string[]
}

export interface ThreadTurn {
  id: string
  prompt: string
  scenarioKey: string | null
  assistant: AssistantTurnState
}
