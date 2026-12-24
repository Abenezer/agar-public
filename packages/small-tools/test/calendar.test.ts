import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ethiopianToGregorian,
  getCurrentDate,
  gregorianToEthiopian,
} from '../src/index.ts'

describe('gregorian to Ethiopian conversion', () => {
  it('converts Ethiopian New Year to Meskerem 1', () => {
    const result = gregorianToEthiopian('2025-09-11')

    expect(result.ethiopian).toEqual({
      calendar: 'ethiopian',
      date: '2018-01-01',
      year: 2018,
      month: 1,
      day: 1,
      monthName: 'Meskerem',
      weekday: 'Thursday',
      formatted: 'Meskerem 1, 2018 EC',
    })
    expect(result.gregorian).toEqual({
      calendar: 'gregorian',
      date: '2025-09-11',
      year: 2025,
      month: 9,
      day: 11,
      monthName: 'September',
      weekday: 'Thursday',
      formatted: 'September 11, 2025',
    })
  })

  it('converts known reference dates', () => {
    expect(gregorianToEthiopian('1900-01-01').ethiopian).toMatchObject({
      date: '1892-04-23',
      weekday: 'Monday',
      formatted: 'Tahsas 23, 1892 EC',
    })
    expect(gregorianToEthiopian('2023-09-12').ethiopian).toMatchObject({
      date: '2016-01-01',
      monthName: 'Meskerem',
      weekday: 'Tuesday',
    })
    expect(gregorianToEthiopian('2023-09-11').ethiopian).toMatchObject({
      date: '2015-13-06',
      monthName: 'Pagume',
      formatted: 'Pagume 6, 2015 EC',
      weekday: 'Monday',
    })
    expect(gregorianToEthiopian('2024-02-29').ethiopian).toMatchObject({
      date: '2016-06-21',
      monthName: 'Yekatit',
      weekday: 'Thursday',
    })
    expect(gregorianToEthiopian('2026-12-24').ethiopian).toMatchObject({
      date: '2019-04-15',
      monthName: 'Tahsas',
      formatted: 'Tahsas 15, 2019 EC',
    })
  })
})

describe('ethiopian to Gregorian conversion', () => {
  it('converts Meskerem 1, 2018 EC to 2025-09-11', () => {
    const result = ethiopianToGregorian('2018-01-01')

    expect(result.gregorian).toEqual({
      calendar: 'gregorian',
      date: '2025-09-11',
      year: 2025,
      month: 9,
      day: 11,
      monthName: 'September',
      weekday: 'Thursday',
      formatted: 'September 11, 2025',
    })
    expect(result.ethiopian).toEqual({
      calendar: 'ethiopian',
      date: '2018-01-01',
      year: 2018,
      month: 1,
      day: 1,
      monthName: 'Meskerem',
      weekday: 'Thursday',
      formatted: 'Meskerem 1, 2018 EC',
    })
  })

  it('converts Pagume 6 in leap years only', () => {
    expect(ethiopianToGregorian('2015-13-06').gregorian.date).toBe(
      '2023-09-11',
    )
    expect(() => ethiopianToGregorian('2016-13-06')).toThrow(/Pagume/)
    expect(ethiopianToGregorian('2016-13-05').gregorian.date).toBe(
      '2024-09-10',
    )
  })

  it('converts the Ethiopian epoch', () => {
    expect(ethiopianToGregorian('0001-01-01').gregorian).toMatchObject({
      date: '0008-08-27',
      year: 8,
      month: 8,
      day: 27,
      weekday: 'Wednesday',
      formatted: 'August 27, 8',
    })
  })
})

describe('validation', () => {
  it('rejects malformed date strings', () => {
    expect(() => gregorianToEthiopian('2025-9-11')).toThrow(/YYYY-MM-DD/)
    expect(() => ethiopianToGregorian('11/09/2025')).toThrow(/YYYY-MM-DD/)
  })

  it('rejects impossible Gregorian dates', () => {
    expect(() => gregorianToEthiopian('2025-02-29')).toThrow(
      /Invalid Gregorian date/,
    )
    expect(() => gregorianToEthiopian('2024-04-31')).toThrow(
      /Invalid Gregorian date/,
    )
    expect(() => gregorianToEthiopian('2025-13-01')).toThrow(
      /Invalid Gregorian date/,
    )
  })

  it('rejects impossible Ethiopian dates', () => {
    expect(() => ethiopianToGregorian('2018-01-31')).toThrow(
      /Invalid Ethiopian date/,
    )
    expect(() => ethiopianToGregorian('2018-14-01')).toThrow(
      /Invalid Ethiopian date/,
    )
    expect(() => ethiopianToGregorian('2018-04-00')).toThrow(
      /Invalid Ethiopian date/,
    )
  })

  it('rejects out-of-range years', () => {
    expect(() => gregorianToEthiopian('0000-01-01')).toThrow(/invalid/i)
    expect(() => ethiopianToGregorian('10000-01-01')).toThrow(
      /Invalid Ethiopian year/,
    )
  })

  it('rejects Gregorian dates before the Ethiopian epoch', () => {
    expect(() => gregorianToEthiopian('0008-08-26')).toThrow(/epoch/i)
  })

  it('rejects Ethiopian dates that convert past Gregorian year 9999', () => {
    expect(ethiopianToGregorian('9992-02-21').gregorian.date).toBe(
      '9999-12-31',
    )
    expect(() => ethiopianToGregorian('9992-02-22')).toThrow(
      /outside the supported range/,
    )
  })
})

describe('getCurrentDate', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('defaults to Africa/Addis_Ababa', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T21:30:00Z'))

    const result = getCurrentDate()

    expect(result.timeZone).toBe('Africa/Addis_Ababa')
    expect(result.gregorian).toMatchObject({
      date: '2026-12-25',
      weekday: 'Friday',
      formatted: 'December 25, 2026',
    })
    expect(result.ethiopian).toMatchObject({
      date: '2019-04-16',
      monthName: 'Tahsas',
      weekday: 'Friday',
      formatted: 'Tahsas 16, 2019 EC',
    })
  })

  it('respects the requested IANA time zone', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T21:30:00Z'))

    expect(getCurrentDate('UTC').gregorian.date).toBe('2026-12-24')
    expect(getCurrentDate('Africa/Addis_Ababa').gregorian.date).toBe(
      '2026-12-25',
    )
  })

  it('rejects invalid time zones and UTC offsets', () => {
    expect(() => getCurrentDate('Mars/Olympus_Mons')).toThrow(
      /Invalid time zone/,
    )
    expect(() => getCurrentDate('+03:00')).toThrow(/Invalid time zone/)
    expect(getCurrentDate('Asia/Kolkata').gregorian.date).toBeTruthy()
  })
})

describe('round-trip properties', () => {
  it('round-trips every Gregorian day from 1900 to 2100 through Ethiopian', () => {
    const mismatches: string[] = []
    for (
      let time = Date.UTC(1900, 0, 1);
      time <= Date.UTC(2100, 11, 31);
      time += 86_400_000
    ) {
      const iso = new Date(time).toISOString().slice(0, 10)
      const ethiopian = gregorianToEthiopian(iso).ethiopian.date
      const back = ethiopianToGregorian(ethiopian).gregorian.date
      if (back !== iso) mismatches.push(`${iso} -> ${ethiopian} -> ${back}`)
    }

    expect(mismatches).toEqual([])
  })
})
