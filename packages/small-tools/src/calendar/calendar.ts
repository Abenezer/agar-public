export type CalendarKind = 'gregorian' | 'ethiopian'

export interface CalendarDate {
  calendar: CalendarKind
  /** Zero-padded YYYY-MM-DD in this calendar. */
  date: string
  year: number
  month: number
  day: number
  monthName: string
  weekday: string
  /** Human-readable form, e.g. "Meskerem 1, 2018 EC". */
  formatted: string
}

export interface CalendarConversion {
  gregorian: CalendarDate
  ethiopian: CalendarDate
}

export interface CurrentDate {
  timeZone: string
  gregorian: CalendarDate
  ethiopian: CalendarDate
}

export class CalendarError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CalendarError'
  }
}

export const ETHIOPIAN_MONTH_NAMES = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
] as const

export const GREGORIAN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

/** JDN of Meskerem 1, 1 EC (0008-08-27 proleptic Gregorian). */
const ETHIOPIAN_EPOCH_JDN = 1724221
const MIN_YEAR = 1
const MAX_YEAR = 9999
const DEFAULT_TIME_ZONE = 'Africa/Addis_Ababa'

const CALENDAR_META: Record<
  CalendarKind,
  { monthNames: readonly string[]; suffix: string }
> = {
  gregorian: { monthNames: GREGORIAN_MONTH_NAMES, suffix: '' },
  ethiopian: { monthNames: ETHIOPIAN_MONTH_NAMES, suffix: ' EC' },
}

function getSupportedTimeZones(): ReadonlySet<string> | null {
  const intl = Intl as typeof Intl & {
    supportedValuesOf?: (key: 'timeZone') => string[]
  }
  if (typeof intl.supportedValuesOf !== 'function') return null
  return new Set([...intl.supportedValuesOf('timeZone'), 'UTC'])
}

const SUPPORTED_TIME_ZONES = getSupportedTimeZones()

interface DateParts {
  year: number
  month: number
  day: number
}

function parseIsoDate(input: string, label: string): DateParts {
  if (typeof input !== 'string') {
    throw new CalendarError(`${label} date must be a string in YYYY-MM-DD format.`)
  }

  const match = /^(\d+)-(\d{2})-(\d{2})$/.exec(input)
  if (!match) {
    throw new CalendarError(
      `Invalid ${label} date "${input}". Use YYYY-MM-DD format.`,
    )
  }

  const yearText = match[1]
  if (yearText.length !== 4) {
    throw new CalendarError(
      `Invalid ${label} year "${yearText}". Use a four-digit year from ${MIN_YEAR} to ${MAX_YEAR}.`,
    )
  }

  const year = Number(yearText)
  const month = Number(match[2])
  const day = Number(match[3])

  if (year < MIN_YEAR || year > MAX_YEAR) {
    throw new CalendarError(
      `Invalid ${label} year ${year}. Supported years are ${MIN_YEAR} through ${MAX_YEAR}.`,
    )
  }

  return { year, month, day }
}

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function isEthiopianLeapYear(year: number): boolean {
  return year % 4 === 3
}

function daysInGregorianMonth(year: number, month: number): number {
  if (month === 2) return isGregorianLeapYear(year) ? 29 : 28
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

function jdnFromGregorian({ year, month, day }: DateParts): number {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  )
}

