/**
 * A passage copied as a citation. Pure.
 *
 * A historian, a student and a writer all do the same thing after marking a
 * passage: paste it into their own work with where it came from. Typing the
 * reference by hand from the book's title page is the dull part, and the part
 * most often got wrong. Four styles, the ones a reader is most likely to be
 * asked for: Chicago (notes), MLA 9, APA 7 and BibTeX for a reference manager.
 *
 * What a book knows about itself is uneven — an EPUB usually has its
 * publisher and date, a PDF rarely does — so every part that is missing is
 * left out cleanly rather than printed as "undefined" or guessed. The reader
 * can add what is missing after pasting; nothing invented has to be found and
 * taken out.
 *
 * Abbreviations ("p.", "chap.", "n.d.") are the styles' own, in English: the
 * styles are English-language standards and are written that way everywhere.
 */

import type { BookCitationDetails } from './types'

export type CitationStyle = 'chicago' | 'mla' | 'apa' | 'bibtex'
export const CITATION_STYLES: readonly CitationStyle[] = ['chicago', 'mla', 'apa', 'bibtex']

export interface CitedBook {
  title: string
  author: string | null
  publisher: string | null
  /** Any date string the book carries ("1818", "2003-05-01", "May 2003"). */
  published: string | null
  /** "2", "2nd", "Revised", "3rd ed." — as the reader typed it; null for a first. */
  edition?: string | null
}

/**
 * The details a reader filled in for a book the file was silent about (or
 * wrong about), kept on the book. Each one, when present, wins over the file.
 */
export type CitationDetails = BookCitationDetails

/** "2" → "2nd ed.", "Revised" → "Revised ed.", "3rd ed." stays. Null for none. */
export function editionLabel(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim().replace(/\.$/, '')
  if (!text) return null
  if (/\bed(ition)?$/i.test(text)) return `${text.replace(/\s*edition$/i, ' ed')}.`
  const n = /^(\d+)(st|nd|rd|th)?$/i.exec(text)
  if (n) {
    const value = Number(n[1])
    if (value <= 1) return null
    const tens = value % 100
    const suffix =
      tens >= 11 && tens <= 13
        ? 'th'
        : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[value % 10] ?? 'th')
    return `${value}${suffix} ed.`
  }
  return `${text} ed.`
}

/** The book as cited: what the reader filled in, else what the file says. */
export function withDetails(
  book: CitedBook,
  details: CitationDetails | null | undefined,
): CitedBook {
  // Typed checks: the details may have come back from a backup.
  const pick = (mine: unknown, theirs: string | null | undefined): string | null =>
    typeof mine === 'string' && mine.trim() ? mine.trim() : (theirs ?? null)
  return {
    ...book,
    publisher: pick(details?.publisher, book.publisher),
    published: pick(details?.year, book.published),
    edition: pick(details?.edition, book.edition),
  }
}

/** Where in the book: a printed page, or a chapter for a book without pages. */
export type CitedPlace = { kind: 'page'; label: string } | { kind: 'chapter'; label: string } | null

/** What the open reader can tell about the book and a place in it. */
export interface SourceDetails {
  publisher: string | null
  published: string | null
  place: CitedPlace
}

export interface Citation {
  /** For a plain-text paste. */
  text: string
  /** The same with the title in italics, for a word processor. Escaped. */
  html: string
}

interface Name {
  first: string
  last: string
}

const PARTICLES = new Set([
  'van',
  'von',
  'der',
  'den',
  'de',
  'da',
  'del',
  'della',
  'di',
  'du',
  'la',
  'le',
  'ten',
  'ter',
  'dos',
  'das',
  'al',
  'bin',
  'ibn',
])
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i

