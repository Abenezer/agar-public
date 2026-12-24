import type { z } from 'zod'

import {
  ethiopianToGregorian,
  getCurrentDate,
  gregorianToEthiopian,
} from './calendar/calendar.ts'
import {
  conversionInputSchema,
  conversionOutputSchema,
  currentDateInputSchema,
  currentDateOutputSchema,
} from './schemas.ts'

export const ethiopianToGregorianTool = {
  name: 'ethiopian_to_gregorian',
  title: 'Ethiopian to Gregorian date',
  description:
    'Convert an Ethiopian calendar date (YYYY-MM-DD, Amete Mihret era) to the Gregorian calendar. Returns the date in both calendars, including month name, weekday, and formatted text.',
  inputSchema: conversionInputSchema,
  outputSchema: conversionOutputSchema,
  execute: async (input: z.infer<typeof conversionInputSchema>) =>
    ethiopianToGregorian(input.date),
} as const

export const gregorianToEthiopianTool = {
  name: 'gregorian_to_ethiopian',
  title: 'Gregorian to Ethiopian date',
  description:
    'Convert a Gregorian calendar date (YYYY-MM-DD) to the Ethiopian calendar (Amete Mihret era). Returns the date in both calendars, including month name, weekday, and formatted text.',
  inputSchema: conversionInputSchema,
  outputSchema: conversionOutputSchema,
  execute: async (input: z.infer<typeof conversionInputSchema>) =>
    gregorianToEthiopian(input.date),
} as const

export const getCurrentDateTool = {
  name: 'get_current_date',
  title: 'Get current date in both calendars',
  description:
    'Get today’s date in both the Gregorian and Ethiopian calendars. Defaults to the Africa/Addis_Ababa time zone (UTC+3); pass an IANA timeZone such as "UTC" to override.',
  inputSchema: currentDateInputSchema,
  outputSchema: currentDateOutputSchema,
  execute: async (input: z.infer<typeof currentDateInputSchema>) =>
    getCurrentDate(input.timeZone),
} as const
