import { useEffect, useRef } from 'react'

import { AssistantMessage } from './AssistantMessage.tsx'
import { BreakdownCard } from './BreakdownCard.tsx'
import { ToolCallList } from './ToolCallList.tsx'
import type { ThreadTurn } from './types.ts'

export interface MessageListProps {
  turns: ThreadTurn[]
  onRetry?: (turn: ThreadTurn, index: number) => void
  showToolCalls?: boolean
  className?: string
}

export function MessageList({
  turns,
  onRetry,
  showToolCalls = true,
  className,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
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
          <article key={turn.id} className="agent-turn">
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
    </div>
  )
}
