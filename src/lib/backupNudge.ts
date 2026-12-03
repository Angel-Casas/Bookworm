/**
 * When to suggest saving a backup file.
 *
 * Bookworm keeps a reader's books, marks and conversations in this browser and
 * nowhere else. A browser may clear that — Safari after a week of not visiting
 * the site, any browser when the disk runs low — unless the site was granted
 * persistent storage, and even then a lost laptop takes it all. The backup
 * file is the only copy that survives, so the shelf says so: once, quietly,
 * and not again for a fortnight if the reader says "not now".
 *
 * Never in the first day: a reader who has just arrived is being walked round
 * the app already, and a week is the shortest anything is cleared in.
 */

export const DAY_MS = 86_400_000

/** How long "not now" is honoured. */
export const SNOOZE_DAYS = 14
/** A backup older than this, with changes since, is worth refreshing. */
export const STALE_DAYS = 30
/** The same, when the browser has promised to keep the data. */
export const STALE_DAYS_PERSISTED = 60
/** With persistent storage and no backup yet, how long before asking. */
export const FIRST_ASK_DAYS_PERSISTED = 7

export type BackupNudge = 'none' | 'never' | 'stale'

export interface BackupNudgeInput {
  /** The browser promised not to clear this site's data. */
  persisted: boolean
  bookCount: number
  /** When the oldest book on the shelf was added; null with no books. */
  oldestAddedAt: number | null
  /** The latest thing that changed on the shelf (a book added or opened). */
  lastChangeAt: number | null
  lastBackupAt: number | null
  /** When the reader last answered "not now". */
  dismissedAt: number | null
  now: number
}

export function backupNudge(input: BackupNudgeInput): BackupNudge {
  if (input.bookCount === 0 || input.oldestAddedAt === null) return 'none'
  if (input.dismissedAt !== null && input.now - input.dismissedAt < SNOOZE_DAYS * DAY_MS) {
    return 'none'
  }
  const libraryAge = input.now - input.oldestAddedAt
  if (libraryAge < DAY_MS) return 'none'
  if (input.lastBackupAt === null) {
    // Kept data can wait a week for its first backup; data the browser may
    // clear cannot.
    if (input.persisted && libraryAge < FIRST_ASK_DAYS_PERSISTED * DAY_MS) return 'none'
    return 'never'
  }
  const changedSince = input.lastChangeAt !== null && input.lastChangeAt > input.lastBackupAt
  const staleAfter = (input.persisted ? STALE_DAYS_PERSISTED : STALE_DAYS) * DAY_MS
  return changedSince && input.now - input.lastBackupAt >= staleAfter ? 'stale' : 'none'
}

export interface ShelfTimes {
  oldestAddedAt: number | null
  lastChangeAt: number | null
}

/** The two moments the nudge needs, read off the books on the shelf. */
export function shelfTimes(
  books: readonly { addedAt: number; lastOpenedAt?: number | null }[],
): ShelfTimes {
  if (books.length === 0) return { oldestAddedAt: null, lastChangeAt: null }
  let oldest = Infinity
  let latest = -Infinity
  for (const book of books) {
    oldest = Math.min(oldest, book.addedAt)
    latest = Math.max(latest, book.addedAt, book.lastOpenedAt ?? -Infinity)
  }
  return { oldestAddedAt: oldest, lastChangeAt: latest }
}