/** One name, as "First Last" or "Last, First". A single word is a last name. */
function parseName(raw: string): Name {
  const name = raw.trim().replace(/\s+/g, ' ')
  const comma = name.indexOf(',')
  if (comma !== -1) {
    const last = name.slice(0, comma).trim()
    const first = name.slice(comma + 1).trim()
    if (first && !SUFFIX.test(first)) return { first, last }
  }
  const words = name.split(' ')
  let suffix = ''
  if (words.length > 2 && SUFFIX.test(words[words.length - 1] ?? '')) {
    suffix = `, ${words.pop()}`
  }
  if (words.length === 1) return { first: '', last: `${words[0] ?? ''}${suffix}` }
  // "Ludwig van Beethoven": the particle goes with the last name.
  let split = words.length - 1
  while (split > 1 && PARTICLES.has((words[split - 1] ?? '').toLowerCase())) split -= 1
  return {
    first: words.slice(0, split).join(' '),
    last: `${words.slice(split).join(' ')}${suffix}`,
  }
}

/**
 * The authors in a creator string: "A and B", "A & B", "A; B". A comma alone
 * is read as "Last, First" — "Shelley, Mary" is one person, and a list of
 * names separated only by commas cannot be told apart from it.
 */
export function parseAuthors(author: string | null): Name[] {
  if (!author || !author.trim()) return []
  const parts = author.includes(';') ? author.split(';') : author.split(/\s+(?:and|&)\s+|\s*&\s*/i)
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map(parseName)
}

/** The year a date string names, if any. */
export function yearOf(published: string | null): string | null {
  const match = /\b(1[0-9]{3}|20[0-9]{2})\b/.exec(published ?? '')
  return match?.[1] ?? null
}

const full = (name: Name): string => (name.first ? `${name.first} ${name.last}` : name.last)
const inverted = (name: Name): string => (name.first ? `${name.last}, ${name.first}` : name.last)
const initials = (first: string): string =>
  first
    .split(/[\s]+/)
    .filter(Boolean)
    .map((word) =>
      word
        .split('-')
        .map((part) => `${part.charAt(0).toUpperCase()}.`)
        .join('-'),
    )
    .join(' ')
const apaName = (name: Name): string =>
  name.first ? `${name.last}, ${initials(name.first)}` : name.last

