/** Orchestrates the book collection: IndexedDB persistence + UI state. */
import { computed, ref, toRaw } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import * as db from '@/services/db'
import { COVER_EXTRACT_VERSION, extractCover, importBookFile } from '@/services/bookImport'
import {
  DEFAULT_LIBRARY_SORT,
  bookToContinue,
  booksInProgress,
  isLibrarySort,
  shelfOrder,
  sortBooks,
  type LibrarySort,
} from '@/lib/librarySort'
import { translateIn } from '@/i18n'
import { importSampleBook, SAMPLE_KEYS } from '@/services/sampleBook'
import { isRtl } from '@/lib/language'
import { evictBookSections } from '@/services/bookText'
import { useLanguageStore } from '@/stores/language'
import { useSafekeepingStore } from '@/stores/safekeeping'
import type { BookMeta } from '@/lib/types'
import { classifyImportError, sameSizeBooks } from '@/lib/importCheck'
import { formatBytes } from '@/lib/format'
import { fingerprintFile } from '@/services/fingerprint'
import { storageEstimate } from '@/services/storage'
import { placeToRescue } from '@/lib/pendingPlace'
import { putBack, takeOut, type TakenOut } from '@/lib/removal'
import { clearPendingPlace, peekPendingPlace } from '@/services/pendingPlace'

/** How long a removed book can be taken back before it is really deleted. */
export const UNDO_WINDOW_MS = 8000

/** Books taken off the shelf but not yet deleted from this device. */
export interface PendingRemoval {
  /** Each book, and where it stood in `books`, so Undo puts it back in place. */
  taken: TakenOut<BookMeta>[]
  /** They take highlights, bookmarks, notes or a conversation with them. */
  carriesWork: boolean
}

export type LibraryView = 'big' | 'compact'

/** Shelf presentation prefs — like the theme, these are UI state, not user data,
 *  so localStorage (not IndexedDB) is their home. */
const VIEW_KEY = 'bookworm.libraryView.v1'
const SORT_KEY = 'bookworm.librarySort.v1'

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage unavailable (private mode etc.) — the pref just won't persist.
  }
}

