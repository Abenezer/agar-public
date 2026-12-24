import { z } from 'zod'

export const breakdownToneSchema = z.enum([
  'positive',
  'negative',
  'neutral',
  'warning',
])

export type BreakdownTone = z.infer<typeof breakdownToneSchema>

const badgeSchema = z.object({
  label: z.string().min(1),
  tone: breakdownToneSchema.optional(),
})

const headerSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  badge: badgeSchema.optional(),
})

const heroMetricSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  sublabel: z.string().optional(),
  tone: breakdownToneSchema.optional(),
})

const itemSchema = z.object({
  label: z.string().min(1),
  value: z.string().min(1),
  hint: z.string().optional(),
  tone: breakdownToneSchema.optional(),
})

const splitBarSchema = z.object({
  caption: z.string().optional(),
  segments: z.array(
    z.object({
      label: z.string().min(1),
      value: z.number(),
      tone: breakdownToneSchema.optional(),
    }),
  ),
})

const footnoteSchema = z.object({
  assumptions: z.array(z.string().min(1)).optional(),
  legal: z.string().optional(),
})

/**
 * The single visual contract shared by every backend MCP and the frontend.
 * Values are backend-formatted display strings; only splitBar segment values
 * are raw numbers because the card needs them to compute widths.
 */
export const breakdownSchema = z.object({
  schemaVersion: z.literal(1),
  header: headerSchema,
  heroMetric: heroMetricSchema,
  items: z.array(itemSchema).optional(),
  splitBar: splitBarSchema.optional(),
  footnote: footnoteSchema.optional(),
})

export type BreakdownPayload = z.infer<typeof breakdownSchema>

const publicMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1),
  breakdown: breakdownSchema.optional(),
})

export type PublicEstimateMessage = z.infer<typeof publicMessageSchema>

export const estimateRequestSchema = z.object({
  messages: z
    .array(publicMessageSchema)
    .min(1)
    .refine((messages) => messages[messages.length - 1]?.role === 'user', {
      message: 'The last message must be a user message.',
    }),
})

export type EstimateRequest = z.infer<typeof estimateRequestSchema>

export const publicSseEventSchemas = {
  breakdown: breakdownSchema,
  toolCall: z.object({
    name: z.string().min(1),
    input: z.json(),
  }),
  message: z.object({ delta: z.string() }),
  done: z.object({ suggestions: z.array(z.string().min(1)).optional() }),
  error: z.object({ error: z.string().min(1) }),
} as const

export type PublicSseDoneData = z.infer<typeof publicSseEventSchemas.done>
export type PublicToolCall = z.infer<typeof publicSseEventSchemas.toolCall>
