import { Streamdown } from 'streamdown/core'

export interface AssistantMessageProps {
  text: string
  isAnimating?: boolean
  className?: string
}

export function AssistantMessage({
  text,
  isAnimating = false,
  className,
}: AssistantMessageProps) {
  return (
    <div
      className={['agent-assistant-message', className]
        .filter(Boolean)
        .join(' ')}
    >
      <Streamdown
        mode={isAnimating ? 'streaming' : 'static'}
        isAnimating={isAnimating}
        className="agent-assistant-message__content"
      >
        {text}
      </Streamdown>
    </div>
  )
}
