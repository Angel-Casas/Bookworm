/**
 * Reading over days (FEAT-09): minutes per day, streaks, a daily goal.
 *
 * Each book's stats keep `byDay` — seconds read per LOCAL calendar day,
 * "2026-11-23" → 1260 — added to on every flush of a reading session. The
 * shelf-wide picture is those maps added together. Pure: the day a moment
 * falls on is the reader's own day, read from the Date in this browser.
 */

/** Seconds read per local day, keyed "YYYY-MM-DD". */
export type DayTotals = Record<string, number>

/** How many days a book's record keeps: a year and a bit, enough for "this year". */
export const KEEP_DAYS = 400
/** Reading under a minute on a day does not keep a streak alive. */
export const STREAK_MIN_SECONDS = 60

const pad = (n: number): string => String(n).padStart(2, '0')

/** The reader's own calendar day for a moment. */
export function dayKey(at: number | Date): string {
  const date = at instanceof Date ? at : new Date(at)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The day `offset` days from `key` (negative is earlier). Calendar days, not 24-hour steps. */
export function shiftDay(key: string, offset: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  return dayKey(new Date(y, m - 1, d + offset))
}

/** Add seconds to a day, dropping days older than KEEP_DAYS before `key`. */
export function addToDay(days: DayTotals | undefined, key: string, seconds: number): DayTotals {
  const next: DayTotals = { ...days }
  if (seconds > 0) next[key] = (next[key] ?? 0) + seconds
  const oldest = shiftDay(key, -KEEP_DAYS)
  for (const day of Object.keys(next)) if (day < oldest) delete next[day]
  return next
}

/** Every book's days, added together. Malformed entries are skipped, not trusted. */
export function mergeDays(books: readonly { byDay?: DayTotals }[]): DayTotals {
  const all: DayTotals = {}
  for (const book of books)
    for (const [day, seconds] of Object.entries(book.byDay ?? {}))
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(seconds) && seconds > 0)
        all[day] = (all[day] ?? 0) + seconds
  return all
}

export interface Streaks {
  /** Days in a row up to today — or up to yesterday, while today is still young. */
  current: number
  longest: number
  /** Whether today already counts. */
  today: boolean
}

/**
 * The run of reading days. Today not read YET does not break the streak — the
 * day is not over — so a reader who read every day this week sees 7 at
 * breakfast, not 0.
 */
export function streaks(days: DayTotals, today: string): Streaks {
  const read = (key: string): boolean => (days[key] ?? 0) >= STREAK_MIN_SECONDS
  const readToday = read(today)
  let current = 0
  for (let key = readToday ? today : shiftDay(today, -1); read(key); key = shiftDay(key, -1))
    current += 1

  let longest = 0
  let run = 0
  let previous: string | null = null
  for (const key of Object.keys(days).filter(read).sort()) {
    run = previous !== null && shiftDay(previous, 1) === key ? run + 1 : 1
    longest = Math.max(longest, run)
    previous = key
  }
  return { current, longest: Math.max(longest, current), today: readToday }
}

/** The last `count` days, oldest first, ending today: the bars of the chart. */
export function lastDays(
  days: DayTotals,
  today: string,
  count: number,
): { day: string; seconds: number }[] {
  const out: { day: string; seconds: number }[] = []
  for (let back = count - 1; back >= 0; back -= 1) {
    const day = shiftDay(today, -back)
    out.push({ day, seconds: days[day] ?? 0 })
  }
  return out
}

/** Seconds read in the `count` days ending today. */
export function secondsInLast(days: DayTotals, today: string, count: number): number {
  return lastDays(days, today, count).reduce((sum, entry) => sum + entry.seconds, 0)
}

/** How far today is toward a goal of `minutes`, 0–1; null when there is no goal. */
export function goalProgress(days: DayTotals, today: string, minutes: number): number | null {
  if (!(minutes > 0)) return null
  return Math.min(1, (days[today] ?? 0) / (minutes * 60))
}

/** Goals a reader can pick, in minutes; 0 is none. */
export const GOAL_CHOICES = [0, 10, 15, 20, 30, 45, 60] as const

/** A stored goal, made safe: anything not on the list is no goal. */
export function normaliseGoal(raw: unknown): number {
  const value = Number(raw)
  return (GOAL_CHOICES as readonly number[]).includes(value) ? value : 0
}

/** Books finished in the calendar year of `today`. */
export function finishedThisYear(
  books: readonly { finishedAt?: number | null }[],
  today: string,
): number {
  const year = today.slice(0, 4)
  return books.filter((book) => book.finishedAt != null && dayKey(book.finishedAt).startsWith(year))
    .length
}

/** After this long with no page turned, key pressed or tap, the reader has gone. */
export const IDLE_AFTER_MS = 10 * 60 * 1000

/**
 * How many of the seconds since the last count were reading. None while the
 * page was out of sight (a background tab, a phone in a pocket), and none past
 * IDLE_AFTER_MS beyond the last sign of a reader — a book left open on a desk
 * overnight is not eight hours read.
 */
export function countedSeconds(
  since: number,
  now: number,
  lastActivityAt: number,
  hidden: boolean,
  idleAfterMs: number = IDLE_AFTER_MS,
): number {
  if (hidden || now <= since) return 0
  const end = Math.min(now, Math.max(since, lastActivityAt + idleAfterMs))
  return Math.round((end - since) / 1000)
}
