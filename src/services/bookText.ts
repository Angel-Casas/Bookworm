/**
 * Extracts plain text from books for LLM context, independent of the render
 * layer. Results are cached per book id (extraction is expensive) — for the
 * two books used most recently (PERF-01): the whole text of every book the
 * assistant had been asked about used to stay in memory until the tab closed.
 */
import { closeWhenOpened } from '@/services/epubInternals'
import { loadPdfjs } from '@/services/pdfjs'
import { labelEpubSections, type SectionNaming } from '@/lib/sectionLabel'
import { flattenToc, type TocEntry } from '@/lib/toc'
import { normalizeWhitespace } from '@/lib/text'
import type { BookFormat } from '@/lib/types'
import { lruTouch } from '@/lib/lru'

export interface SectionText {
  /** 0-based section index: spine position for EPUB, page number - 1 for PDF. */
  index: number
  /** What the section is called — see lib/sectionLabel. Unique within the book. */
  label: string
  text: string
  /** Jump target for this section: EPUB spine href or PDF page number string. */
  position: string
}

/**
 * What extraction finds, before anything is named. Names depend on the
 * reader's language, which can change in a session; the text cannot, and is
 * the expensive part, so this is what is cached.
 */
interface RawSection {
  index: number
  text: string
  position: string
  headings: string[]
}

interface Extraction {
  format: BookFormat
  sections: RawSection[]
  toc: TocEntry[]
}

const cache = new Map<string, Promise<Extraction>>()
/** Two: the book open now, and the one before — going back to it stays instant. */
const CACHED_BOOKS = 2
let recent: string[] = []

function extract(bookId: string, format: BookFormat, blob: Blob): Promise<Extraction> {
  const touched = lruTouch(recent, bookId, CACHED_BOOKS)
  recent = touched.order
  for (const id of touched.evicted) cache.delete(id)
  let promise = cache.get(bookId)
  if (!promise) {
    promise = (format === 'epub' ? extractEpubSections(blob) : extractPdfSections(blob)).catch(
      (error: unknown) => {
        cache.delete(bookId)
        throw error
      },
    )
    cache.set(bookId, promise)
  }
  return promise
}

export async function getBookSections(
  bookId: string,
  format: BookFormat,
  blob: Blob,
  naming: SectionNaming,
): Promise<SectionText[]> {
  const found = await extract(bookId, format, blob)
  const labels =
    found.format === 'epub'
      ? labelEpubSections(
          found.sections.map((section) => ({
            index: section.index,
            href: section.position,
            headings: section.headings,
          })),
          found.toc,
          naming,
        )
      : found.sections.map((section) => naming.page(section.index + 1))
  return found.sections.map((section, i) => ({
    index: section.index,
    label: labels[i] ?? naming.section(section.index + 1),
    text: section.text,
    position: section.position,
  }))
}

export function evictBookSections(bookId: string): void {
  cache.delete(bookId)
  recent = recent.filter((id) => id !== bookId)
}

interface SpineItemLike {
  href: string
  index: number
  load: (loader: unknown) => Promise<unknown>
  unload: () => void
}

async function extractEpubSections(blob: Blob): Promise<Extraction> {
  const { default: ePub } = await import('epubjs')
  const book = ePub(await blob.arrayBuffer())
  try {
    await book.ready
    const navigation = (await book.loaded.navigation.catch(() => null)) as {
      toc?: unknown[]
    } | null
    const toc = flattenToc(navigation?.toc ?? [])
    const sections: RawSection[] = []
    const items: SpineItemLike[] = []
    book.spine.each((item: SpineItemLike) => {
      items.push(item)
    })
    for (const item of items) {
      const contents = (await item.load(book.load.bind(book))) as Document | Element
      // The BODY's text: what the reader sees, and what the reader measures
      // its place in (EpubReader → lib/scopeCut) — so the two line up. The
      // head only ever added the <title>, which is the book's name in Calibre
      // books, before every chapter.
      const body = contents.querySelector('body') ?? contents
      const text = normalizeWhitespace(body.textContent ?? '')
      // Body headings only. Not <title>: Calibre writes the BOOK's title into
      // every chapter's, and it came first in document order.
      const headings = [...contents.querySelectorAll('h1, h2, h3')].map(
        (heading) => heading.textContent ?? '',
      )
      item.unload()
      if (text.length > 0) {
        sections.push({ index: item.index, text, position: item.href, headings })
      }
    }
    return { format: 'epub', sections, toc }
  } finally {
    void closeWhenOpened(book)
  }
}

async function extractPdfSections(blob: Blob): Promise<Extraction> {
  const pdfjs = await loadPdfjs()
  const loadingTask = pdfjs.getDocument({ data: await blob.arrayBuffer() })
  try {
    const pdf = await loadingTask.promise
    const sections: RawSection[] = []
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const text = normalizeWhitespace(
        content.items.map((item) => ('str' in item ? item.str : '')).join(' '),
      )
      if (text.length > 0) {
        sections.push({ index: pageNumber - 1, text, position: String(pageNumber), headings: [] })
      }
    }
    return { format: 'pdf', sections, toc: [] }
  } finally {
    await loadingTask.destroy()
  }
}
