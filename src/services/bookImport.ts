/**
 * Turns a user-selected File into an ImportedBook (metadata + blob).
 * Parsing libraries are imported lazily so the library shelf loads fast.
 */
import { closeWhenOpened } from '@/services/epubInternals'
import { generateId } from '@/lib/id'
import { hasMaths } from '@/lib/maths'
import { loadMathml } from '@/services/maths'
import { inferFormat, normalizeAuthor, normalizeTitle } from '@/lib/metadata'
import { looksLikeZip, PARSE_TIMEOUT_MS } from '@/lib/importCheck'
import { loadPdfjs } from '@/services/pdfjs'
import type { BookFormat, BookMeta, ImportedBook } from '@/lib/types'
import {
  decodeText,
  hashText,
  parseMarkdownText,
  parsePlainText,
  textKindOf,
  type TextKind,
} from '@/lib/textBook'
import { epubFiles } from '@/lib/epubBuild'
import { guessTextLanguage } from '@/lib/translate'
import { isRtl } from '@/lib/language'
import { packEpub } from '@/services/epubPack'

export class UnreadableFileError extends Error {
  constructor(fileName: string, why: string) {
    super(`Could not read ${fileName}: ${why}`)
    this.name = 'UnreadableFileError'
  }
}

/** A parse that never settles is a file that cannot be read. */
function withinTime<T>(work: Promise<T>, fileName: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new UnreadableFileError(fileName, 'opening it took too long.')),
      PARSE_TIMEOUT_MS,
    )
  })
  return Promise.race([work, expiry]).finally(() => clearTimeout(timer))
}

export class UnsupportedFileError extends Error {
  constructor(fileName: string) {
    super(`Unsupported file type: ${fileName}. PDF, EPUB, plain text and Markdown are supported.`)
    this.name = 'UnsupportedFileError'
  }
}

/** Bump when cover extraction improves, so the backfill retries old books. */
export const COVER_EXTRACT_VERSION = 2

const COVER_TARGET_WIDTH = 320
/** Manifest images smaller than this are icons/ornaments, not covers. */
const MIN_COVER_BYTES = 4096

export interface ImportOptions {
  /** "Part {n}", in the reader's language: what a text file with no chapters
   *  is cut into (FEAT-06). */
  partWord?: string
}

export async function importBookFile(
  file: File,
  options: ImportOptions = {},
): Promise<ImportedBook> {
  const textKind = textKindOf(file.name, file.type)
  if (textKind !== null) return importTextFile(file, textKind, options.partWord ?? 'Part {n}')
  const format = inferFormat(file.name, file.type)
  if (format === null) throw new UnsupportedFileError(file.name)

  if (format === 'epub' && !looksLikeZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
    throw new UnreadableFileError(file.name, 'it is not an EPUB inside.')
  }
  const parsed = await withinTime(format === 'epub' ? parseEpub(file) : parsePdf(file), file.name)

  const meta: BookMeta = {
    id: generateId(),
    title: normalizeTitle(parsed.title, file.name),
    author: normalizeAuthor(parsed.author),
    format,
    fileName: file.name,
    fileSize: file.size,
    addedAt: Date.now(),
    lastOpenedAt: null,
    coverBlob: parsed.cover,
    coverChecked: COVER_EXTRACT_VERSION,
    position: null,
  }
  return { meta, blob: file }
}

/** Text files this large are not books, or not ones a browser should page. */
const MAX_TEXT_BYTES = 20 * 1024 * 1024

/**
 * A TXT or Markdown file, made into an EPUB here (lib/textBook, lib/epubBuild)
 * and imported as one. The record keeps the original file's name and size, so
 * the shelf says what was added and the same file added again is recognised.
 */
async function importTextFile(file: File, kind: TextKind, partWord: string): Promise<ImportedBook> {
  if (file.size > MAX_TEXT_BYTES)
    throw new UnreadableFileError(file.name, 'it is too large to be a book.')
  const text = decodeText(new Uint8Array(await file.arrayBuffer()))
  if (text.includes('\u0000')) throw new UnreadableFileError(file.name, 'it is not text inside.')
  // Maths in a Markdown book is drawn as MathML, which the reader's browser
  // shows inside the book with no stylesheet or fonts of its own; KaTeX is
  // fetched only for a file that has any.
  const book =
    kind === 'md'
      ? parseMarkdownText(text, file.name, partWord, hasMaths(text) ? await loadMathml() : null)
      : parsePlainText(text, file.name, partWord)
  const language = guessTextLanguage(text.slice(0, 20_000)) ?? 'und'
  const blob = packEpub(
    epubFiles({
      ...book,
      language,
      dir: isRtl(language) ? 'rtl' : 'ltr',
      identifier: `urn:bookworm:text:${file.size}:${hashText(text)}`,
    }),
  )
  const imported = await importBookFile(
    new File([blob], `${file.name}.epub`, { type: 'application/epub+zip' }),
  )
  imported.meta.title = normalizeTitle(book.title, file.name)
  imported.meta.author = normalizeAuthor(book.author)
  imported.meta.fileName = file.name
  imported.meta.fileSize = file.size
  return imported
}

