import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react'

import { streamEstimate } from './client.ts'
import { MessageList } from './MessageList.tsx'
import {
  DEFAULT_FOOTER_TEXT,
  DEFAULT_SCENARIOS,
  DETAIL_FOLLOW_UP_TEMPLATE,
  type ScenarioChip,
} from './scenarios.ts'
import type { PublicEstimateMessage } from './schema.ts'
import type { AssistantTurnState, ThreadTurn } from './types.ts'

export interface AgentPlaygroundProps {
  endpoint?: string
  title?: string
  subtitle?: string
  scenarios?: ScenarioChip[]
  startersLabel?: string
  /** 'always' keeps starter chips visible; 'empty' shows them only on a fresh chat. */
  startersMode?: 'always' | 'empty'
  placeholder?: string
  footerText?: string
  showToolCalls?: boolean
  className?: string
  style?: CSSProperties
}

export const DEFAULT_ENDPOINT = '/v1/public/estimate'

function scenarioKeyOf(scenario: ScenarioChip, index: number): string {
  return scenario.id ?? `${scenario.label}-${index}`
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

function buildHistory(turns: ThreadTurn[]): PublicEstimateMessage[] {
  const messages: PublicEstimateMessage[] = []

  for (const turn of turns) {
    if (turn.assistant.status !== 'done') continue
    messages.push({ role: 'user', content: turn.prompt })

    const content =
      turn.assistant.text.trim() ||
      (turn.assistant.breakdown ? 'Estimate provided.' : '')
    if (!content) continue

    messages.push({
      role: 'assistant',
      content,
      ...(turn.assistant.breakdown
        ? { breakdown: turn.assistant.breakdown }
        : {}),
    })
  }

  return messages
}

export function AgentPlayground({
  endpoint = DEFAULT_ENDPOINT,
  title = 'Scenario estimator',
  subtitle = 'Pick a scenario or describe your own.',
  scenarios = DEFAULT_SCENARIOS,
  startersLabel,
  startersMode = 'always',
  placeholder = 'Ask a follow-up…',
  footerText = DEFAULT_FOOTER_TEXT,
  showToolCalls = true,
  className,
  style,
}: AgentPlaygroundProps) {
  const [turns, setTurns] = useState<ThreadTurn[]>([])
  const turnsRef = useRef<ThreadTurn[]>([])
  const [input, setInput] = useState('')
  const [activeScenarioKey, setActiveScenarioKey] = useState<string | null>(
    null,
  )
  const abortRef = useRef<AbortController | null>(null)
  const turnCounterRef = useRef(0)

  useEffect(
    () => () => {
      abortRef.current?.abort()
    },
    [],
  )

  function updateTurns(updater: (prev: ThreadTurn[]) => ThreadTurn[]): void {
    const next = updater(turnsRef.current)
    turnsRef.current = next
    setTurns(next)
  }

  function patchAssistant(
    turnId: string,
    updater: (assistant: AssistantTurnState) => AssistantTurnState,
  ): void {
    updateTurns((prev) =>
      prev.map((turn) =>
        turn.id === turnId
          ? { ...turn, assistant: updater(turn.assistant) }
          : turn,
      ),
    )
  }

  async function runStream(
    turnId: string,
    messages: PublicEstimateMessage[],
    controller: AbortController,
  ): Promise<void> {
    try {
      await streamEstimate({
        endpoint,
        messages,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'breakdown') {
            patchAssistant(turnId, (assistant) => ({
              ...assistant,
              breakdown: event.breakdown,
            }))
          } else if (event.type === 'tool-call') {
            patchAssistant(turnId, (assistant) => ({
              ...assistant,
              toolCalls: [
                ...assistant.toolCalls,
                { name: event.name, input: event.input },
              ],
            }))
          } else if (event.type === 'message') {
            patchAssistant(turnId, (assistant) => ({
              ...assistant,
              text: assistant.text + event.delta,
            }))
          } else if (event.type === 'done') {
            patchAssistant(turnId, (assistant) => ({
              ...assistant,
              status: 'done',
              suggestions: event.suggestions,
            }))
          } else if (event.type === 'error') {
            throw new Error(event.error)
          }
        },
      })

      patchAssistant(turnId, (assistant) =>
        assistant.status === 'streaming'
          ? { ...assistant, status: 'done' }
          : assistant,
      )
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return
      const raw =
        error instanceof Error ? error.message : 'Something went wrong.'
      const message =
        /failed to fetch|networkerror|load failed/i.test(raw)
          ? "Can't reach the assistant right now. Please try again in a moment."
          : raw
      patchAssistant(turnId, (assistant) => ({
        ...assistant,
        status: 'error',
        error: message,
      }))
    } finally {
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  function startTurn(
    prompt: string,
    scenarioKey: string | null,
    keptTurns: ThreadTurn[],
  ): void {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const turn: ThreadTurn = {
      id: `turn-${++turnCounterRef.current}`,
      prompt,
      scenarioKey,
      assistant: {
        status: 'streaming',
        text: '',
        breakdown: null,
        toolCalls: [],
        error: null,
      },
    }
    const messages: PublicEstimateMessage[] = [
      ...buildHistory(keptTurns),
      { role: 'user', content: prompt },
    ]

    updateTurns(() => [...keptTurns, turn])
    void runStream(turn.id, messages, controller)
  }

  function submitPrompt(prompt: string, scenarioKey: string | null): void {
    const content = prompt.trim()
    if (!content) return
    const kept = turnsRef.current.filter(
      (turn) => turn.assistant.status !== 'streaming',
    )
    startTurn(content, scenarioKey, kept)
  }

  function retryTurn(turn: ThreadTurn, index: number): void {
    const kept = turnsRef.current.slice(0, index)
    setActiveScenarioKey(turn.scenarioKey)
    startTurn(turn.prompt, turn.scenarioKey, kept)
  }

  function reset(): void {
    abortRef.current?.abort()
    abortRef.current = null
    updateTurns(() => [])
    setInput('')
    setActiveScenarioKey(null)
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    const content = input.trim()
    if (!content) return
    setInput('')
    submitPrompt(content, activeScenarioKey)
  }

  const activeScenario = useMemo(
    () =>
      scenarios.find(
        (scenario, index) =>
          scenarioKeyOf(scenario, index) === activeScenarioKey,
      ) ?? null,
    [scenarios, activeScenarioKey],
  )

  const lastTurn = turns[turns.length - 1]
  let followUps: string[] | undefined
  if (lastTurn?.assistant.status === 'done') {
    if (lastTurn.assistant.suggestions !== undefined) {
      followUps = lastTurn.assistant.suggestions
    } else {
      const scenarioFollowUps = activeScenario?.followUps ?? []
      followUps =
        lastTurn.assistant.breakdown &&
        lastTurn.prompt !== DETAIL_FOLLOW_UP_TEMPLATE
          ? [
              ...scenarioFollowUps.filter(
                (followUp) => followUp !== DETAIL_FOLLOW_UP_TEMPLATE,
              ),
              DETAIL_FOLLOW_UP_TEMPLATE,
            ]
          : scenarioFollowUps
    }
  }

  return (
    <section
      className={['agent-playground', className].filter(Boolean).join(' ')}
      style={style}
      aria-label={title}
    >
      <header className="agent-playground__header">
        <div className="agent-playground__titles">
          <h2 className="agent-playground__title">{title}</h2>
          {subtitle && (
            <p className="agent-playground__subtitle">{subtitle}</p>
          )}
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            className="agent-playground__reset"
            onClick={reset}
          >
            Reset
          </button>
        )}
      </header>

      {(startersMode === 'always' || turns.length === 0) && (
        <div className="agent-playground__starters-block">
          {startersLabel && (
            <p className="agent-playground__starters-label">{startersLabel}</p>
          )}
          <div
            className="agent-playground__starters"
            role="group"
            aria-label="Starter scenarios"
          >
            {scenarios.map((scenario, index) => {
              const key = scenarioKeyOf(scenario, index)
              return (
                <button
                  key={key}
                  type="button"
                  className="agent-playground__starter-chip"
                  aria-pressed={activeScenarioKey === key}
                  onClick={() => {
                    setActiveScenarioKey(key)
                    submitPrompt(scenario.prompt, key)
                  }}
                >
                  {scenario.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {turns.length > 0 && (
        <MessageList
          turns={turns}
          onRetry={retryTurn}
          showToolCalls={showToolCalls}
        >
          {followUps && followUps.length > 0 && (
            <div
              className="agent-playground__follow-ups"
              role="group"
              aria-label="Follow-up suggestions"
            >
              {followUps.map((suggestion, index) => (
                <button
                  key={`${suggestion}-${index}`}
                  type="button"
                  className="agent-playground__follow-up-chip"
                  onClick={() => submitPrompt(suggestion, activeScenarioKey)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </MessageList>
      )}

      <form className="agent-playground__form" onSubmit={onSubmit}>
        <input
          className="agent-playground__input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={placeholder}
          aria-label="Ask a question"
        />
        <button
          type="submit"
          className="agent-playground__send"
          disabled={input.trim().length === 0}
        >
          <svg
            className="agent-playground__send-icon"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 2 11 13" />
            <path d="M22 2 15 22l-4-9-9-4Z" />
          </svg>
          <span>Send</span>
        </button>
      </form>

      <footer className="agent-playground__footer">{footerText}</footer>
    </section>
  )
}
