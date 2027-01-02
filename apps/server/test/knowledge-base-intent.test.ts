import { describe, expect, it } from 'vitest'

import { shouldUseKnowledgeBase } from '@payroll/harness'

describe('shouldUseKnowledgeBase', () => {
  it('skips the knowledge base for payroll calculations', () => {
    expect(
      shouldUseKnowledgeBase([
        { role: 'user', content: 'Calculate net pay for 25,000 ETB gross' },
      ]),
    ).toBe(false)
  })

  it('includes the knowledge base for legal and policy questions', () => {
    expect(
      shouldUseKnowledgeBase([
        { role: 'user', content: 'What does the labour proclamation say about leave?' },
      ]),
    ).toBe(true)
    expect(
      shouldUseKnowledgeBase([
        { role: 'user', content: 'What is the company policy on termination?' },
      ]),
    ).toBe(true)
  })

  it('inherits the topic for short follow-ups', () => {
    expect(
      shouldUseKnowledgeBase([
        { role: 'user', content: 'What is the legal basis for severance?' },
        { role: 'assistant', content: 'It comes from Article 39.' },
        { role: 'user', content: 'And after 3 years?' },
      ]),
    ).toBe(true)
    expect(
      shouldUseKnowledgeBase([
        { role: 'user', content: 'Calculate net pay for 25,000 ETB gross' },
        { role: 'assistant', content: 'Net pay is 19,000 ETB.' },
        { role: 'user', content: 'And for 30,000?' },
      ]),
    ).toBe(false)
  })

  it('returns false without user messages', () => {
    expect(shouldUseKnowledgeBase([])).toBe(false)
  })
})
