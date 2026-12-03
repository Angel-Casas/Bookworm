import { describe, expect, it } from 'vitest'
import {
  citePassage,
  editionLabel,
  parseAuthors,
  withDetails,
  yearOf,
  type CitedBook,
} from '@/lib/cite'

const frankenstein: CitedBook = {
  title: 'Frankenstein',
  author: 'Mary Shelley',
  publisher: 'Henry Colburn',
  published: '1818-01-01',
}
const passage = 'Beware; for I am fearless, and therefore powerful.'
const page = { kind: 'page', label: '112' } as const
const chapter = { kind: 'chapter', label: 'Chapter 4' } as const

describe('parseAuthors', () => {
  it('reads first-last, last-first, and lists', () => {
    expect(parseAuthors('Mary Shelley')).toEqual([{ first: 'Mary', last: 'Shelley' }])
    expect(parseAuthors('Shelley, Mary')).toEqual([{ first: 'Mary', last: 'Shelley' }])
    expect(parseAuthors('Ada Lovelace and Charles Babbage').map((n) => n.last)).toEqual([
      'Lovelace',
      'Babbage',
    ])
    expect(parseAuthors('Curie, Marie; Curie, Pierre; Becquerel, Henri')).toHaveLength(3)
  })
  it('keeps particles and suffixes with the last name, and lone names whole', () => {
    expect(parseAuthors('Ludwig van Beethoven')).toEqual([
      { first: 'Ludwig', last: 'van Beethoven' },
    ])
    expect(parseAuthors('Martin Luther King Jr.')).toEqual([
      { first: 'Martin Luther', last: 'King, Jr.' },
    ])
    expect(parseAuthors('Homer')).toEqual([{ first: '', last: 'Homer' }])
    expect(parseAuthors(null)).toEqual([])
  })
})

describe('yearOf', () => {
  it('finds the year in any date', () => {
    expect(yearOf('1818-01-01')).toBe('1818')
    expect(yearOf('May 2003')).toBe('2003')
    expect(yearOf('unknown')).toBeNull()
  })
})