/** "A", "A and B", "A, B, and C" — the serial comma, as all three styles use it. */
function series(items: string[], and = 'and'): string {
  if (items.length <= 1) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} ${and} ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, ${and} ${items[items.length - 1]}`
}

/** "Chapter 4" → "4"; a titled chapter stays its title, in quotes. */
function chapterPart(label: string, word: string): string {
  const numbered = /^(?:chapter|chap\.?|ch\.?|part|book)\s+([\p{L}\p{N}]+)$/iu.exec(label.trim())
  if (numbered) return `${word} ${numbered[1]}`
  return `${word} “${label.trim()}”`
}

/** The passage as it will sit inside quotation marks. Returns the closing mark
 *  it ends with, if any ("?" or "!"), which stays inside; a full stop moves
 *  out past the parenthesis. */
function quotable(passage: string): { body: string; end: string } {
  let body = passage
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, '')
    .trim()
  // Double quotation marks inside become single ones.
  body = body.replace(/"([^"]*)"/g, '‘$1’').replace(/“([^”]*)”/g, '‘$1’')
  let end = ''
  const last = body.charAt(body.length - 1)
  if (last === '.' || last === ',' || last === ';' || last === ':') body = body.slice(0, -1)
  else if (last === '?' || last === '!') {
    end = last
    body = body.slice(0, -1)
  }
  return { body, end }
}

function escape(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** Build one string twice: plain, and with the title in <i>. */
class Line {
  private plain: string[] = []
  private rich: string[] = []
  add(text: string): this {
    this.plain.push(text)
    this.rich.push(escape(text))
    return this
  }
  append(other: Line): this {
    this.plain.push(other.text)
    this.rich.push(other.html)
    return this
  }
  title(text: string): this {
    this.plain.push(text)
    this.rich.push(`<i>${escape(text)}</i>`)
    return this
  }
  get text(): string {
    return this.plain.join('')
  }
  get html(): string {
    return this.rich.join('')
  }
}

const trimTitle = (title: string): string => title.trim().replace(/[.\s]+$/, '')
/** A title with a final full stop added unless it already ends in ? or !. */
const closeTitle = (title: string): string => (/[?!]$/.test(title) ? '' : '.')

function chicago(book: CitedBook, place: CitedPlace, year: string | null): Line {
  const names = parseAuthors(book.author)
  const title = trimTitle(book.title)
  const line = new Line()
  if (names.length > 0) {
    line.add(names.length > 3 ? `${full(names[0]!)} et al.` : series(names.map(full))).add(', ')
  }
  line.title(title)
  const edition = editionLabel(book.edition)
  if (edition) line.add(`, ${edition}`)
  const imprint = [book.publisher?.trim(), year].filter(Boolean).join(', ')
  if (imprint) line.add(` (${imprint})`)
  if (place?.kind === 'page') line.add(`, ${place.label}`)
  else if (place?.kind === 'chapter') line.add(`, ${chapterPart(place.label, 'chap.')}`)
  return line.add('.')
}

function mlaInText(book: CitedBook, place: CitedPlace): Line {
  const names = parseAuthors(book.author)
  const line = new Line().add('(')
  let who = ''
  if (names.length === 1) who = names[0]!.last
  else if (names.length === 2) who = `${names[0]!.last} and ${names[1]!.last}`
  else if (names.length > 2) who = `${names[0]!.last} et al.`
  if (who) line.add(who)
  else line.title(trimTitle(book.title))
  if (place?.kind === 'page') line.add(` ${place.label}`)
  else if (place?.kind === 'chapter') line.add(`, ${chapterPart(place.label, 'ch.')}`)
  return line.add(')')
}

function mlaEntry(book: CitedBook, year: string | null): Line {
  const names = parseAuthors(book.author)
  const title = trimTitle(book.title)
  const line = new Line()
  if (names.length === 1) line.add(`${inverted(names[0]!)}. `)
  else if (names.length === 2) line.add(`${inverted(names[0]!)}, and ${full(names[1]!)}. `)
  else if (names.length > 2) line.add(`${inverted(names[0]!)}, et al. `)
  line.title(title).add(closeTitle(title))
  const edition = editionLabel(book.edition)
  const imprint = [book.publisher?.trim(), year].filter(Boolean).join(', ')
  if (edition && imprint) line.add(` ${edition}, ${imprint}.`)
  else if (edition) line.add(` ${edition}`)
  else if (imprint) line.add(` ${imprint}.`)
  return line
}

function apaInText(book: CitedBook, place: CitedPlace, year: string | null): Line {
  const names = parseAuthors(book.author)
  const line = new Line().add('(')
  if (names.length === 1) line.add(names[0]!.last)
  else if (names.length === 2) line.add(`${names[0]!.last} & ${names[1]!.last}`)
  else if (names.length > 2) line.add(`${names[0]!.last} et al.`)
  else line.title(trimTitle(book.title))
  line.add(`, ${year ?? 'n.d.'}`)
  if (place?.kind === 'page') line.add(`, p. ${place.label}`)
  else if (place?.kind === 'chapter') line.add(`, ${chapterPart(place.label, 'Chapter')}`)
  return line.add(')')
}

function apaEntry(book: CitedBook, year: string | null): Line {
  const names = parseAuthors(book.author)
  const title = trimTitle(book.title)
  const line = new Line()
  const date = `(${year ?? 'n.d.'}).`
  const apaEdition = editionLabel(book.edition)
  if (names.length > 0) {
    const list = names.slice(0, 20).map(apaName)
    const who =
      list.length === 1
        ? list[0]!
        : list.length === 2
          ? `${list[0]}, & ${list[1]}`
          : `${list.slice(0, -1).join(', ')}, & ${list[list.length - 1]}`
    // An initial already ends in a full stop; do not add a second.
    // The edition sits in brackets after the title, and closes it.
    line
      .add(`${who}${who.endsWith('.') ? '' : '.'} ${date} `)
      .title(title)
      .add(apaEdition ? ` (${apaEdition}).` : closeTitle(title))
  } else {
    line.title(title).add(`${apaEdition ? ` (${apaEdition}).` : closeTitle(title)} ${date}`)
  }
  if (book.publisher?.trim()) line.add(` ${book.publisher.trim()}.`)
  return line
}

/** A BibTeX key: first author's last name, year, first word of the title. */
function bibKey(book: CitedBook, year: string | null): string {
  const ascii = (text: string): string =>
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  const last = ascii(parseAuthors(book.author)[0]?.last.split(/[ ,]/)[0] ?? '')
  const skip = new Set(['a', 'an', 'the', 'on', 'of', 'le', 'la', 'les', 'el', 'der', 'die', 'das'])
  const word = book.title
    .split(/\s+/)
    .map(ascii)
    .find((w) => w.length > 0 && !skip.has(w))
  return [last, year ?? '', word ?? ''].join('') || 'book'
}

/** Braces and the characters BibTeX treats specially, made literal. */
function bib(text: string): string {
  return text.replace(/[\\{}]/g, '').replace(/([&%$#_])/g, '\\$1')
}

function bibtex(
  book: CitedBook,
  place: CitedPlace,
  year: string | null,
  passage: string | null,
): string {
  const fields: Array<[string, string]> = []
  const names = parseAuthors(book.author)
  if (names.length > 0)
    fields.push(['author', names.map((name) => bib(inverted(name))).join(' and ')])
  fields.push(['title', `{${bib(trimTitle(book.title))}}`])
  if (book.publisher?.trim()) fields.push(['publisher', bib(book.publisher.trim())])
  const edition = editionLabel(book.edition)
  if (edition) fields.push(['edition', bib(edition.replace(/ ed\.$/, ''))])
  if (year) fields.push(['year', year])
  const entry = `@book{${bibKey(book, year)},\n${fields
    .map(([key, value]) => `  ${key} = {${value}}`)
    .join(',\n')}\n}`
  // The place and the words cited are not part of a book's entry; they ride
  // along as a comment, for whoever writes the \cite[p.~112]{…}.
  const where =
    place?.kind === 'page' ? `p. ${place.label}` : place?.kind === 'chapter' ? place.label : ''
  const said = passage ? `“${quotable(passage).body}”` : ''
  const note = [said, where].filter(Boolean).join(', ')
  return note ? `% ${note}\n${entry}` : entry
}

/**
 * The passage and its source in one style. With no passage, just the
 * reference — for citing the book itself.
 */
export function citePassage(
  style: CitationStyle,
  book: CitedBook,
  place: CitedPlace,
  passage: string | null,
): Citation {
  const year = yearOf(book.published)
  if (style === 'bibtex') {
    const text = bibtex(book, place, year, passage)
    return { text, html: `<pre>${escape(text)}</pre>` }
  }
  const quote = passage ? quotable(passage) : null
  const quoted = quote ? `“${quote.body}${quote.end}”` : ''
  const lines: Line[] = []
  if (style === 'chicago') {
    // A note: the passage, then the note that would sit at the foot of the page.
    if (quote) lines.push(new Line().add(quoted))
    lines.push(chicago(book, place, year))
  } else {
    const inText = style === 'mla' ? mlaInText(book, place) : apaInText(book, place, year)
    const entry = style === 'mla' ? mlaEntry(book, year) : apaEntry(book, year)
    if (quote) lines.push(new Line().add(`${quoted} `).append(inText).add('.'))
    lines.push(entry)
  }
  return {
    text: lines.map((line) => line.text).join('\n\n'),
    html: lines.map((line) => `<p>${line.html}</p>`).join(''),
  }
}
