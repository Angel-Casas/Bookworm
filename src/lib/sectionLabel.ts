/**
 * What to call a section of a book.
 *
 * The label is what the reader sees on the context line under a question,
 * what a bookmark says, and — most of all — what the assistant cites:
 * "[Chapter 4: The Lamp]" becomes a button that turns the book there. So a
 * label has three jobs: say where it is, in the book's own words; be in the
 * reader's language when the book has no words for it; and be unique, or
 * two citations collapse into one door.
 *
 * In order of trust: the book's own contents entry for that file; then the
 * first heading in the section's text; then "Section 7" in the reader's
 * language. Never the book's own title — Calibre writes it into the <title>
 * of every chapter, which once labelled all of them "The Harbour Mystery".
 */
import { tocPath, type TocEntry } from '@/lib/toc'

/** Longest a label may run before it stops being a label. */
const MAX_LABEL = 48

/** A heading that is only a number says nothing the fallback does not. */
const BARE_NUMBER = /^[\divxlcdm]+[.:]?$/i

export interface SectionNaming {
  /** The book's title, which is never a section's label. */
  bookTitle: string
  /** "Section 7", in the reader's language (1-based). */
  section: (n: number) => string
  /** "Page 12", in the reader's language (1-based). */
  page: (n: number) => string
}

function tidy(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

function sameText(a: string, b: string): boolean {
  return tidy(a).toLowerCase() === tidy(b).toLowerCase()
}

/** Whether a candidate can stand as a label at all. */
function usable(candidate: string, bookTitle: string): boolean {
  const text = tidy(candidate)
  if (text.length === 0 || text.length > MAX_LABEL) return false
  if (BARE_NUMBER.test(text)) return false
  return bookTitle.length === 0 || !sameText(text, bookTitle)
}

/**
 * A label from a section's own headings, or the numbered fallback.
 * `index` is 0-based; the fallback counts from 1.
 */
export function sectionLabel(
  headings: readonly string[],
  index: number,
  naming: Pick<SectionNaming, 'bookTitle' | 'section'>,
): string {
  for (const heading of headings) {
    if (usable(heading, naming.bookTitle)) return tidy(heading)
  }
  return naming.section(index + 1)
}

/**
 * The contents entry that opens a file, if the book has one.
 *
 * The first entry in the same file wins — the chapter the file begins with.
 * Paths are compared without "./" or fragments, and by their tail when one is
 * written relative to a different folder than the other.
 */
export function tocLabelFor(entries: readonly TocEntry[], href: string): string | null {
  // "../Text/ch2.xhtml" from a contents file in another folder is the same
  // file as "OEBPS/Text/ch2.xhtml" in the spine: compare what follows the climb.
  const climbless = (raw: string): string => tocPath(raw).replace(/^(\.\.?\/)+/, '')
  const path = climbless(href)
  if (path.length === 0) return null
  const same = (other: string): boolean =>
    other === path || other.endsWith(`/${path}`) || path.endsWith(`/${other}`)
  const entry = entries.find((candidate) => same(climbless(candidate.href)))
  return entry ? tidy(entry.label) : null
}

/** Number repeats, so every label is a door to one place: "Notes", "Notes (2)". */
export function uniqueLabels(labels: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return labels.map((label) => {
    const key = label.toLowerCase()
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    return count === 1 ? label : `${label} (${count})`
  })
}

export interface EpubSectionSource {
  /** 0-based spine index. */
  index: number
  /** Spine href, which is also where a citation of it should go. */
  href: string
  /** h1–h3 text from the section's body, in document order. */
  headings: readonly string[]
}

/** Labels for every section of an EPUB, unique and in the reader's language. */
export function labelEpubSections(
  sections: readonly EpubSectionSource[],
  toc: readonly TocEntry[],
  naming: SectionNaming,
): string[] {
  return uniqueLabels(
    sections.map((section) => {
      const fromToc = tocLabelFor(toc, section.href)
      if (fromToc !== null && usable(fromToc, naming.bookTitle)) return fromToc
      return sectionLabel(section.headings, section.index, naming)
    }),
  )
}