function gregorianFromJdn(jdn: number): DateParts {
  const a = jdn + 32044
  const b = Math.floor((4 * a + 3) / 146097)
  const c = a - Math.floor((146097 * b) / 4)
  const d = Math.floor((4 * c + 3) / 1461)
  const e = c - Math.floor((1461 * d) / 4)
  const m = Math.floor((5 * e + 2) / 153)
  return {
    day: e - Math.floor((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * Math.floor(m / 10),
    year: 100 * b + d - 4800 + Math.floor(m / 10),
  }
}

function daysBeforeEthiopianYear(year: number): number {
  return 365 * (year - 1) + Math.floor(year / 4)
}

function ethiopianFromJdn(jdn: number): DateParts {
  const days = jdn - ETHIOPIAN_EPOCH_JDN
  if (days < 0) {
    throw new CalendarError(
      'Gregorian date is before the Ethiopian epoch (Meskerem 1, 1 EC).',
    )
  }

  let year = Math.floor((4 * days + 1461) / 1461)
  while (daysBeforeEthiopianYear(year) > days) year -= 1
  while (daysBeforeEthiopianYear(year + 1) <= days) year += 1

  const dayOfYear = days - daysBeforeEthiopianYear(year)
  return {
    year,
    month: Math.floor(dayOfYear / 30) + 1,
    day: (dayOfYear % 30) + 1,
  }
}

function jdnFromEthiopian({ year, month, day }: DateParts): number {
  return (
    ETHIOPIAN_EPOCH_JDN +
    daysBeforeEthiopianYear(year) +
    (month - 1) * 30 +
    (day - 1)
  )
}

function daysInEthiopianMonth(year: number, month: number): number {
  if (month === 13) return isEthiopianLeapYear(year) ? 6 : 5
  return 30
}

function weekdayFromJdn(jdn: number): string {
  return WEEKDAY_NAMES[jdn % 7]
}

function formatIsoDate(parts: DateParts): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

function toCalendarDate(
  calendar: CalendarKind,
  parts: DateParts,
  jdn: number,
): CalendarDate {
  const meta = CALENDAR_META[calendar]
  const monthName = meta.monthNames[parts.month - 1]
  const weekday = weekdayFromJdn(jdn)
  const date = formatIsoDate(parts)
  const formatted = `${monthName} ${parts.day}, ${parts.year}${meta.suffix}`

  return {
    calendar,
    date,
    year: parts.year,
    month: parts.month,
    day: parts.day,
    monthName,
    weekday,
    formatted,
  }
}

function validateGregorianDate(parts: DateParts, input: string): void {
  if (
    parts.month < 1 ||
    parts.month > 12 ||
    parts.day < 1 ||
    parts.day > daysInGregorianMonth(parts.year, parts.month)
  ) {
    throw new CalendarError(`Invalid Gregorian date "${input}".`)
  }
}

function validateEthiopianDate(parts: DateParts, input: string): void {
  if (parts.month < 1 || parts.month > 13) {
    throw new CalendarError(`Invalid Ethiopian date "${input}".`)
  }

  if (parts.day < 1 || parts.day > daysInEthiopianMonth(parts.year, parts.month)) {
    if (parts.month === 13) {
      throw new CalendarError(
        `Invalid Ethiopian date "${input}": Pagume has ${daysInEthiopianMonth(parts.year, parts.month)} days in ${parts.year} EC.`,
      )
    }
    throw new CalendarError(`Invalid Ethiopian date "${input}".`)
  }
}

export function gregorianToEthiopian(date: string): CalendarConversion {
  const parts = parseIsoDate(date, 'Gregorian')
  validateGregorianDate(parts, date)

  const jdn = jdnFromGregorian(parts)
  const ethiopianParts = ethiopianFromJdn(jdn)
  const gregorianParts = gregorianFromJdn(jdn)

  return {
    gregorian: toCalendarDate('gregorian', gregorianParts, jdn),
    ethiopian: toCalendarDate('ethiopian', ethiopianParts, jdn),
  }
}

export function getCurrentDate(timeZone = DEFAULT_TIME_ZONE): CurrentDate {
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    })
  } catch {
    throw new CalendarError(
      `Invalid time zone "${timeZone}". Use an IANA time zone name such as "Africa/Addis_Ababa".`,
    )
  }

  const resolvedTimeZone = formatter.resolvedOptions().timeZone
  if (
    SUPPORTED_TIME_ZONES &&
    !SUPPORTED_TIME_ZONES.has(timeZone) &&
    !SUPPORTED_TIME_ZONES.has(resolvedTimeZone)
  ) {
    throw new CalendarError(
      `Invalid time zone "${timeZone}". Use an IANA time zone name such as "Africa/Addis_Ababa".`,
    )
  }

  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date())
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  )

  const date = formatIsoDate({
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  })
  const converted = gregorianToEthiopian(date)

  return {
    timeZone: resolvedTimeZone,
    gregorian: converted.gregorian,
    ethiopian: converted.ethiopian,
  }
}

export function ethiopianToGregorian(date: string): CalendarConversion {
  const parts = parseIsoDate(date, 'Ethiopian')
  validateEthiopianDate(parts, date)

  const jdn = jdnFromEthiopian(parts)
  const gregorianParts = gregorianFromJdn(jdn)
  if (gregorianParts.year > MAX_YEAR) {
    throw new CalendarError(
      `Invalid Ethiopian date "${date}": the converted Gregorian year is outside the supported range (1-${MAX_YEAR}).`,
    )
  }

  const ethiopianParts = ethiopianFromJdn(jdn)

  return {
    gregorian: toCalendarDate('gregorian', gregorianParts, jdn),
    ethiopian: toCalendarDate('ethiopian', ethiopianParts, jdn),
  }
}
