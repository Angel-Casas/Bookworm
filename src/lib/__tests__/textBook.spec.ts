import { describe, expect, it } from 'vitest'
import {
  PART_CHARS,
  decodeText,
  hashText,
  parseMarkdownText,
  parsePlainText,
  stripGutenberg,
  textKindOf,
} from '../textBook'
import { epubFiles } from '../epubBuild'
import { guessTextLanguage } from '../translate'

describe('textKindOf', () => {
  it('knows text and Markdown by name or type', () => {
    expect(textKindOf('notes.MD', '')).toBe('md')
    expect(textKindOf('x', 'text/markdown')).toBe('md')
    expect(textKindOf('book.txt', '')).toBe('txt')
    expect(textKindOf('readme', 'text/plain')).toBe('txt')
    expect(textKindOf('book.epub', 'application/epub+zip')).toBeNull()
  })
})

describe('decodeText', () => {
  it('reads UTF-8 with and without its mark, UTF-16, and old Windows text', () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x63, 0x61, 0x66, 0xc3, 0xa9]))).toBe(
      'café',
    )
    expect(decodeText(new TextEncoder().encode('naïve'))).toBe('naïve')
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]))).toBe('hi')
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café')
  })
})

const GUTENBERG = `The Project Gutenberg eBook of A Tale

Title: A Tale of Two Worms
Author: C. Dickens

*** START OF THE PROJECT GUTENBERG EBOOK A TALE ***

A TALE OF TWO WORMS

CHAPTER I.
The Period

It was the best of times,
it was the worst of times.

CHAPTER II.
The Mail

It was the Dover road that lay, on a Friday night late in November, before the first of the persons with whom this history has business.

*** END OF THE PROJECT GUTENBERG EBOOK A TALE ***

Licence text that is not the book.`

describe('plain text', () => {
  it('leaves Project Gutenberg’s own lines out, and keeps its title and author', () => {
    const stripped = stripGutenberg(GUTENBERG)
    expect(stripped.title).toBe('A Tale of Two Worms')
    expect(stripped.author).toBe('C. Dickens')
    expect(stripped.text).not.toContain('Licence')
    expect(stripped.text).not.toContain('START OF')
  })

  it('finds the chapters, with their titles', () => {
    const book = parsePlainText(GUTENBERG, 'pg98.txt', 'Part {n}')
    expect(book.title).toBe('A Tale of Two Worms')
    expect(book.author).toBe('C. Dickens')
    expect(book.chapters.map((c) => c.title)).toEqual([
      'A Tale of Two Worms',
      'CHAPTER I. — The Period',
      'CHAPTER II. — The Mail',
    ])
    expect(book.chapters[2]?.body).toContain('Dover road')
  })

  it('keeps verse as lines and prose as one flowing paragraph', () => {
    const book = parsePlainText(GUTENBERG, 'x.txt', 'Part {n}')
    expect(book.chapters[1]?.body).toBe(
      '<p>It was the best of times,<br/>it was the worst of times.</p>',
    )
    const prose = parsePlainText(
      'A long line of prose that runs on and on, well past the point of verse,\nand carries on here.',
      'p.txt',
      'Part {n}',
    )
    expect(prose.chapters[0]?.body).toBe(
      '<p>A long line of prose that runs on and on, well past the point of verse, and carries on here.</p>',
    )
  })

  it('escapes what would be markup', () => {
    const book = parsePlainText('Fish & chips <b>now</b>', 'menu.txt', 'Part {n}')
    expect(book.chapters[0]?.body).toBe('<p>Fish &amp; chips &lt;b&gt;now&lt;/b&gt;</p>')
  })

  it('cuts a text with no chapters into parts, named in the reader’s language', () => {
    const paragraph = `${'word '.repeat(2000)}\n\n`
    const book = parsePlainText(paragraph.repeat(10), 'long_story.txt', 'Teil {n}')
    expect(book.title).toBe('long story')
    expect(book.chapters.length).toBeGreaterThan(1)
    expect(book.chapters[1]?.title).toBe('Teil 2')
    for (const chapter of book.chapters)
      expect(chapter.body.length).toBeLessThanOrEqual(PART_CHARS + 10_100)
  })

  it('is one chapter, named for the book, when it is short', () => {
    const book = parsePlainText('Just a note.', 'note.txt', 'Part {n}')
    expect(book.chapters).toEqual([{ title: 'note', body: '<p>Just a note.</p>' }])
  })

  it('does not take a single stray "Part" line for chapters', () => {
    const book = parsePlainText(
      'Part of me wanted to go.\n\nThe rest stayed.',
      'mood.txt',
      'Part {n}',
    )
    expect(book.chapters).toHaveLength(1)
  })
})

