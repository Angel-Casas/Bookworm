/**
 * The reading session: where the reader is, saved; how long they read and
 * how many pages they turned, counted. Both have to survive the page going
 * away — closed, swiped off, backgrounded — which is most of what is here.
 * Moved out of ReaderView (ARC, §D); the behaviour is unchanged.
 */
import { onBeforeUnmount, type Ref } from 'vue'
import { readingProgress, type PageCount } from '@/lib/pagination'
import { countedSeconds } from '@/lib/readingStats'
import type { BookMeta } from '@/lib/types'
import { debounce, type Debounced } from '@/services/debounce'
import { clearPendingPlace, keepPendingPlace } from '@/services/pendingPlace'
import { useLibraryStore } from '@/stores/library'
import { useStatsStore } from '@/stores/stats'

export interface ReadingSessionOptions {
  bookId: () => string
  /** The reader's copy of the book; replaced with the saved record after each save. */
  book: Ref<BookMeta | null>
  position: () => string | null
  pageCount: () => PageCount | null
}

export function useReadingSession(options: ReadingSessionOptions): {
  saveProgress: Debounced<[]>
  /** A page turned (not a re-flow, not the first render). */
  countTurn: () => void
} {
  const library = useLibraryStore()
  const statsStore = useStatsStore()

  /**
   * Where the reader is, written to the shelf's copy of the book.
   *
   * Position and progress are saved TOGETHER, from whichever of the two changed,
   * because they arrive at different moments: the position on every relocation,
   * the progress only once the book's pages have been counted (which can be
   * seconds later, or never for a book still paginating). Progress is only ever
   * replaced by a known one — an unknown count must not erase the percentage the
   * shelf is already showing.
   */
  const saveProgress = debounce(() => {
    if (!options.book.value) return
    const position = options.position() ?? options.book.value.position ?? null
    const progress = readingProgress(options.pageCount()) ?? options.book.value.progress ?? null
    if (position === options.book.value.position && progress === options.book.value.progress) return
    // Through the store, not straight to the database: the shelf holds the same
    // record and the two must not save over each other (see patchBook).
    void library
      .saveReadingState(options.bookId(), position, progress, options.book.value)
      .then((updated) => {
        // Saved for real: the copy kept for a closing page is no longer needed.
        clearPendingPlace(options.bookId())
        if (updated) options.book.value = updated
      })
  }, 500)

  // Reading-session tracking. Deltas are flushed periodically, on unmount and on
  // pagehide: a write started during page unload can be dropped by the browser,
  // so the periodic flush keeps losses to at most one interval.
  const STATS_FLUSH_INTERVAL_MS = 30_000
  let lastFlushAt = Date.now()
  let sessionTurns = 0
  // Only time a reader is plausibly reading counts (lib/readingStats
  // countedSeconds): not a hidden page, not a book left open and walked away
  // from. Before FEAT-09 both counted, and a background tab read all night.
  let lastActivityAt = Date.now()
  let hidden = document.visibilityState === 'hidden'
  const noteActivity = (): void => {
    lastActivityAt = Date.now()
  }

  function flushSession(): void {
    const now = Date.now()
    const seconds = countedSeconds(lastFlushAt, now, lastActivityAt, hidden)
    const turns = sessionTurns
    lastFlushAt = now
    sessionTurns = 0
    if (seconds > 0 || turns > 0) void statsStore.addSession(options.bookId(), seconds, turns)
  }

  const statsInterval = setInterval(flushSession, STATS_FLUSH_INTERVAL_MS)
  const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
  for (const type of ACTIVITY) window.addEventListener(type, noteActivity, { passive: true })

  /**
   * The page is going away, or out of sight. The last page turn may still be
   * waiting out its debounce — swipe the app away within half a second of
   * turning and that page was lost — so it is written now, with the stats.
   * `visibilitychange` is the one iOS reliably delivers when an installed app
   * is backgrounded; `pagehide` covers the tab being closed.
   */
  function onPageHide(): void {
    // Synchronously first: the save below is asynchronous, and the browser may
    // drop it if the page is closing (lib/pendingPlace).
    const position = options.position() ?? options.book.value?.position ?? null
    if (position !== null && position !== options.book.value?.position) {
      keepPendingPlace({
        bookId: options.bookId(),
        position,
        progress: readingProgress(options.pageCount()) ?? options.book.value?.progress ?? null,
        at: Date.now(),
      })
    }
    saveProgress.flush()
    flushSession()
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      onPageHide()
      hidden = true
    } else {
      // Back in front: the count starts again from now, and so does the reader.
      hidden = false
      lastFlushAt = Date.now()
      noteActivity()
    }
  }

  window.addEventListener('pagehide', onPageHide)
  document.addEventListener('visibilitychange', onVisibilityChange)
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', onPageHide)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    for (const type of ACTIVITY) window.removeEventListener(type, noteActivity)
    clearInterval(statsInterval)
    saveProgress.flush()
    flushSession()
  })

  return {
    saveProgress,
    countTurn: () => {
      sessionTurns += 1
      noteActivity()
    },
  }
}
