import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { BreakdownCard } from '../src/BreakdownCard.tsx'
import { SAMPLE_BREAKDOWN as validBreakdown } from '../src/fixtures.ts'

afterEach(cleanup)

describe('BreakdownCard', () => {
  it('renders header, badge, hero metric, items, and footnote from the payload', () => {
    render(<BreakdownCard payload={validBreakdown} />)

    expect(screen.getByText('Severance & final pay')).toBeTruthy()
    expect(screen.getByText('12,000 ETB/month · 5 years of service')).toBeTruthy()
    expect(screen.getByText('Estimate')).toBeTruthy()
    expect(screen.getByText('Net final pay')).toBeTruthy()
    expect(screen.getByText('48,500 ETB')).toBeTruthy()
    expect(screen.getByText('after tax')).toBeTruthy()
    expect(screen.getByText('Severance')).toBeTruthy()
    expect(screen.getByText('36,000 ETB')).toBeTruthy()
    expect(screen.getByText('5 × monthly wage')).toBeTruthy()
    expect(screen.getByText('−7,500 ETB')).toBeTruthy()
    expect(screen.getByText('5 full years of service')).toBeTruthy()
    expect(
      screen.getByText('Informational estimate only; not legal or tax advice.'),
    ).toBeTruthy()
  })

  it('renders split bar segments as proportional widths and hides zero-total bars', () => {
    const { rerender } = render(<BreakdownCard payload={validBreakdown} />)

    const bar = screen.getByRole('img', { name: /Gross composition|Severance/i })
    const segments = Array.from(bar.children) as HTMLElement[]
    expect(segments).toHaveLength(2)
    expect(parseFloat(segments[0]!.style.width)).toBeCloseTo(82.7586, 2)
    expect(parseFloat(segments[1]!.style.width)).toBeCloseTo(17.2414, 2)

    rerender(
      <BreakdownCard
        payload={{
          ...validBreakdown,
          splitBar: {
            caption: 'Broken bar',
            segments: [
              { label: 'A', value: 0 },
              { label: 'B', value: 0 },
            ],
          },
        }}
      />,
    )

    expect(screen.queryByText('Broken bar')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()

    rerender(
      <BreakdownCard
        payload={{
          ...validBreakdown,
          splitBar: {
            caption: 'Partially invalid bar',
            segments: [
              { label: 'A', value: 10 },
              { label: 'B', value: 20 },
              { label: 'C', value: -5 },
            ],
          },
        }}
      />,
    )

    expect(screen.queryByText('Partially invalid bar')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('renders text-only payloads without empty grid, bar, or footnote', () => {
    render(
      <BreakdownCard
        payload={{
          schemaVersion: 1,
          header: { title: 'Simple' },
          heroMetric: { label: 'Total', value: '100 ETB' },
        }}
      />,
    )

    expect(screen.getByText('Simple')).toBeTruthy()
    expect(screen.getByText('Total')).toBeTruthy()
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })
})
