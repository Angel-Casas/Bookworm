/** Reading time and page-turn statistics per book. */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import {
  getReadingStats,
  listReadingStats,
  putReadingStats,
  type ReadingStats,
} from '@/services/db'
import { addToDay, dayKey, mergeDays, normaliseGoal, type DayTotals } from '@/lib/readingStats'

const GOAL_KEY = 'bookworm.dailyGoal.v1'

function readGoal(): number {
  try {
    return normaliseGoal(localStorage.getItem(GOAL_KEY))
  } catch {
    return 0
  }
}

export const useStatsStore = defineStore('stats', () => {
  const byBook = ref<Record<string, ReadingStats>>({})
  const loaded = ref(false)

  function statsFor(bookId: string): ReadingStats | null {
    return byBook.value[bookId] ?? null
  }

  async function load(): Promise<void> {
    if (loaded.value) return
    const all = await listReadingStats().catch(() => [])
    byBook.value = Object.fromEntries(all.map((stats) => [stats.bookId, stats]))
    loaded.value = true
  }

  /** Merge one reading session into a book's totals. */
  async function addSession(bookId: string, seconds: number, pageTurns: number): Promise<void> {
    if (seconds <= 0 && pageTurns <= 0) return
    const now = Date.now()
    const current = (await getReadingStats(bookId).catch(() => undefined)) ?? {
      bookId,
      readingSeconds: 0,
      pageTurns: 0,
      firstReadAt: null,
      lastReadAt: null,
    }
    const updated: ReadingStats = {
      bookId,
      readingSeconds: current.readingSeconds + Math.max(0, seconds),
      pageTurns: current.pageTurns + Math.max(0, pageTurns),
      firstReadAt: current.firstReadAt ?? now,
      lastReadAt: now,
      // The day it was read on, for streaks and minutes per day (FEAT-09).
      byDay: addToDay(current.byDay, dayKey(now), Math.max(0, seconds)),
    }
    await putReadingStats(updated).catch(() => undefined)
    byBook.value = { ...byBook.value, [bookId]: updated }
  }

  /** Every book's reading days, added together. */
  const allDays = computed<DayTotals>(() => mergeDays(Object.values(byBook.value)))

  /** Minutes a day the reader means to read; 0 is no goal (kept on this device). */
  const dailyGoal = ref(readGoal())
  function setDailyGoal(minutes: number): void {
    dailyGoal.value = normaliseGoal(minutes)
    try {
      localStorage.setItem(GOAL_KEY, String(dailyGoal.value))
    } catch {
      /* private mode: the goal lasts the visit */
    }
  }

  return { byBook, loaded, statsFor, load, addSession, allDays, dailyGoal, setDailyGoal }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useStatsStore, import.meta.hot))
