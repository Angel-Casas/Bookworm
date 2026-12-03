/**
 * Two questions asked about a file being added to the shelf. Pure.
 *
 * Is it already here? (BUG-13) Adding the same EPUB twice made two books,
 * each with its own marks and conversation, and no way to tell them apart.
 * A book is recognised by its size and a SHA-256 of its first megabyte —
 * enough to tell real books apart, and cheap even for a 300 MB PDF.
 *
 * If it could not be added, why? (BUG-14) Every failure used to say "could
 * not be read" — including a full disk, which sends the reader looking for
 * a problem with a perfectly good file.
 */

/** How much of a file is hashed. */
export const FINGERPRINT_BYTES = 1024 * 1024

/** `v1:<size>:<sha-256 of the first megabyte, hex>` — the version leaves room to change how. */
export function fingerprintOf(size: number, digest: ArrayBuffer | Uint8Array): string {
  const bytes = digest instanceof Uint8Array ? digest : new Uint8Array(digest)
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return `v1:${size}:${hex}`
}

/** Only books of exactly this size can be the same file; the rest need no hashing. */
export function sameSizeBooks<T extends { fileSize: number }>(
  books: readonly T[],
  size: number,
): T[] {
  return books.filter((book) => book.fileSize === size)
}

export type ImportFailure = 'unsupported' | 'storageFull' | 'unreadable'

const QUOTA_NAMES = new Set(['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'])

function looksLikeQuota(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 3) return false
  const { name, code, message, cause, inner } = error as {
    name?: unknown
    code?: unknown
    message?: unknown
    cause?: unknown
    inner?: unknown
  }
  if (typeof name === 'string' && QUOTA_NAMES.has(name)) return true
  // Legacy DOMException code for QUOTA_EXCEEDED_ERR, still set by some engines.
  if (code === 22 && name !== 'UnsupportedFileError') return true
  // A transaction aborted for lack of room reports AbortError, with the reason in words.
  if (typeof message === 'string' && /quota|disk is full|storage is full|no space/i.test(message)) {
    return true
  }
  return looksLikeQuota(cause, depth + 1) || looksLikeQuota(inner, depth + 1)
}

export function classifyImportError(error: unknown): ImportFailure {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'UnsupportedFileError'
  ) {
    return 'unsupported'
  }
  return looksLikeQuota(error) ? 'storageFull' : 'unreadable'
}

/**
 * Whether the first bytes could begin an EPUB — which is a ZIP. epub.js,
 * handed something else, never settles: the import waited forever on a
 * damaged file. Saying no early turns that into "could not be read".
 */
export function looksLikeZip(head: Uint8Array): boolean {
  return (
    head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04
  )
}

/** How long opening a book may take before it counts as unreadable. */
export const PARSE_TIMEOUT_MS = 45_000
