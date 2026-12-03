import { describe, expect, it } from 'vitest'
import {
  addToDay,
  countedSeconds,
  dayKey,
  finishedThisYear,
  goalProgress,
  lastDays,
  mergeDays,
  normaliseGoal,
  secondsInLast,
  shiftDay,
  streaks,
} from '../readingStats'

describe('days', () => {
  it('names the local calendar day', () => {
    expect(dayKey(new Date(2026, 10, 23, 23, 59))).toBe('2026-11-23')
    expect(dayKey(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05')
  })

  it('steps by calendar days, across months, years and leap days', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('adds to a day and forgets what is over a year old', () => {
    const days = addToDay({ '2025-01-01': 100, '2026-11-22': 30 }, '2026-11-23', 45)
    expect(days).toEqual({ '2026-11-22': 30, '2026-11-23': 45 })
    expect(addToDay(days, '2026-11-23', 15)['2026-11-23']).toBe(60)
    expect(addToDay(undefined, '2026-11-23', 0)).toEqual({})
  })

  it('adds the books together, skipping nonsense', () => {
    expect(
      mergeDays([
        { byDay: { '2026-11-23': 60 } },
        { byDay: { '2026-11-23': 30, bad: 5, '2026-11-20': Number.NaN } },
        {},
      ]),
    ).toEqual({ '2026-11-23': 90 })
  })
})

describe('streaks', () => {
  const read = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, 600]))

  it('counts the days in a row up to today', () => {
    expect(streaks(read(['2026-11-21', '2026-11-22', '2026-11-23']), '2026-11-23')).toEqual({
      current: 3,
      longest: 3,
      today: true,
    })
  })

  it('keeps the streak while today is not read yet', () => {
    expect(streaks(read(['2026-11-21', '2026-11-22']), '2026-11-23')).toMatchObject({
      current: 2,
      today: false,
    })
  })

  it('breaks on a missed day, and remembers the longest', () => {
    const days = read([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-20',
      '2026-11-23',
    ])
    expect(streaks(days, '2026-11-23')).toMatchObject({ current: 1, longest: 4 })
  })

  it('does not count a few seconds as a day read', () => {
    expect(streaks({ '2026-11-23': 20 }, '2026-11-23').current).toBe(0)
  })
})

describe('the chart and the goal', () => {
  const days = { '2026-11-23': 900, '2026-11-20': 300, '2026-10-01': 6000 }

  it('lays out the last days, oldest first', () => {
    const bars = lastDays(days, '2026-11-23', 4)
    expect(bars.map((bar) => bar.day)).toEqual([
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
      '2026-11-23',
    ])
    expect(bars.map((bar) => bar.seconds)).toEqual([300, 0, 0, 900])
    expect(secondsInLast(days, '2026-11-23', 7)).toBe(1200)
  })

  it('measures today against the goal', () => {
    expect(goalProgress(days, '2026-11-23', 30)).toBe(0.5)
    expect(goalProgress(days, '2026-11-23', 10)).toBe(1)
    expect(goalProgress(days, '2026-11-23', 0)).toBeNull()
  })

  it('only takes a goal from the list', () => {
    expect(normaliseGoal('20')).toBe(20)
    expect(normaliseGoal(17)).toBe(0)
    expect(normaliseGoal(null)).toBe(0)
  })

  it('counts books finished this year', () => {
    const books = [
      { finishedAt: new Date(2026, 2, 1).getTime() },
      { finishedAt: new Date(2025, 11, 31).getTime() },
      { finishedAt: null },
    ]
    expect(finishedThisYear(books, '2026-11-23')).toBe(1)
  })
})

describe('counting reading time', () => {
  const MIN = 60_000
  it('counts the time since the last count while someone is reading', () => {
    expect(countedSeconds(0, 30_000, 25_000, false)).toBe(30)
  })
  it('counts nothing while the page is hidden', () => {
    expect(countedSeconds(0, 30_000, 25_000, true)).toBe(0)
  })
  it('stops counting ten minutes after the last sign of a reader', () => {
    expect(countedSeconds(0, 60 * MIN, 5 * MIN, false)).toBe(15 * 60)
    expect(countedSeconds(20 * MIN, 60 * MIN, 5 * MIN, false)).toBe(0)
  })
})
