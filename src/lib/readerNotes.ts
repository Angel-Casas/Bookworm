/**
 * The reader's own annotations, offered to the assistant (ADR-056).
 *
 * A question about a book is often a question about what the reader made of
 * it: "does my note on chapter 2 still hold?", "what was I getting at here?".
 * So, when the reader says so, their annotations travel with the question in
 * a block of their own — not inside the book's <reference> blocks, because
 * they are not the book, and not as instructions, because they are notes.
 *
 * Spoiler-safe by the same rule as the book text: only notes at or before
 * where the reader is, unless the whole book is in scope.
 *
 * Pure.
 */
import { comparePositions, sortAnnotationsByPosition } from '@/lib/annotationSort'
import { cleanComment, isAnnotated } from '@/lib/annotate'
import type { Annotation, BookFormat } from '@/lib/types'

/** Enough to carry a reader's notes on a long book without crowding it out. */
export const NOTES_CHAR_BUDGET = 8000
/** A quoted passage is context, not the point: it is shortened past this. */
const QUOTE_CHARS = 220

export interface NotesWords {
  /** "Page {n}" for a PDF; an EPUB note goes by its own label. */
  page: string
  /** Said for a note that is only a drawing, which the model cannot see. */
  drawing: string
}

export const ENGLISH_NOTES: NotesWords = {
  page: 'Page {n}',
  drawing: '(a drawing, not shown here)',
}

/**
 * The notes a question may carry: everything the reader wrote or drew, at or
 * before `upTo` (null: the whole book), in reading order.
 */
export function notesInScope(
  annotations: readonly Annotation[],
  format: BookFormat,
  upTo: string | null,
): Annotation[] {
  return sortAnnotationsByPosition(annotations.filter(isAnnotated), format).filter(
    (item) => upTo === null || comparePositions(item.position, upTo, format) <= 0,
  )
}

const fence = (text: string): string => text.replace(/</g, '‹')

function placeOf(item: Annotation, format: BookFormat, words: NotesWords): string {
  if (format === 'pdf') {
    const page = Number.parseInt(item.position, 10)
    if (Number.isFinite(page)) return words.page.replace('{n}', String(page))
  }
  return item.type === 'highlight' ? '' : item.label
}

function entry(item: Annotation, format: BookFormat, words: NotesWords): string {
  const lines: string[] = []
  const place = placeOf(item, format, words)
  const quote = item.type === 'highlight' && item.text ? item.text.replace(/\s+/g, ' ').trim() : ''
  const head = [
    place ? `[${place}]` : '',
    quote
      ? `on “${quote.length > QUOTE_CHARS ? `${quote.slice(0, QUOTE_CHARS).trimEnd()}…` : quote}”`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  lines.push(`- ${head || '(a note)'}`)
  const comment = cleanComment(item.comment)
  if (comment) lines.push(...comment.split('\n').map((line) => `  ${line}`))
  else if (item.sketch) lines.push(`  ${words.drawing}`)
  return fence(lines.join('\n'))
}

export interface NotesBlock {
  /** The <reader-notes> block, or '' when there is nothing to send. */
  text: string
  /** How many notes are in it. */
  count: number
  /** How many were left out for room — the earliest go first, since the
   *  notes nearest where the reader is are the ones a question is about. */
  dropped: number
}

/** The block itself, within `budget` characters. */
export function formatReaderNotes(
  notes: readonly Annotation[],
  format: BookFormat,
  words: NotesWords = ENGLISH_NOTES,
  budget = NOTES_CHAR_BUDGET,
): NotesBlock {
  const entries = notes.map((item) => entry(item, format, words))
  const kept: string[] = []
  let used = 0
  for (let index = entries.length - 1; index >= 0; index--) {
    const next = entries[index] ?? ''
    if (kept.length > 0 && used + next.length + 1 > budget) break
    kept.unshift(next)
    used += next.length + 1
  }
  if (kept.length === 0) return { text: '', count: 0, dropped: 0 }
  return {
    text: `<reader-notes>\n${kept.join('\n')}\n</reader-notes>`,
    count: kept.length,
    dropped: entries.length - kept.length,
  }
}
