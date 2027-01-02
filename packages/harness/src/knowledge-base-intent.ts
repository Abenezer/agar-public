import type { HarnessMessage } from './harness.ts'

const ENGLISH_KEYWORDS = [
  'law',
  'laws',
  'legal',
  'legislation',
  'proclamation',
  'regulation',
  'regulations',
  'statute',
  'article',
  'policy',
  'policies',
  'citation',
  'cite',
  'cited',
  'chunk_key',
  'termination',
  'dismissal',
  'fired',
  'resignation',
  'leave',
  'maternity',
  'paternity',
  'parental',
  'entitlement',
  'entitled',
  'rights',
  'notice period',
  'legal basis',
  'why',
]

const AMHARIC_KEYWORDS = ['ሕግ', 'ፖሊሲ', 'ደንብ', 'ማብራሪያ']

const KEYWORD_PATTERN = new RegExp(
  `\\b(?:${ENGLISH_KEYWORDS.map((word) =>
    word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'),
  ).join('|')})\\b`,
  'i',
)

function mentionsLegalOrPolicy(text: string): boolean {
  return (
    KEYWORD_PATTERN.test(text) ||
    AMHARIC_KEYWORDS.some((keyword) => text.includes(keyword))
  )
}

function wordCount(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

/**
 * Decides whether a turn needs the knowledge base tool. Payroll-only turns
 * skip it so the model does not pay an extra knowledge-base round trip; legal
 * or policy questions (and short follow-ups to one) keep it.
 */
export function shouldUseKnowledgeBase(messages: HarnessMessage[]): boolean {
  let lastUserIndex = -1
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user') {
      lastUserIndex = index
      break
    }
  }
  if (lastUserIndex === -1) return false

  const latest = messages[lastUserIndex]!.content
  if (mentionsLegalOrPolicy(latest)) return true

  // Short follow-ups such as "and for 3 years?" inherit the prior topic.
  if (wordCount(latest) > 8) return false
  for (let index = lastUserIndex - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message?.role === 'user') {
      return mentionsLegalOrPolicy(message.content)
    }
  }
  return false
}
