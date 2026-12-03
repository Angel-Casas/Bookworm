/**
 * Where the reader was, kept somewhere that survives the page closing. Pure.
 *
 * The reading position is written to IndexedDB, which is asynchronous — and a
 * write begun as the page goes away (`pagehide`) can be dropped: turn a page
 * and close the tab at once, and the book reopened a page or more back. So
 * the place is also written synchronously to localStorage as the page hides,
 * and cleared once the real save lands. If it is still there next time, the
 * real save never landed, and it is applied then.
 */
export interface PendingPlace {
  bookId: string
  position: string
  progress: number | null
  at: number
}

export function readPendingPlace(raw: string | null): PendingPlace | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<PendingPlace>
    if (typeof value.bookId !== 'string' || typeof value.position !== 'string') return null
    if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return null
    const progress =
      typeof value.progress === 'number' && value.progress >= 0 && value.progress <= 1
        ? value.progress
        : null
    return { bookId: value.bookId, position: value.position, progress, at: value.at }
  } catch {
    return null
  }
}

/** What to write to this book, if the kept place is for it and says something new. */
export function placeToRescue(
  pending: PendingPlace | null,
  book: { id: string; position?: string | null; progress?: number | null },
): { position: string; progress: number | null } | null {
  if (!pending || pending.bookId !== book.id) return null
  const progress = pending.progress ?? book.progress ?? null
  if (pending.position === book.position && progress === (book.progress ?? null)) return null
  return { position: pending.position, progress }
}
