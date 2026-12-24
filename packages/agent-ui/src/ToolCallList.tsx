import type { PublicToolCall } from './schema.ts'

export interface ToolCallListProps {
  calls: PublicToolCall[]
  className?: string
}

function formatInput(input: unknown): string {
  try {
    const json = JSON.stringify(input, null, 2)
    return json ?? String(input)
  } catch {
    return String(input)
  }
}

export function ToolCallList({ calls, className }: ToolCallListProps) {
  if (calls.length === 0) return null

  const label = calls.length === 1 ? 'Tool request' : 'Tool requests'

  return (
    <details
      className={['agent-tool-calls', className].filter(Boolean).join(' ')}
    >
      <summary className="agent-tool-calls__summary">
        {label} ({calls.length})
      </summary>
      <div className="agent-tool-calls__list">
        {calls.map((call, index) => (
          <div key={`${call.name}-${index}`} className="agent-tool-calls__item">
            <span className="agent-tool-calls__name">{call.name}</span>
            <pre className="agent-tool-calls__input">
              {formatInput(call.input)}
            </pre>
          </div>
        ))}
      </div>
    </details>
  )
}