describe('markdown', () => {
  it('takes a single # as the title and splits at ##', () => {
    const book = parseMarkdownText(
      '# My *Notes*\n\nIntro text.\n\n## One\n\nFirst.\n\n## Two\n\n- a\n- b\n',
      'n.md',
      'Part {n}',
    )
    expect(book.title).toBe('My Notes')
    expect(book.chapters.map((c) => c.title)).toEqual(['My Notes', 'One', 'Two'])
    expect(book.chapters[0]?.body).toBe('<p>Intro text.</p>')
    expect(book.chapters[2]?.body).toContain('<ul>')
  })

  it('splits at # when there are several, and reads front matter', () => {
    const book = parseMarkdownText(
      '---\ntitle: "Essays"\nauthor: Ada\n---\n# First\n\nA.\n\n# Second\n\nB.\n',
      'e.md',
      'Part {n}',
    )
    expect(book.title).toBe('Essays')
    expect(book.author).toBe('Ada')
    expect(book.chapters.map((c) => c.title)).toEqual(['First', 'Second'])
  })

  it('does not take a heading inside a code block for a chapter', () => {
    const book = parseMarkdownText('## Real\n\n```\n## not a chapter\n```\n', 'c.md', 'Part {n}')
    expect(book.chapters.map((c) => c.title)).toEqual(['Real'])
  })
})

describe('epubFiles', () => {
  it('builds a package whose spine follows the chapters', () => {
    const files = epubFiles({
      title: 'A & B',
      author: null,
      language: 'en',
      dir: 'ltr',
      identifier: 'urn:x',
      chapters: [
        { title: 'One', body: '<p>1</p>' },
        { title: 'Two', body: '<p>2</p>' },
      ],
    })
    expect(Object.keys(files).sort()).toEqual([
      'META-INF/container.xml',
      'OEBPS/ch001.xhtml',
      'OEBPS/ch002.xhtml',
      'OEBPS/content.opf',
      'OEBPS/nav.xhtml',
    ])
    expect(files['OEBPS/content.opf']).toContain('<dc:title>A &amp; B</dc:title>')
    expect(files['OEBPS/content.opf']).not.toContain('dc:creator')
    expect(files['OEBPS/content.opf']).toMatch(/<itemref idref="ch001"\/><itemref idref="ch002"\/>/)
    expect(files['OEBPS/nav.xhtml']).toContain('<a href="ch002.xhtml">Two</a>')
  })

  it('makes every page well-formed XML', () => {
    const files = epubFiles({
      title: 'T',
      author: 'A',
      language: 'fr',
      dir: 'ltr',
      identifier: 'u',
      chapters: parsePlainText(GUTENBERG, 'x.txt', 'Part {n}').chapters,
    })
    for (const [path, text] of Object.entries(files)) {
      const doc = new DOMParser().parseFromString(text, 'application/xml')
      expect({ path, errors: doc.getElementsByTagName('parsererror').length }).toEqual({
        path,
        errors: 0,
      })
    }
  })
})

describe('guessTextLanguage', () => {
  it('names a longer text’s language, or says it cannot', () => {
    expect(
      guessTextLanguage(
        'It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, and the town was not ready for it at all.',
      ),
    ).toBe('en')
    expect(guessTextLanguage('Все счастливые семьи похожи друг на друга')).toBe('ru')
    expect(guessTextLanguage('short')).toBeNull()
  })
})

describe('hashText', () => {
  it('is stable for the same text and differs for another', () => {
    expect(hashText('abc')).toBe(hashText('abc'))
    expect(hashText('abc')).not.toBe(hashText('abd'))
    expect(hashText('')).toMatch(/^[0-9a-f]{8}$/)
  })
})