export const useLibraryStore = defineStore('library', () => {
  const books = ref<BookMeta[]>([])
  const loaded = ref(false)
  const importing = ref(false)
  const errors = ref<string[]>([])
  /** Files that were already on the shelf: not added again, offered to open instead. */
  const duplicates = ref<{ fileName: string; bookId: string; title: string }[]>([])

  const storedView = readPref(VIEW_KEY)
  const view = ref<LibraryView>(storedView === 'compact' ? 'compact' : 'big')
  const storedSort = readPref(SORT_KEY)
  const sort = ref<LibrarySort>(isLibrarySort(storedSort) ? storedSort : DEFAULT_LIBRARY_SORT)

  const sortedBooks = computed(() => sortBooks(books.value, sort.value))

  /**
   * Everything on the go, latest first — the strip at the top of the shelf.
   *
   * A reader with three books open had two of them out of sight: the shelf
   * below is sorted by whatever they chose, and "continue reading" only ever
   * held one. The strip is that one and the rest of them in a row you push
   * sideways, which costs the page no more height than the single band did.
   */
  const reading = computed(() => booksInProgress(books.value))
  /** The shelf at the top of the library: the books on the go, then the rest. */
  const shelf = computed(() => shelfOrder(books.value))
  /** The book the shelf offers first; null on a shelf never read. */
  const continuing = computed(() => bookToContinue(books.value))

  function toggleView(): void {
    view.value = view.value === 'big' ? 'compact' : 'big'
    writePref(VIEW_KEY, view.value)
  }

  /**
   * Set the view WITHOUT remembering it.
   *
   * The tour needs the compact shelf for the step that explains what is
   * written under a cover, and hands the reader's own setting back when it
   * ends. Borrowing a preference must not become choosing one, so this is the
   * one path to `view` that does not write to storage.
   */
  function previewView(value: LibraryView): void {
    view.value = value
  }

  function setSort(value: LibrarySort): void {
    sort.value = value
    writePref(SORT_KEY, value)
  }

  async function load(): Promise<void> {
    books.value = await db.listBooks()
    loaded.value = true
    await rescuePlace()
    void backfillCovers()
  }

  /**
   * Books imported before the cover fallback existed may have no cover even
   * though one is extractable. Try once per book, then mark it checked so
   * genuinely coverless books are not re-parsed on every load.
   */
  async function backfillCovers(): Promise<void> {
    for (const book of books.value) {
      if (book.coverBlob || book.coverChecked === COVER_EXTRACT_VERSION) continue
      try {
        const raw = await db.getBookFile(book.id)
        // Books restored from old backups may hold a bare ArrayBuffer.
        const file =
          raw instanceof Blob ? raw : raw ? new Blob([raw as unknown as ArrayBuffer]) : null
        if (!file) {
          console.warn('[bookworm] cover backfill: no stored file for', book.title)
        }
        const cover = file ? await extractCover(file, book.format) : null
        if (!cover && book.format === 'pdf') {
          console.warn('[bookworm] cover backfill: pdf render yielded no cover for', book.title)
        }
        const updated = storable({
          ...book,
          coverBlob: cover,
          coverChecked: COVER_EXTRACT_VERSION,
        })
        await db.updateBookMeta(updated)
        books.value = books.value.map((candidate) =>
          candidate.id === book.id ? updated : candidate,
        )
      } catch (error) {
        // Loud, not silent (see LESSONS): the book stays unmarked so the next
        // load retries it.
        console.warn('[bookworm] cover backfill failed for', book.title, error)
      }
    }
  }

  /**
   * Put "The Worm in the Library" on the shelf, written in the reader's
   * language — the tour's book, and the empty shelf's "Try the sample book".
   * Returns it, or null if it could not be made.
   */
  async function addSampleBook(): Promise<BookMeta | null> {
    importing.value = true
    try {
      const language = useLanguageStore()
      const words: Record<string, string> = {}
      for (const key of SAMPLE_KEYS) words[key] = translateIn(language.code, key as never)
      const { meta, blob } = await importSampleBook({
        words,
        language: language.code,
        dir: isRtl(language.code) ? 'rtl' : 'ltr',
      })
      await db.saveBook(meta, blob)
      books.value.push(meta)
      return meta
    } catch {
      return null
    } finally {
      importing.value = false
    }
  }

  /** A book's fingerprint — read from its record, or worked out once and kept. */
  async function fingerprintOfBook(book: BookMeta): Promise<string | null> {
    if (book.fingerprint) return book.fingerprint
    const file = await db.getBookFile(book.id).catch(() => undefined)
    if (!file) return null
    const fingerprint = await fingerprintFile(file)
    if (fingerprint) await patchBook(book.id, { fingerprint }).catch(() => null)
    return fingerprint
  }

  /** The book on the shelf that is this very file, if there is one (BUG-13). */
  async function bookWithFingerprint(size: number, fingerprint: string): Promise<BookMeta | null> {
    for (const book of sameSizeBooks(books.value, size)) {
      if ((await fingerprintOfBook(book)) === fingerprint) return book
    }
    return null
  }

  /** Why a file could not be added, in the reader's language (BUG-14). */
  async function failureLine(error: unknown, fileName: string): Promise<string> {
    const code = useLanguageStore().code
    const kind = classifyImportError(error)
    if (kind === 'unsupported') return translateIn(code, 'library.unsupported', { file: fileName })
    if (kind === 'unreadable') return translateIn(code, 'library.cannotRead', { file: fileName })
    const room = await storageEstimate()
    return room
      ? translateIn(code, 'library.storageFull', {
          file: fileName,
          used: formatBytes(room.usage, code),
          quota: formatBytes(room.quota, code),
        })
      : translateIn(code, 'library.storageFullPlain', { file: fileName })
  }

  async function importFiles(files: Iterable<File>): Promise<void> {
    importing.value = true
    errors.value = []
    duplicates.value = []
    let added = 0
    try {
      for (const file of files) {
        try {
          const fingerprint = await fingerprintFile(file)
          const already = fingerprint ? await bookWithFingerprint(file.size, fingerprint) : null
          if (already) {
            duplicates.value.push({ fileName: file.name, bookId: already.id, title: already.title })
            continue
          }
          const { meta, blob } = await importBookFile(file, {
            partWord: translateIn(useLanguageStore().code, 'import.part'),
          })
          if (fingerprint) meta.fingerprint = fingerprint
          await db.saveBook(meta, blob)
          books.value.push(meta)
          added += 1
        } catch (error) {
          // The reader is told which file and what kind of problem, in their
          // own language — not handed the Error's own English message.
          errors.value.push(await failureLine(error, file.name))
        }
      }
    } finally {
      importing.value = false
      // There is something to keep now: ask the browser not to clear it.
      if (added > 0) void useSafekeepingStore().protect()
    }
  }

  function dismissDuplicates(): void {
    duplicates.value = []
  }

  /**
   * Remove a book — but only for real once the reader has had a moment to
   * take it back.
   *
   * Deleting goes with everything the book carries: its file, highlights,
   * bookmarks, notes and conversation. One tap on a phone used to do all of
   * that at once. Now the book leaves the shelf at once and is deleted from
   * the device when the undo window closes, when another book is removed, or
   * when the page goes away. If that last delete never lands (a write during
   * unload can be dropped), the book is simply still there next time —
   * the safe way round.
   */
  const pendingRemoval = ref<PendingRemoval | null>(null)
  let removalTimer: ReturnType<typeof setTimeout> | null = null

  function stopRemovalTimer(): void {
    if (removalTimer !== null) clearTimeout(removalTimer)
    removalTimer = null
  }

  async function removeBook(id: string): Promise<void> {
    await removeBooks([id])
  }

  /**
   * Several books at once, behind one Undo: choosing five and removing them
   * is one act, and one press should take it back.
   */
  async function removeBooks(ids: Iterable<string>): Promise<void> {
    await commitRemoval()
    const { kept, taken } = takeOut(books.value, ids)
    if (taken.length === 0) return
    books.value = kept
    const work = await Promise.all(
      taken.map(async ({ item }) => {
        const [marks, conversation] = await Promise.all([
          db.listAnnotationsForBook(item.id).catch(() => []),
          db.getChatConversation(item.id).catch(() => undefined),
        ])
        return marks.length > 0 || (conversation?.messages.length ?? 0) > 0
      }),
    )
    pendingRemoval.value = { taken, carriesWork: work.some(Boolean) }
    removalTimer = setTimeout(() => void commitRemoval(), UNDO_WINDOW_MS)
  }

  /** Put the books back where they stood, as if they had never gone. */
  function undoRemove(): void {
    const pending = pendingRemoval.value
    if (!pending) return
    stopRemovalTimer()
    pendingRemoval.value = null
    books.value = putBack(books.value, pending.taken)
  }

  /** Delete a pending removal from the device now. Safe to call at any time. */
  async function commitRemoval(): Promise<void> {
    const pending = pendingRemoval.value
    if (!pending) return
    stopRemovalTimer()
    pendingRemoval.value = null
    for (const { item } of pending.taken) {
      try {
        await db.deleteBook(item.id)
        evictBookSections(item.id)
      } catch (error) {
        // Not deleted means still on the device: it reappears on the next load.
        console.warn('[bookworm] could not delete a removed book', error)
      }
    }
  }

  // Leaving the page settles a pending removal rather than forgetting it.
  window.addEventListener('pagehide', () => void commitRemoval())

  /**
   * Merge a change into one book's metadata, in the store AND on disk.
   *
   * Everything that writes to a book goes through here, because two writers
   * holding their own copy of the same record will eventually save one on top
   * of the other — the reader saving a position over the "last opened" stamp
   * the shelf had just written, for instance. Falls back to the stored record
   * when the shelf has not been loaded (a link straight into the reader).
   */
  /**
   * A book record IndexedDB can clone. The shelf's copy of a book is reactive,
   * and spreading a reactive object copies its arrays (`topics`,
   * `visitedSections`) as Vue proxies, which IndexedDB refuses with a
   * DataCloneError — every later save of that book, its reading position
   * included, then failed (LESSONS 2026-09-01, again on 2026-11-22). Arrays
   * are copied out plainly here, on the one path every book write takes.
   */
  function storable(meta: BookMeta): BookMeta {
    const plain: BookMeta = { ...toRaw(meta) }
    if (plain.topics) plain.topics = [...toRaw(plain.topics)]
    if (plain.visitedSections) plain.visitedSections = [...toRaw(plain.visitedSections)]
    if (plain.citation) plain.citation = { ...toRaw(plain.citation) }
    return plain
  }

  /**
   * `base` is the caller's copy of the record, used when the shelf has not
   * loaded it (a book opened straight from a link). It spares a read before
   * the write — which matters as the page goes away: a write that has to
   * wait for a read first is the one the browser drops.
   */
  async function patchBook(
    id: string,
    patch: Partial<BookMeta>,
    base?: BookMeta | null,
  ): Promise<BookMeta | null> {
    const known = books.value.find((candidate) => candidate.id === id) ?? base ?? undefined
    const current = known ?? (await db.getBookMeta(id)) ?? null
    if (!current) return null
    const updated = storable({ ...toRaw(current), ...patch })
    await db.updateBookMeta(updated)
    books.value = books.value.map((candidate) => (candidate.id === id ? updated : candidate))
    return updated
  }

  async function markOpened(id: string): Promise<BookMeta | null> {
    return patchBook(id, { lastOpenedAt: Date.now() })
  }

  /** Where the reader left off, and how far in that is (0–1, null if unknown). */
  /**
   * A place kept as the page hid, whose real save never landed: applied now
   * (see lib/pendingPlace). Returns the book's updated record, if it changed.
   */
  async function rescuePlace(base?: BookMeta | null): Promise<BookMeta | null> {
    const pending = peekPendingPlace()
    if (!pending) return null
    const book =
      books.value.find((candidate) => candidate.id === pending.bookId) ??
      (base?.id === pending.bookId ? base : null) ??
      (await db.getBookMeta(pending.bookId)) ??
      null
    const rescue = book ? placeToRescue(pending, book) : null
    const updated = rescue ? await patchBook(pending.bookId, rescue, book).catch(() => null) : null
    if (!rescue || updated) clearPendingPlace(pending.bookId)
    return updated
  }

  async function saveReadingState(
    id: string,
    position: string | null,
    progress: number | null,
    base?: BookMeta | null,
  ): Promise<BookMeta | null> {
    return patchBook(id, { position, progress }, base)
  }

  /** Flip a book between finished and unfinished. */
  async function toggleFinished(id: string): Promise<void> {
    const book = books.value.find((candidate) => candidate.id === id)
    if (!book) return
    await patchBook(id, { finishedAt: book.finishedAt != null ? null : Date.now() })
  }

  /** Mark several books finished, or not finished, together. */
  async function setFinished(ids: Iterable<string>, finished: boolean): Promise<void> {
    const stamp = Date.now()
    for (const id of ids) {
      const book = books.value.find((candidate) => candidate.id === id)
      if (!book || (book.finishedAt != null) === finished) continue
      await patchBook(id, { finishedAt: finished ? stamp : null })
    }
  }

  function dismissErrors(): void {
    errors.value = []
  }

  return {
    books,
    sortedBooks,
    reading,
    shelf,
    continuing,
    loaded,
    importing,
    addSampleBook,
    errors,
    duplicates,
    dismissDuplicates,
    view,
    sort,
    toggleView,
    previewView,
    setSort,
    load,
    importFiles,
    removeBook,
    removeBooks,
    setFinished,
    pendingRemoval,
    undoRemove,
    commitRemoval,
    patchBook,
    markOpened,
    saveReadingState,
    rescuePlace,
    toggleFinished,
    dismissErrors,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useLibraryStore, import.meta.hot))
