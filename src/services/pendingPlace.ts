/** The reading place kept in localStorage as the page hides (see lib/pendingPlace). */
import { readPendingPlace, type PendingPlace } from '@/lib/pendingPlace'

const KEY = 'bookworm.pendingPlace.v1'

export function keepPendingPlace(place: PendingPlace): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(place))
  } catch {
    // Storage unavailable: the ordinary save is all there is.
  }
}

export function peekPendingPlace(): PendingPlace | null {
  try {
    return readPendingPlace(localStorage.getItem(KEY))
  } catch {
    return null
  }
}

/** Clears the kept place — only if it is still the one for this book (another tab may have kept its own). */
export function clearPendingPlace(bookId: string): void {
  try {
    if (peekPendingPlace()?.bookId === bookId) localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
