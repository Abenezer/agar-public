import { afterEach, describe, expect, it, vi } from 'vitest'

import { calendarTools } from '../src/ai.ts'

describe('AI SDK calendar tools', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('exposes the three calendar tools', () => {
    expect(Object.keys(calendarTools).sort()).toEqual([
      'ethiopian_to_gregorian',
      'get_current_date',
      'gregorian_to_ethiopian',
    ])
  })

  it('converts in both directions', async () => {
    const toEthiopian = await calendarTools.gregorian_to_ethiopian.execute!(
      { date: '2025-09-11' },
      { toolCallId: 'test-1', messages: [], context: {} },
    )
    expect(toEthiopian).toMatchObject({
      ethiopian: { date: '2018-01-01', formatted: 'Meskerem 1, 2018 EC' },
    })

    const toGregorian = await calendarTools.ethiopian_to_gregorian.execute!(
      { date: '2015-13-06' },
      { toolCallId: 'test-2', messages: [], context: {} },
    )
    expect(toGregorian).toMatchObject({
      gregorian: { date: '2023-09-11' },
    })
  })

  it('returns today in both calendars with the requested time zone', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T21:30:00Z'))

    const result = await calendarTools.get_current_date.execute!(
      { timeZone: 'Africa/Addis_Ababa' },
      { toolCallId: 'test-3', messages: [], context: {} },
    )

    expect(result).toMatchObject({
      timeZone: 'Africa/Addis_Ababa',
      gregorian: { date: '2026-12-25' },
      ethiopian: { date: '2019-04-16' },
    })
  })

  it('surfaces validation errors', async () => {
    await expect(
      calendarTools.gregorian_to_ethiopian.execute!(
        { date: '2025-02-29' },
        { toolCallId: 'test-4', messages: [], context: {} },
      ),
    ).rejects.toThrow(/Invalid Gregorian date/)
  })
})
