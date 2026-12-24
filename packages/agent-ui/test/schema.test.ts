import { describe, expect, it } from 'vitest'

import { breakdownSchema, estimateRequestSchema } from '../src/schema.ts'
import { SAMPLE_BREAKDOWN as validBreakdown } from '../src/fixtures.ts'

describe('breakdownSchema', () => {
  it('accepts a full valid breakdown payload', () => {
    const result = breakdownSchema.safeParse(validBreakdown)

    expect(result.success).toBe(true)
  })

  it('rejects unknown tones and non-numeric split bar values', () => {
    const badTone = breakdownSchema.safeParse({
      ...validBreakdown,
      header: {
        ...validBreakdown.header,
        badge: { label: 'Estimate', tone: 'purple' },
      },
    })
    const badBarType = breakdownSchema.safeParse({
      ...validBreakdown,
      splitBar: {
        segments: [
          { label: 'Severance', value: '36000' },
          { label: 'Tax', value: 7500 },
        ],
      },
    })

    expect(badTone.success).toBe(false)
    expect(badBarType.success).toBe(false)
  })

  it('keeps the breakdown valid when its split bar has malformed values for the card to hide', () => {
    const result = breakdownSchema.safeParse({
      ...validBreakdown,
      splitBar: {
        segments: [
          { label: 'Severance', value: 36000 },
          { label: 'Tax', value: -100 },
        ],
      },
    })

    expect(result.success).toBe(true)
  })
})

describe('estimateRequestSchema', () => {
  it('accepts a client-held history including prior breakdown payloads', () => {
    const result = estimateRequestSchema.safeParse({
      messages: [
        { role: 'user', content: 'What is the severance?' },
        { role: 'assistant', content: 'Here is the estimate.', breakdown: validBreakdown },
        { role: 'user', content: 'What if it was 10 years?' },
      ],
    })

    expect(result.success).toBe(true)
  })

  it('rejects an empty or non-user-final history', () => {
    expect(estimateRequestSchema.safeParse({ messages: [] }).success).toBe(false)
    expect(
      estimateRequestSchema.safeParse({
        messages: [{ role: 'assistant', content: 'Hello' }],
      }).success,
    ).toBe(false)
  })
})
