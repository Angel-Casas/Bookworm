/**
 * When a flashcard comes back. Pure.
 *
 * Spaced repetition in its plainest well-tried form (SM-2, as Anki and most
 * of its descendants use it): each card carries an "ease", and every time it
 * is remembered its gap grows by that much. Forgotten, it comes back within
 * the same sitting and its ease drops, so a hard card returns more often for
 * good. Four answers, as in Anki, because "I got it, but only just" and "that
 * was trivial" are both worth telling apart from "I got it".
 *
 * Days are counted, not hours: a card due "in 3 days" is due from the start
 * of that day in the reader's own time, so a morning review is not short of
 * cards that fall due at teatime.
 */

export type Grade = 'again' | 'hard' | 'good' | 'easy'
export const GRADES: readonly Grade[] = ['again', 'hard', 'good', 'easy']

export interface Schedule {
  /** When it is next due (ms since epoch). */
  due: number
  /** The last gap, in days; 0 until first remembered. */
  interval: number
  /** How fast the gap grows: 1.3 at the hardest, 2.5 to start. */
  ease: number
  /** Times remembered in a row. */
  reps: number
  /** Times forgotten, ever. */
  lapses: number
}

export const START_EASE = 2.5
export const MIN_EASE = 1.3
/** Ten minutes: a forgotten card comes back before the sitting ends. */
export const RELEARN_MS = 10 * 60 * 1000
/** Nothing waits longer than this. */
export const MAX_INTERVAL_DAYS = 3650

/** A new card: due now. */
export function newSchedule(now: number): Schedule {
  return { due: now, interval: 0, ease: START_EASE, reps: 0, lapses: 0 }
}

/** The start of the day `days` after `now`, in the reader's own time. */
export function startOfDayAfter(now: number, days: number): number {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

/** The next gap in days for each answer — strictly growing from hard to easy. */
function nextIntervals(schedule: Schedule): Record<Exclude<Grade, 'again'>, number> {
  const { interval, ease, reps } = schedule
  let hard: number
  let good: number
  let easy: number
  if (reps === 0) {
    hard = 1
    good = 2
    easy = 4
  } else if (reps === 1) {
    hard = 2
    good = 3
    easy = 6
  } else {
    hard = Math.round(interval * 1.2)
    good = Math.round(interval * ease)
    easy = Math.round(interval * ease * 1.3)
  }
  // Each a day longer than the one below, at least: an answer that sounds
  // better must never bring the card back sooner.
  good = Math.max(good, hard + 1)
  easy = Math.max(easy, good + 1)
  const cap = (days: number): number => Math.min(MAX_INTERVAL_DAYS, Math.max(1, days))
  return { hard: cap(hard), good: cap(good), easy: cap(easy) }
}

/** The card after an answer. */
export function review(schedule: Schedule, grade: Grade, now: number): Schedule {
  if (grade === 'again') {
    return {
      due: now + RELEARN_MS,
      interval: 0,
      ease: Math.max(MIN_EASE, schedule.ease - 0.2),
      reps: 0,
      lapses: schedule.lapses + 1,
    }
  }
  const interval = nextIntervals(schedule)[grade]
  const ease =
    grade === 'hard'
      ? Math.max(MIN_EASE, schedule.ease - 0.15)
      : grade === 'easy'
        ? schedule.ease + 0.15
        : schedule.ease
  return {
    due: startOfDayAfter(now, interval),
    interval,
    ease: Math.round(ease * 100) / 100,
    reps: schedule.reps + 1,
    lapses: schedule.lapses,
  }
}

/** What each answer would mean, shown on its button: minutes for "again", else days. */
export function preview(schedule: Schedule): Record<Grade, { minutes?: number; days?: number }> {
  const next = nextIntervals(schedule)
  return {
    again: { minutes: RELEARN_MS / 60000 },
    hard: { days: next.hard },
    good: { days: next.good },
    easy: { days: next.easy },
  }
}

export function isDue(schedule: Schedule, now: number): boolean {
  return schedule.due <= now
}

/** Read a schedule back from storage or a backup; a damaged one starts over, due now. */
export function readSchedule(value: unknown, now: number): Schedule {
  const raw = (value ?? {}) as Partial<Schedule>
  const number = (n: unknown, fallback: number): number =>
    typeof n === 'number' && Number.isFinite(n) ? n : fallback
  return {
    due: number(raw.due, now),
    interval: Math.min(MAX_INTERVAL_DAYS, Math.max(0, number(raw.interval, 0))),
    ease: Math.max(MIN_EASE, number(raw.ease, START_EASE)),
    reps: Math.max(0, Math.round(number(raw.reps, 0))),
    lapses: Math.max(0, Math.round(number(raw.lapses, 0))),
  }
}

/** A gap in the largest unit that fits, for the buttons: 10 min, 3 d, 2 mo, 1 y. */
export function gapUnit(gap: { minutes?: number; days?: number }): {
  n: number
  unit: 'minutes' | 'days' | 'months' | 'years'
} {
  if (gap.minutes !== undefined) return { n: gap.minutes, unit: 'minutes' }
  const days = gap.days ?? 1
  if (days >= 365) return { n: Math.round((days / 365) * 10) / 10, unit: 'years' }
  if (days >= 45) return { n: Math.round(days / 30), unit: 'months' }
  return { n: days, unit: 'days' }
}
