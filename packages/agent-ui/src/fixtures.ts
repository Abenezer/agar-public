import type { BreakdownPayload } from './schema.ts'

/** Sample payload for UI-only development, docs, and render tests. */
export const SAMPLE_BREAKDOWN: BreakdownPayload = {
  schemaVersion: 1,
  header: {
    title: 'Severance & final pay',
    subtitle: '12,000 ETB/month · 5 years of service',
    badge: { label: 'Estimate', tone: 'neutral' },
  },
  heroMetric: {
    label: 'Net final pay',
    value: '48,500 ETB',
    sublabel: 'after tax',
    tone: 'positive',
  },
  items: [
    {
      label: 'Severance',
      value: '36,000 ETB',
      hint: '5 × monthly wage',
      tone: 'positive',
    },
    { label: 'Income tax', value: '−7,500 ETB', tone: 'negative' },
  ],
  splitBar: {
    caption: 'Gross composition',
    segments: [
      { label: 'Severance', value: 36000, tone: 'positive' },
      { label: 'Tax', value: 7500, tone: 'negative' },
    ],
  },
  footnote: {
    assumptions: ['5 full years of service', 'No unpaid leave'],
    legal: 'Informational estimate only; not legal or tax advice.',
  },
}