/**
 * Cover-only extraction, used to backfill books imported before the
 * fallback hunt existed. Never throws.
 */
export async function extractCover(blob: Blob, format: BookFormat): Promise<Blob | null> {
  try {
    if (format === 'epub' && !looksLikeZip(new Uint8Array(await blob.slice(0, 4).arrayBuffer()))) {
      return null
    }
    const parsed = await withinTime(
      format === 'pdf' ? parsePdf(blob) : parseEpub(blob),
      'a book on the shelf',
    )
    return parsed.cover
  } catch (error) {
    console.warn('[bookworm] cover extraction failed:', error)
    return null
  }
}

interface ParsedDetails {
  title: unknown
  author: unknown
  cover: Blob | null
}

/** The slices of epub.js we touch for cover hunting (its own types are loose). */
interface EpubManifestItem {
  href?: string
  type?: string
}
interface EpubBookInternals {
  packaging?: { manifest?: Record<string, EpubManifestItem> }
  archive?: { createUrl?: (url: string, options: { base64: boolean }) => Promise<string> }
  resolve?: (path: string) => string
}

async function parseEpub(file: Blob): Promise<ParsedDetails> {
  const { default: ePub } = await import('epubjs')
  const book = ePub(await file.arrayBuffer())
  try {
    await book.ready
    const metadata = await book.loaded.metadata
    let cover: Blob | null = null
    const coverUrl = await book.coverUrl().catch(() => null)
    if (coverUrl) {
      cover = await fetch(coverUrl)
        .then((response) => response.blob())
        .catch(() => null)
    }
    // Many real EPUBs never declare their cover in metadata; hunt the
    // manifest for a likely image before giving up.
    if (!cover) cover = await huntManifestCover(book as unknown as EpubBookInternals)
    return { title: metadata?.title, author: metadata?.creator, cover }
  } finally {
    void closeWhenOpened(book)
  }
}

async function huntManifestCover(book: EpubBookInternals): Promise<Blob | null> {
  try {
    const manifest = book.packaging?.manifest ?? {}
    const images = Object.entries(manifest).filter(([, item]) =>
      (item.type ?? '').startsWith('image/'),
    )
    if (images.length === 0) return null
    const named = images.filter(([id, item]) =>
      /cover|frontispiece|titlepage|portada/i.test(`${id} ${item.href ?? ''}`),
    )
    const candidates = (named.length > 0 ? named : images).slice(0, 6)
    let best: Blob | null = null
    for (const [, item] of candidates) {
      if (!item.href || !book.archive?.createUrl || !book.resolve) continue
      const resolved = book.resolve(item.href)
      const url = await book.archive.createUrl(resolved, { base64: false }).catch(() => null)
      if (!url) continue
      const blob = await fetch(url)
        .then((response) => response.blob())
        .catch(() => null)
      if (blob && blob.size >= MIN_COVER_BYTES && (best === null || blob.size > best.size)) {
        best = blob
      }
    }
    return best
  } catch {
    return null
  }
}

async function parsePdf(file: Blob): Promise<ParsedDetails> {
  const pdfjs = await loadPdfjs()
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() })
  const pdf = await loadingTask.promise
  try {
    const metadata = await pdf.getMetadata().catch(() => null)
    const info = (metadata?.info ?? {}) as Record<string, unknown>
    const cover = await renderFirstPageThumbnail(pdf).catch(() => null)
    return { title: info['Title'], author: info['Author'], cover }
  } finally {
    await loadingTask.destroy()
  }
}

async function renderFirstPageThumbnail(
  pdf: import('pdfjs-dist').PDFDocumentProxy,
): Promise<Blob | null> {
  const page = await pdf.getPage(1)
  const baseViewport = page.getViewport({ scale: 1 })
  const scale = COVER_TARGET_WIDTH / baseViewport.width
  const viewport = page.getViewport({ scale })

  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const context = canvas.getContext('2d')
  if (!context) return null

  await page.render({ canvas, canvasContext: context, viewport }).promise
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.8)
  })
}
