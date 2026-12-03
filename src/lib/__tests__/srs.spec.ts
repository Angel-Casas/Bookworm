import { describe, expect, it } from 'vitest'
import {
  gapUnit,
  isDue,
  MIN_EASE,
  newSchedule,
  preview,
  readSchedule,
  RELEARN_MS,
  review,
  startOfDayAfter,
  type Grade,
} from '@/lib/srs'

const NOW = new Date(2026, 11, 3, 15, 30).getTime()

describe('srs', () => {
  it('a new card is due at once', () => {
    const card = newSchedule(NOW)
    expect(isDue(card, NOW)).toBe(true)
    expect(card.ease).toBe(2.5)
  })

  it('due dates fall on the start of a day', () => {
    const next = review(newSchedule(NOW), 'hard', NOW)
    expect(next.due).toBe(startOfDayAfter(NOW, 1))
    expect(new Date(next.due).getHours()).toBe(0)
  })

  it('remembered cards come back further and further apart', () => {
    let card = newSchedule(NOW)
    let at = NOW
    const gaps: number[] = []
    for (let i = 0; i < 6; i++) {
      card = review(card, 'good', at)
      gaps.push(card.interval)
      at = card.due
    }
    expect(gaps).toEqual([2, 3, 8, 20, 50, 125])
  })

  it('a forgotten card comes back within the sitting, and its ease drops', () => {
    const learned = review(review(newSchedule(NOW), 'good', NOW), 'good', NOW)
    const forgot = review(learned, 'again', NOW)
    expect(forgot.due).toBe(NOW + RELEARN_MS)
    expect(forgot.reps).toBe(0)
    expect(forgot.lapses).toBe(1)
    expect(forgot.ease).toBeCloseTo(2.3)
  })

  it('ease never falls below its floor', () => {
    let card = newSchedule(NOW)
    for (let i = 0; i < 20; i++) card = review(card, 'again', NOW)
    expect(card.ease).toBe(MIN_EASE)
  })

  it('a better answer never brings a card back sooner', () => {
    for (const start of [
      newSchedule(NOW),
      review(newSchedule(NOW), 'good', NOW),
      { due: NOW, interval: 1, ease: MIN_EASE, reps: 5, lapses: 4 },
      { due: NOW, interval: 40, ease: 2.7, reps: 6, lapses: 0 },
    ]) {
      const gaps = (['hard', 'good', 'easy'] as Grade[]).map((grade) => preview(start)[grade].days!)
      expect(gaps[0]! < gaps[1]!).toBe(true)
      expect(gaps[1]! < gaps[2]!).toBe(true)
      for (const grade of ['hard', 'good', 'easy'] as Grade[]) {
        expect(review(start, grade, NOW).interval).toBe(preview(start)[grade].days)
      }
    }
  })

  it('reads a damaged schedule back as due now', () => {
    expect(readSchedule({ due: 'soon', ease: 0.2 }, NOW)).toEqual({
      due: NOW,
      interval: 0,
      ease: MIN_EASE,
      reps: 0,
      lapses: 0,
    })
  })

  it('names a gap in the largest unit that fits', () => {
    expect(gapUnit({ minutes: 10 })).toEqual({ n: 10, unit: 'minutes' })
    expect(gapUnit({ days: 3 })).toEqual({ n: 3, unit: 'days' })
    expect(gapUnit({ days: 60 })).toEqual({ n: 2, unit: 'months' })
    expect(gapUnit({ days: 730 })).toEqual({ n: 2, unit: 'years' })
  })
})