describe('citePassage', () => {
  it('Chicago: the passage, then the note', () => {
    expect(citePassage('chicago', frankenstein, page, passage).text).toBe(
      '“Beware; for I am fearless, and therefore powerful”\n\nMary Shelley, Frankenstein (Henry Colburn, 1818), 112.',
    )
    expect(citePassage('chicago', frankenstein, chapter, null).text).toBe(
      'Mary Shelley, Frankenstein (Henry Colburn, 1818), chap. 4.',
    )
  })

  it('MLA: in-text with the full stop outside, then the works-cited entry', () => {
    expect(citePassage('mla', frankenstein, page, passage).text).toBe(
      '“Beware; for I am fearless, and therefore powerful” (Shelley 112).\n\nShelley, Mary. Frankenstein. Henry Colburn, 1818.',
    )
    expect(citePassage('mla', frankenstein, chapter, 'Who are you?').text).toContain(
      '“Who are you?” (Shelley, ch. 4).',
    )
  })

  it('APA: author, year and page; initials in the reference', () => {
    expect(citePassage('apa', frankenstein, page, passage).text).toBe(
      '“Beware; for I am fearless, and therefore powerful” (Shelley, 1818, p. 112).\n\nShelley, M. (1818). Frankenstein. Henry Colburn.',
    )
  })

  it('BibTeX: an entry, with the place as a comment', () => {
    const { text } = citePassage('bibtex', frankenstein, page, null)
    expect(text).toBe(
      '% p. 112\n@book{shelley1818frankenstein,\n  author = {Shelley, Mary},\n  title = {{Frankenstein}},\n  publisher = {Henry Colburn},\n  year = {1818}\n}',
    )
  })

  it('leaves out what the book does not say, instead of guessing', () => {
    const bare: CitedBook = { title: 'Notes', author: null, publisher: null, published: null }
    expect(citePassage('chicago', bare, page, null).text).toBe('Notes, 112.')
    expect(citePassage('apa', bare, page, 'x').text).toBe(
      '“x” (Notes, n.d., p. 112).\n\nNotes. (n.d.).',
    )
    expect(citePassage('mla', bare, null, null).text).toBe('Notes.')
    expect(citePassage('bibtex', bare, null, null).text).not.toMatch(/author|year|publisher/)
  })

  it('names two and many authors as each style does', () => {
    const two = { ...frankenstein, author: 'Ada Lovelace and Charles Babbage' }
    const many = { ...frankenstein, author: 'A One; B Two; C Three; D Four' }
    expect(citePassage('chicago', two, null, null).text).toMatch(
      /^Ada Lovelace and Charles Babbage, /,
    )
    expect(citePassage('mla', two, page, 'x').text).toContain('(Lovelace and Babbage 112)')
    expect(citePassage('mla', two, null, null).text).toMatch(
      /^Lovelace, Ada, and Charles Babbage\./,
    )
    expect(citePassage('apa', two, null, null).text).toMatch(
      /^Lovelace, A\., & Babbage, C\. \(1818\)/,
    )
    expect(citePassage('chicago', many, null, null).text).toMatch(/^A One et al\., /)
    expect(citePassage('mla', many, page, 'x').text).toContain('(One et al. 112)')
  })

  it('titled chapters are quoted; inner quotation marks turn single', () => {
    const titled = { kind: 'chapter', label: 'The Lighthouse' } as const
    expect(citePassage('chicago', frankenstein, titled, null).text).toContain(
      'chap. “The Lighthouse”.',
    )
    expect(citePassage('mla', frankenstein, page, 'He said "go" and went.').text).toContain(
      '“He said ‘go’ and went” (Shelley 112).',
    )
  })

  it('italicises the title in the rich copy, and escapes it', () => {
    const odd = { ...frankenstein, title: 'Cats & <Dogs>' }
    expect(citePassage('mla', odd, null, null).html).toBe(
      '<p>Shelley, Mary. <i>Cats &#38; &#60;Dogs&#62;</i>. Henry Colburn, 1818.</p>',
    )
    // No author: the in-text citation uses the title, italic in the rich copy.
    const anon = { ...frankenstein, author: null }
    expect(citePassage('mla', anon, page, 'x').html).toContain('(<i>Frankenstein</i> 112).')
  })

  it('escapes BibTeX’s special characters', () => {
    const odd = { ...frankenstein, title: 'Profit & Loss: 100% {true}' }
    expect(citePassage('bibtex', odd, null, null).text).toContain(
      'title = {{Profit \\& Loss: 100\\% true}}',
    )
  })
})

describe('editions and the reader’s own details', () => {
  it('names an edition the way the styles write it', () => {
    expect(editionLabel('2')).toBe('2nd ed.')
    expect(editionLabel('3rd')).toBe('3rd ed.')
    expect(editionLabel('11')).toBe('11th ed.')
    expect(editionLabel('22')).toBe('22nd ed.')
    expect(editionLabel('Revised')).toBe('Revised ed.')
    expect(editionLabel('2nd ed.')).toBe('2nd ed.')
    expect(editionLabel('Second edition')).toBe('Second ed.')
    expect(editionLabel('1')).toBeNull()
    expect(editionLabel('  ')).toBeNull()
  })

  it('puts the edition where each style puts it', () => {
    const second = { ...frankenstein, edition: '2' }
    expect(citePassage('chicago', second, page, null).text).toBe(
      'Mary Shelley, Frankenstein, 2nd ed. (Henry Colburn, 1818), 112.',
    )
    expect(citePassage('mla', second, null, null).text).toBe(
      'Shelley, Mary. Frankenstein. 2nd ed., Henry Colburn, 1818.',
    )
    expect(citePassage('apa', second, null, null).text).toBe(
      'Shelley, M. (1818). Frankenstein (2nd ed.). Henry Colburn.',
    )
    expect(citePassage('bibtex', second, null, null).text).toContain('edition = {2nd}')
  })

  it('prefers what the reader filled in, and keeps the file where they did not', () => {
    const bare: CitedBook = {
      title: 'Notes',
      author: null,
      publisher: 'From the file',
      published: null,
    }
    expect(withDetails(bare, { year: '1999', publisher: '  ' })).toEqual({
      title: 'Notes',
      author: null,
      publisher: 'From the file',
      published: '1999',
      edition: null,
    })
    expect(withDetails(frankenstein, null).publisher).toBe('Henry Colburn')
  })
})
