/**
 * Annotations: what the reader writes in a book.
 *
 * Two shapes, one idea. A thought about a passage is a highlight with a
 * `comment`; a thought about a place, with no passage chosen, is a mark of
 * type `'annotation'` whose `comment` is the whole of it. Either way the
 * reader wrote something, and that is what the Annotations tab collects.
 *
 * Pure.
 */
import type { Annotation } from '@/lib/types'

/** Generous for a margin, small enough that a paste of a whole chapter into
 *  the box does not become a mark nobody can scroll past. */
export const MAX_COMMENT_LENGTH = 5000

/**
 * What is worth storing of what was typed, or null for nothing.
 *
 * Line endings settle on `\n`, trailing spaces go, runs of blank lines close
 * up to one, and the whole is trimmed and capped. Anything that is only
 * whitespace is nothing — an empty annotation is not an annotation.
 */
export function cleanComment(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/u, ''))
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
  if (text.length === 0) return null
  return text.length > MAX_COMMENT_LENGTH ? text.slice(0, MAX_COMMENT_LENGTH).trimEnd() : text
}

/** Did the reader write — or draw — something on this mark? */
export function isAnnotated(item: Annotation): boolean {
  if (item.type === 'annotation') return true
  return item.type === 'highlight' && (cleanComment(item.comment) !== null || item.sketch === true)
}
