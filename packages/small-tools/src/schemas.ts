import { z } from 'zod'

import type {
  CalendarConversion,
  CalendarDate,
  CurrentDate,
} from './calendar/calendar.ts'

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .describe('Date in YYYY-MM-DD format')

export const conversionInputSchema = z.object({
  date: isoDateSchema,
})

export const currentDateInputSchema = z.object({
  timeZone: z
    .string()
    .optional()
    .describe(
      'Optional IANA time zone name, e.g. "Africa/Addis_Ababa" (default) or "UTC"',
    ),
})

export const calendarDateSchema = z.object({
  calendar: z.enum(['gregorian', 'ethiopian']),
  date: z.string().describe('Zero-padded YYYY-MM-DD in this calendar'),
  year: z.number().int(),
  month: z.number().int(),
  day: z.number().int(),
  monthName: z.string(),
  weekday: z.string(),
  formatted: z.string(),
}) satisfies z.ZodType<CalendarDate>

export const conversionOutputSchema = z.object({
  gregorian: calendarDateSchema,
  ethiopian: calendarDateSchema,
}) satisfies z.ZodType<CalendarConversion>

export const currentDateOutputSchema = z.object({
  timeZone: z.string(),
  gregorian: calendarDateSchema,
  ethiopian: calendarDateSchema,
}) satisfies z.ZodType<CurrentDate>
