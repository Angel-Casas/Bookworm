/**
 * The parts of epub.js 0.3.93 Bookworm uses that its own type definitions
 * leave out. Each `as unknown as` that used to be scattered through
 * EpubReader is here once, named for what it reaches, so the reader reads as
 * plain calls and an upgrade has one place to check (ARC, §D of the review).
 */
import type { Book, Rendition } from 'epubjs'

/** One rendered section, as epub.js hands it to content hooks and `getContents()`. */
export interface SectionContents {
  document: Document
  window: Window
  /** Re-measures the section and re-lays the view out if its size changed. */
  resizeCheck?: () => void
  sectionIndex?: number
  range?: (cfi: string) => Range
  cfiFromRange?: (range: Range) => string
}

/** The book's generated locations: the synthetic page count. */
export interface EpubLocations {
  load: (json: string) => void
  generate: (chars: number) => Promise<unknown>
  save: () => string
  length: () => number
  locationFromCfi: (cfi: string) => number
}

/** The annotation layer (marks drawn over the text). */
export interface EpubAnnotations {
  highlight: (
    cfiRange: string,
    data?: object,
    cb?: (event: Event) => void,
    className?: string,
    styles?: Record<string, string>,
  ) => unknown
  remove: (cfiRange: string, type: string) => unknown
}

/** A spine section that can be loaded and searched. */
export interface SearchableSection {
  index?: number
  load: (loader: unknown) => Promise<unknown>
  find: (query: string) => Array<{ cfi: string }>
}

interface RenditionInternals {
  annotations: EpubAnnotations
  getContents: () => Partial<SectionContents>[]
  resize: (width: number, height: number) => void
  flow: (mode: string) => void
  spread: (mode: string) => void
}

const internals = (rendition: Rendition): RenditionInternals =>
  rendition as unknown as RenditionInternals

export const locationsOf = (book: Book): EpubLocations =>
  (book as unknown as { locations: EpubLocations }).locations

export const annotationLayer = (rendition: Rendition): EpubAnnotations =>
  internals(rendition).annotations

/** The sections on screen now (one, or two in a spread; more while scrolling). */
export const contentsOf = (rendition: Rendition): Partial<SectionContents>[] =>
  internals(rendition).getContents()

export const resizeRendition = (rendition: Rendition, width: number, height: number): void =>
  internals(rendition).resize(width, height)

export const setFlow = (rendition: Rendition, mode: 'scrolled-doc' | 'paginated'): void =>
  internals(rendition).flow(mode)

export const setSpread = (rendition: Rendition, mode: 'none' | 'auto'): void =>
  internals(rendition).spread(mode)

export const searchableSection = (book: Book, position: string): SearchableSection | null =>
  book.spine.get(position) as unknown as SearchableSection | null

/** Where the page on screen begins and ends, and in which section. */
export interface ShownLocation {
  start?: { cfi?: string; index?: number }
  end?: { cfi?: string; index?: number }
}
export const shownLocation = (rendition: Rendition): ShownLocation | null =>
  (rendition as unknown as { currentLocation: () => ShownLocation | null }).currentLocation() ??
  null

/** The book's own language, when its package says one. */
export const bookLanguage = (book: Book): string | null => {
  const raw = (book as unknown as { packaging?: { metadata?: { language?: unknown } } }).packaging
    ?.metadata?.language
  return typeof raw === 'string' && raw.trim().length > 0 && raw.trim() !== 'und'
    ? raw.trim()
    : null
}

/** Which way the book's pages turn: its spine's page-progression-direction. */
export const bookDirection = (book: Book): 'ltr' | 'rtl' =>
  (book as unknown as { packaging?: { metadata?: { direction?: unknown } } }).packaging?.metadata
    ?.direction === 'rtl'
    ? 'rtl'
    : 'ltr'

/**
 * Close a book opened only to be read from (its text, its metadata), once
 * epub.js has finished opening it.
 *
 * `book.ready` resolves when the package is parsed — but for a zipped EPUB
 * epub.js goes on turning the book's stylesheets and images into blob URLs
 * after that, and a `destroy()` in between leaves that work to run against a
 * book with no resources: "Cannot read properties of undefined (reading
 * 'replaceCss')" in the console each time the assistant read the book's
 * text. `book.opened` waits for that work. A book that never finishes opening
 * is closed anyway after a few seconds rather than held.
 */
export async function closeWhenOpened(book: Book, waitMs = 4000): Promise<void> {
  let timer = 0
  await Promise.race([
    Promise.resolve(book.opened).catch(() => undefined),
    new Promise<void>((resolve) => {
      timer = window.setTimeout(resolve, waitMs)
    }),
  ])
  window.clearTimeout(timer)
  book.destroy()
}
