import type { BreakdownPayload, BreakdownTone } from './schema.ts'

export interface BreakdownCardProps {
  payload: BreakdownPayload
  className?: string
}

function toneOf(tone: BreakdownTone | undefined): BreakdownTone {
  return tone ?? 'neutral'
}

export function BreakdownCard({ payload, className }: BreakdownCardProps) {
  const { header, heroMetric, items, splitBar, footnote } = payload
  const rawSegments = splitBar?.segments
  const segmentsValid =
    Boolean(rawSegments) &&
    rawSegments!.length >= 2 &&
    rawSegments!.every(
      (segment) => Number.isFinite(segment.value) && segment.value >= 0,
    )
  const segments = segmentsValid ? rawSegments : undefined
  const total = segments?.reduce((sum, segment) => sum + segment.value, 0) ?? 0
  const showBar = Boolean(segments && total > 0)
  const showFootnote = Boolean(
    footnote?.assumptions?.length || footnote?.legal?.trim(),
  )

  return (
    <section
      className={['agent-card', className].filter(Boolean).join(' ')}
      aria-label={header.title}
    >
      <header className="agent-card__header">
        <div className="agent-card__titles">
          <h3 className="agent-card__title">{header.title}</h3>
          {header.subtitle && (
            <p className="agent-card__subtitle">{header.subtitle}</p>
          )}
        </div>
        {header.badge && (
          <span
            className="agent-card__badge"
            data-tone={toneOf(header.badge.tone)}
          >
            {header.badge.label}
          </span>
        )}
      </header>

      <div
        className="agent-card__hero"
        data-tone={toneOf(heroMetric.tone)}
      >
        <span className="agent-card__hero-label">{heroMetric.label}</span>
        <strong className="agent-card__hero-value">{heroMetric.value}</strong>
        {heroMetric.sublabel && (
          <span className="agent-card__hero-sublabel">
            {heroMetric.sublabel}
          </span>
        )}
      </div>

      {items && items.length > 0 && (
        <div className="agent-card__grid" role="list">
          {items.map((item, index) => (
            <div
              key={`${item.label}-${index}`}
              className="agent-card__item"
              data-tone={toneOf(item.tone)}
              role="listitem"
            >
              <span className="agent-card__item-label">{item.label}</span>
              <span className="agent-card__item-value">{item.value}</span>
              {item.hint && (
                <span className="agent-card__item-hint">{item.hint}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {showBar && splitBar && segments && (
        <div className="agent-card__bar-block">
          {splitBar.caption && (
            <p className="agent-card__bar-caption">{splitBar.caption}</p>
          )}
          <div
            className="agent-card__bar"
            role="img"
            aria-label={`${splitBar.caption ?? 'Breakdown'}: ${segments
              .map((segment) => segment.label)
              .join(', ')}`}
          >
            {segments.map((segment, index) => (
              <span
                key={`${segment.label}-${index}`}
                className="agent-card__bar-segment"
                data-tone={toneOf(segment.tone)}
                title={`${segment.label}: ${segment.value}`}
                style={{ width: `${(segment.value / total) * 100}%` }}
              />
            ))}
          </div>
        </div>
      )}

      {showFootnote && footnote && (
        <footer className="agent-card__footnote">
          {footnote.assumptions && footnote.assumptions.length > 0 && (
            <ul className="agent-card__assumptions">
              {footnote.assumptions.map((assumption, index) => (
                <li key={`${assumption}-${index}`}>{assumption}</li>
              ))}
            </ul>
          )}
          {footnote.legal?.trim() && (
            <p className="agent-card__legal">{footnote.legal}</p>
          )}
        </footer>
      )}
    </section>
  )
}
