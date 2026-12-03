/**
 * Keeping the library safe: persistent storage, and the backup nudge.
 *
 * The library lives only in this browser (ADR-002), so two things stand
 * between a reader and losing it: the browser agreeing not to clear it, and a
 * backup file. This store asks for the first and remembers the second, and
 * decides — through lib/backupNudge — when the shelf should mention it.
 */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { backupNudge, shelfTimes, type BackupNudge } from '@/lib/backupNudge'
import { isPersisted, requestPersistence } from '@/services/storage'
import { useLibraryStore } from '@/stores/library'

/** When the last backup file was saved. A preference-like fact about this
 *  browser, so localStorage, like the theme (ADR-017). */
const LAST_BACKUP_KEY = 'bookworm.lastBackup.v1'
const NUDGE_DISMISSED_KEY = 'bookworm.backupNudgeDismissed.v1'

function readTime(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function writeTime(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage unavailable: the shelf will simply ask again next time.
  }
}

export const useSafekeepingStore = defineStore('safekeeping', () => {
  /** Null until the browser has been asked. */
  const persisted = ref<boolean | null>(null)
  const lastBackupAt = ref<number | null>(readTime(LAST_BACKUP_KEY))
  const dismissedAt = ref<number | null>(readTime(NUDGE_DISMISSED_KEY))
  /** Read once per visit to the shelf; the nudge does not need a ticking clock. */
  const now = ref(Date.now())

  async function check(): Promise<void> {
    now.value = Date.now()
    persisted.value = await isPersisted()
  }

  /**
   * Ask the browser to keep the library. Called once there is something to
   * keep (a book imported or restored); asking again is harmless, and a
   * browser that said no may say yes later, once the site is used more.
   */
  async function protect(): Promise<boolean> {
    if (persisted.value === true) return true
    persisted.value = (await isPersisted()) || (await requestPersistence())
    return persisted.value
  }

  function markBackedUp(): void {
    lastBackupAt.value = Date.now()
    writeTime(LAST_BACKUP_KEY, lastBackupAt.value)
  }

  function dismiss(): void {
    dismissedAt.value = Date.now()
    writeTime(NUDGE_DISMISSED_KEY, dismissedAt.value)
  }

  const nudge = computed<BackupNudge>(() => {
    const library = useLibraryStore()
    if (!library.loaded || persisted.value === null) return 'none'
    return backupNudge({
      persisted: persisted.value,
      bookCount: library.books.length,
      ...shelfTimes(library.books),
      lastBackupAt: lastBackupAt.value,
      dismissedAt: dismissedAt.value,
      now: now.value,
    })
  })

  return { persisted, lastBackupAt, nudge, check, protect, markBackedUp, dismiss }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useSafekeepingStore, import.meta.hot))
