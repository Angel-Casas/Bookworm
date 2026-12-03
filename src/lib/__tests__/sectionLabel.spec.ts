import { describe, expect, it } from 'vitest'
import {
  labelEpubSections,
  sectionLabel,
  tocLabelFor,
  uniqueLabels,
  type SectionNaming,
} from '../sectionLabel'

const naming: SectionNaming = {
  bookTitle: 'The Harbour Mystery',
  section: (n) => `Section ${n}`,
  page: (n) => `Page ${n}`,
}

describe('sectionLabel', () => {
  it('uses the chapter’s own title', () => {
    expect(sectionLabel(['The Lamp at the Threshold'], 3, naming)).toBe('The Lamp at the Threshold')
  })

  it('keeps a numbered title whole — it reads as a place', () => {
    expect(sectionLabel(['Chapter 4: The Lamp'], 3, naming)).toBe('Chapter 4: The Lamp')
  })

  it('keeps “Chapter 4” — the book’s own number beats the file’s', () => {
    // The fallback counts spine files, front matter included: Chapter I of
    // a Standard Ebooks book is file 12. "Section 12" would point the reader
    // at a number that appears nowhere in their book.
    expect(sectionLabel(['Chapter 4'], 11, naming)).toBe('Chapter 4')
  })

  it('falls back when the heading is only a bare number', () => {
    expect(sectionLabel(['IV.'], 3, naming)).toBe('Section 4')
    expect(sectionLabel(['7'], 6, naming)).toBe('Section 7')
  })

  it('never uses the book’s own title', () => {
    expect(sectionLabel(['The Harbour Mystery', 'Chapter 2: The Letter'], 1, naming)).toBe(
      'Chapter 2: The Letter',
    )
    expect(sectionLabel(['  the harbour  MYSTERY '], 0, naming)).toBe('Section 1')
  })

  it('refuses a heading too long to be a label', () => {
    expect(sectionLabel(['x'.repeat(80)], 0, naming)).toBe('Section 1')
  })

  it('tidies whitespace the markup left behind', () => {
    expect(sectionLabel(['  The\n  Lamp  '], 0, naming)).toBe('The Lamp')
  })

  it('falls back, in the reader’s words, when there are no headings', () => {
    expect(sectionLabel([], 11, { ...naming, section: (n) => `Abschnitt ${n}` })).toBe(
      'Abschnitt 12',
    )
    expect(sectionLabel(['', '   '], 0, naming)).toBe('Section 1')
  })
})

describe('tocLabelFor', () => {
  const toc = [
    { label: 'Chapter I', href: 'text/chapter-1.xhtml', depth: 0 },
    { label: 'A scene in Chapter I', href: 'text/chapter-1.xhtml#scene-2', depth: 1 },
    { label: 'Chapter II', href: '../Text/Chapter-2.xhtml', depth: 0 },
  ]
  it('finds the entry that opens the file', () => {
    expect(tocLabelFor(toc, 'text/chapter-1.xhtml')).toBe('Chapter I')
  })
  it('matches across relative folders and letter case', () => {
    expect(tocLabelFor(toc, 'OEBPS/Text/chapter-2.xhtml')).toBe('Chapter II')
  })
  it('has nothing for a file the contents never mention', () => {
    expect(tocLabelFor(toc, 'text/imprint.xhtml')).toBeNull()
  })
})

describe('uniqueLabels', () => {
  it('numbers repeats so each label is one place', () => {
    expect(uniqueLabels(['Notes', 'Chapter 1', 'notes', 'Notes'])).toEqual([
      'Notes',
      'Chapter 1',
      'notes (2)',
      'Notes (3)',
    ])
  })
})

describe('labelEpubSections', () => {
  it('labels a Calibre-style book whose every <title> is the book title', () => {
    const sections = [0, 1, 2].map((index) => ({
      index,
      href: `c${index}.xhtml`,
      headings: [`Chapter ${index + 1}: ${['Arrival', 'The Letter', 'Storm'][index]}`],
    }))
    expect(labelEpubSections(sections, [], naming)).toEqual([
      'Chapter 1: Arrival',
      'Chapter 2: The Letter',
      'Chapter 3: Storm',
    ])
  })
  it('prefers the contents entry, unless it is the book title', () => {
    const toc = [
      { label: 'The Harbour Mystery', href: 'c0.xhtml', depth: 0 },
      { label: 'Two: The Letter', href: 'c1.xhtml', depth: 0 },
    ]
    const sections = [
      { index: 0, href: 'c0.xhtml', headings: ['Arrival'] },
      { index: 1, href: 'c1.xhtml', headings: ['II'] },
    ]
    expect(labelEpubSections(sections, toc, naming)).toEqual(['Arrival', 'Two: The Letter'])
  })
  it('keeps labels unique when files share a heading', () => {
    const sections = [
      { index: 0, href: 'a.xhtml', headings: ['Notes'] },
      { index: 1, href: 'b.xhtml', headings: ['Notes'] },
    ]
    expect(labelEpubSections(sections, [], naming)).toEqual(['Notes', 'Notes (2)'])
  })
})
