/**
 * What a restore will do, decided before it does anything (BUG-17). Pure.
 *
 * A restore used to put every record from the backup over whatever was on the
 * device: last month's backup restored on the same phone rolled every book
 * back to last month's page, and replaced newer conversations with older ones,
 * without a word. Now it merges — each thing kept from whichever side is newer
 * — and the reader is shown the plan, in numbers, before saying yes.
 *
 *   books          new → added; known → the side opened (or finished) more
 *                  recently wins; a tie keeps what is here
 *   conversations  the one updated later wins
 *   reading stats  the one read later wins
 *   marks, spend   added when this device does not have them (by id) — a
 *                  mark is never overwritten, so an edit made here stays
 */
import type { BackupManifest } from './backup'

export interface LocalSnapshot {
  books: { id: string; lastOpenedAt: number | null; finishedAt?: number | null; addedAt: number }[]
  annotationIds: readonly string[]
  chats: { bookId: string; updatedAt: number }[]
  stats: { bookId: string; lastReadAt: number | null }[]
  spendIds: readonly string[]
}

export interface RestorePlan {
  exportedAt: number
  books: { add: string[]; replace: string[]; keep: string[] }
  annotations: { add: string[] }
  chats: { add: string[]; replace: string[]; keep: string[] }
  stats: { take: string[] }
  spend: { add: string[] }
}

/** When a book was last touched, by what is recorded about it. */
function touched(book: {
  lastOpenedAt?: number | null
  finishedAt?: number | null
  addedAt?: number
}): number {
  return Math.max(book.lastOpenedAt ?? 0, book.finishedAt ?? 0, book.addedAt ?? 0)
}

export function planRestore(manifest: BackupManifest, local: LocalSnapshot): RestorePlan {
  const localBooks = new Map(local.books.map((book) => [book.id, book]))
  const books: RestorePlan['books'] = { add: [], replace: [], keep: [] }
  for (const book of manifest.books) {
    const here = localBooks.get(book.id)
    if (!here) books.add.push(book.id)
    else if (touched(book) > touched(here)) books.replace.push(book.id)
    else books.keep.push(book.id)
  }

  const localChats = new Map(local.chats.map((chat) => [chat.bookId, chat.updatedAt]))
  const chats: RestorePlan['chats'] = { add: [], replace: [], keep: [] }
  for (const chat of manifest.chats) {
    const here = localChats.get(chat.bookId)
    if (here === undefined) chats.add.push(chat.bookId)
    else if (chat.updatedAt > here) chats.replace.push(chat.bookId)
    else chats.keep.push(chat.bookId)
  }

  const localStats = new Map(local.stats.map((entry) => [entry.bookId, entry.lastReadAt ?? 0]))
  const stats = manifest.stats
    .filter((entry) => {
      const here = localStats.get(entry.bookId)
      return here === undefined || (entry.lastReadAt ?? 0) > here
    })
    .map((entry) => entry.bookId)

  const annotationIds = new Set(local.annotationIds)
  const spendIds = new Set(local.spendIds)
  return {
    exportedAt: manifest.exportedAt,
    books,
    annotations: {
      add: manifest.annotations.filter((a) => !annotationIds.has(a.id)).map((a) => a.id),
    },
    chats,
    stats: { take: stats },
    spend: { add: manifest.spend.filter((s) => !spendIds.has(s.id)).map((s) => s.id) },
  }
}

/** Nothing in the backup that this device does not already have, or have newer. */
export function restoreChangesNothing(plan: RestorePlan): boolean {
  return (
    plan.books.add.length + plan.books.replace.length === 0 &&
    plan.annotations.add.length === 0 &&
    plan.chats.add.length + plan.chats.replace.length === 0 &&
    plan.stats.take.length === 0 &&
    plan.spend.add.length === 0
  )
}
