/** Core domain types. This module must stay dependency-free. */

export type BookFormat = 'pdf' | 'epub'

export interface BookMeta {
  id: string
  title: string
  author: string | null
  format: BookFormat
  fileName: string
  fileSize: number
  addedAt: number
  lastOpenedAt: number | null
  /** Small cover image extracted at import time, if any. */
  coverBlob: Blob | null
  /**
   * Extractor version that last attempted this book's cover (older values —
   * including the boolean from v1 — are retried by the backfill).
   */
  coverChecked?: boolean | number
  /** Last reading position: an EPUB CFI string, or a PDF page number as string. */
  position?: string | null
  /** How far through, 0 to 1. Absent until the book has been opened and its
   *  pages counted; written by the reader alongside the position. */
  progress?: number | null
  /** When the reader marked this book finished (null/absent = not finished). */
  finishedAt?: number | null
  /** Per-book model override; null/absent = use the global setting. */
  modelId?: string | null
  /** The shelves this book stands on (see lib/topics). Absent = none. */
  topics?: string[]
  /**
   * EPUB spine indices the reader has opened. "So far" leaves out an
   * introduction or a translator's note the reader skipped (lib/scopeCut).
   */
  visitedSections?: number[]
  /**
   * `lib/importCheck.fingerprintOf` the file: how the same book, added again,
   * is recognised. Written at import, or the first time it is needed for a
   * book added before fingerprints existed.
   */
  fingerprint?: string
  /**
   * Publisher, year and edition as the reader filled them in for citing
   * (lib/cite), where the file said nothing or said it wrong. Each one, when
   * present, wins over the file's own.
   */
  citation?: BookCitationDetails
}

export interface BookCitationDetails {
  publisher?: string | null
  year?: string | null
  edition?: string | null
}

export interface ImportedBook {
  meta: BookMeta
  blob: Blob
}

/**
 * A mark left in a book. Notes are answers the reader chose to keep: a good
 * answer is worth as much as a highlight, and a chat that scrolls away is the
 * wrong place to store one.
 *
 * An `'annotation'` is what the reader WROTE about a place in the book, with
 * no passage chosen: a page's margin, in effect. (A thought about a passage
 * is a highlight carrying a `comment`.) The type shares its word with the
 * `Annotation` record itself because that is what readers call it — and the
 * panel's tab says "Annotations"; in code, `lib/annotate.isAnnotated` is the
 * question "did the reader write something here?".
 */
export type AnnotationType = 'bookmark' | 'highlight' | 'note' | 'annotation'

export interface Annotation {
  id: string
  bookId: string
  type: AnnotationType
  /** Reading position: an EPUB CFI or a PDF page number as string. */
  position: string
  /** Display label, e.g. "Page 12" or "Section 3". */
  label: string
  /** Highlighted passage, or a kept answer (null for bookmarks). */
  text: string | null
  /** Pastel wash hex for highlights (null/absent for bookmarks). */
  color?: string | null
  /** What the reader wrote: on a highlight, a thought about the passage; on
   *  an `'annotation'`, the annotation itself. Absent/null when nothing was
   *  written. Always read back through `lib/annotate.cleanComment` before it
   *  is stored. */
  comment?: string | null
  /** The reader drew on it: an ink card is kept in the ink store under this
   *  mark's id (lib/ink, ADR-055). */
  sketch?: boolean
  /** A kept quiz result carries the quiz itself, so it can be played again:
   *  a KeptQuiz (lib/quizPlay), always read back through `readKeptQuiz` — it
   *  may have come from a backup. */
  quiz?: unknown
  createdAt: number
}
