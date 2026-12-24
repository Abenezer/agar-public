import type { BreakdownPayload } from './schema.ts'

export interface AssistantTurnState {
  status: 'streaming' | 'done' | 'error'
  text: string
  breakdown: BreakdownPayload | null
  error: string | null
  suggestions?: string[]
}

export interface ThreadTurn {
  id: string
  prompt: string
  scenarioKey: string | null
  assistant: AssistantTurnState
}
