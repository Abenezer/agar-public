import { useEffect, useRef, type ReactNode } from 'react'

import { AssistantMessage } from './AssistantMessage.tsx'
import { BreakdownCard } from './BreakdownCard.tsx'
import { ToolCallList } from './ToolCallList.tsx'
import type { ThreadTurn } from './types.ts'

export interface MessageListProps {
  turns: ThreadTurn[]
  onRetry?: (turn: ThreadTurn, index: number) => void
  showToolCalls?: boolean
  className?: string
  children?: ReactNode
}

export function MessageList({
  turns,
  onRetry,
  showToolCalls = true,
  className,
  children,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastTurnIdRef = useRef<string | null>(null)

  useEffect(() => {
    const element = scrollRef.current
    const lastTurn = turns[turns.length - 1]
    if (!element || !lastTurn) return
    if (lastTurnIdRef.current === lastTurn.id) return
    lastTurnIdRef.current = lastTurn.id

    const turnElement = element.querySelector<HTMLElement>(
      `[data-turn-id="${lastTurn.id}"]`,
    )
    if (!turnElement) {
      element.scrollTop = 0
      return
    }

    const threadRect = element.getBoundingClientRect()
    const turnRect = turnElement.getBoundingClientRect()
    element.scrollTop = Math.max(
      0,
      element.scrollTop + turnRect.top - threadRect.top - 4,
    )
  }, [turns])

  return (
    <div
      ref={scrollRef}
      className={['agent-playground__thread', className]
        .filter(Boolean)
        .join(' ')}
      role="log"
      aria-live="polite"
      aria-label="Conversation"
    >
      {turns.map((turn, index) => {
        const { assistant } = turn
        const isThinking =
          assistant.status === 'streaming' &&
          !assistant.breakdown &&
          assistant.text.length === 0 &&
          assistant.toolCalls.length === 0

        return (
          <article
            key={turn.id}
            className="agent-turn"
            data-turn-id={turn.id}
          >
            <div className="agent-turn__user">{turn.prompt}</div>
            <div className="agent-turn__assistant">
              {isThinking && (
                <p className="agent-thinking" aria-label="Thinking">
                  Thinking…
                </p>
              )}
              {showToolCalls && assistant.toolCalls.length > 0 && (
                <ToolCallList calls={assistant.toolCalls} />
              )}
              {assistant.breakdown && (
                <BreakdownCard payload={assistant.breakdown} />
              )}
              {assistant.text.length > 0 && (
                <AssistantMessage
                  text={assistant.text}
                  isAnimating={assistant.status === 'streaming'}
                />
              )}
              {assistant.status === 'error' && assistant.error && (
                <div className="agent-turn__error" role="alert">
                  <span>{assistant.error}</span>
                  {onRetry && (
                    <button
                      type="button"
                      className="agent-turn__retry"
                      onClick={() => onRetry(turn, index)}
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          </article>
        )
      })}
      {children}
    </div>
  )
}
