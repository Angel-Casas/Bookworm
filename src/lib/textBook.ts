/**
 * A plain-text or Markdown file, made into a book (FEAT-06).
 *
 * The file becomes chapters — at its Markdown headings, at "CHAPTER IV" lines
 * in plain text, or, failing both, in parts of a readable length — and the
 * chapters become an EPUB (lib/epubBuild). From there it is a book like any
 * other. Project Gutenberg's licence header and footer are left out of the
 * reading and its "Title:" and "Author:" lines are used.
 *
 * Pure.
 */
import { escapeHtml, renderInline, renderMarkdown } from '@/lib/markdown'
import type { EpubChapter } from '@/lib/epubBuild'
import { titleFromFileName } from '@/lib/metadata'
import { renderWithMaths, type TexRender } from '@/lib/maths'

export type TextKind = 'txt' | 'md'

/** A text file's kind from its name or type, or null for anything else. */
export function textKindOf(fileName: string, mimeType: string): TextKind | null {
  const type = mimeType.toLowerCase()
  const extension = fileName.toLowerCase().split('.').pop() ?? ''
  if (type === 'text/markdown' || ['md', 'markdown', 'mdown', 'mkd'].includes(extension))
    return 'md'
  if (type === 'text/plain' || extension === 'txt') return 'txt'
  return null
}

/** A part no longer than this; a whole novel in one part pages slowly. */
export const PART_CHARS = 40_000

/**
 * The text in a file's bytes: UTF-8 (with or without its mark), UTF-16 by its
 * mark, and otherwise Windows-1252 — what most old text files without a mark
 * that are not UTF-8 actually are.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(start))
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export interface TextBook {
  title: string
  author: string | null
  chapters: EpubChapter[]
}

const GUTENBERG_START = /^\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG.*$/im
const GUTENBERG_END = /^\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG.*$/im

/** Project Gutenberg's own lines kept out of the book, its title and author kept. */
export function stripGutenberg(text: string): {
  text: string
  title: string | null
  author: string | null
} {
  const start = GUTENBERG_START.exec(text)
  if (!start) return { text, title: null, author: null }
  const header = text.slice(0, start.index)
  const field = (name: string): string | null =>
    new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(header)?.[1]?.trim() ?? null
  let body = text.slice(start.index + start[0].length)
  const end = GUTENBERG_END.exec(body)
  if (end) body = body.slice(0, end.index)
  return { text: body, title: field('Title'), author: field('Author') }
}

/** Lines that open a chapter in plain text, in the app's Latin and Cyrillic languages. */
const CHAPTER_LINE =
  /^(?:chapter|book|part|letter|kapitel|teil|buch|chapitre|livre|partie|cap[ií]tulo|capitolo|parte|libro|livro|глава|часть|книга)\s+(?:[0-9]+|[ivxlcdm]+|[a-zà-ÿ]+|[а-я]+)\b.{0,70}$/iu

function paragraphsOf(text: string): string[][] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line) => line.trim().length > 0),
    )
    .filter((lines) => lines.length > 0)
}

/** A paragraph of prose is one flowing line; verse keeps its lines. */
function paragraphHtml(lines: string[]): string {
  const average = lines.reduce((sum, line) => sum + line.trim().length, 0) / lines.length
  if (lines.length > 1 && average < 45) {
    return `<p>${lines.map((line) => escapeHtml(line.trim())).join('<br/>')}</p>`
  }
  return `<p>${escapeHtml(lines.map((line) => line.trim()).join(' '))}</p>`
}

/** Cut a run of HTML paragraphs into parts of about PART_CHARS. */
function intoParts(blocks: string[], partTitle: (n: number) => string): EpubChapter[] {
  const parts: EpubChapter[] = []
  let current: string[] = []
  let size = 0
  for (const block of blocks) {
    if (size > 0 && size + block.length > PART_CHARS) {
      parts.push({ title: partTitle(parts.length + 1), body: current.join('\n') })
      current = []
      size = 0
    }
    current.push(block)
    size += block.length
  }
  if (current.length > 0)
    parts.push({ title: partTitle(parts.length + 1), body: current.join('\n') })
  return parts
}

/**
 * A plain-text book. `partWord` names the parts a text with no chapters is cut
 * into ("Part {n}" → "Part 2", "第{n}部" → "第2部"), in the reader's language.
 */
export function parsePlainText(source: string, fileName: string, partWord: string): TextBook {
  const gutenberg = stripGutenberg(source)
  const paragraphs = paragraphsOf(gutenberg.text)
  const title = gutenberg.title ?? titleFromFileName(fileName)

  // A chapter line stands alone as a paragraph of its own (or the first line of one).
  const chapters: EpubChapter[] = []
  let heading: string | null = null
  let blocks: string[] = []
  const front: string[] = []
  for (const lines of paragraphs) {
    const first = lines[0]!.trim()
    if (CHAPTER_LINE.test(first)) {
      if (heading !== null) chapters.push({ title: heading, body: blocks.join('\n') })
      // "CHAPTER I." and its title on the next line read as one heading.
      const subtitle = lines.length === 2 && lines[1]!.trim().length < 70 ? lines[1]!.trim() : null
      heading = subtitle ? `${first} — ${subtitle}` : first
      blocks =
        lines.length > 2 || (lines.length === 2 && !subtitle) ? [paragraphHtml(lines.slice(1))] : []
      continue
    }
    if (heading === null) front.push(paragraphHtml(lines))
    else blocks.push(paragraphHtml(lines))
  }
  if (heading !== null) chapters.push({ title: heading, body: blocks.join('\n') })

  // Two chapter lines at least, or it was a coincidence ("Part of me…").
  if (chapters.length >= 2) {
    const opening = front.join('\n')
    if (opening.replace(/<[^>]+>/g, '').trim().length > 0)
      chapters.unshift({ title, body: opening })
    return { title, author: gutenberg.author, chapters }
  }
  const all = paragraphs.map(paragraphHtml)
  const parts = intoParts(all, (n) => partWord.replace('{n}', String(n)))
  if (parts.length === 1) parts[0]!.title = title
  return {
    title,
    author: gutenberg.author,
    chapters: parts.length > 0 ? parts : [{ title, body: '' }],
  }
}

/** YAML-ish front matter: `title:` and `author:` and nothing cleverer. */
function frontMatter(source: string): {
  body: string
  title: string | null
  author: string | null
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(source)
  if (!match) return { body: source, title: null, author: null }
  const field = (name: string): string | null => {
    const raw = new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(match[1] ?? '')?.[1]?.trim()
    return raw ? raw.replace(/^["']|["']$/g, '') : null
  }
  return { body: source.slice(match[0].length), title: field('title'), author: field('author') }
}

/**
 * A Markdown book. Chapters are its top-level headings: `#` when there are
 * several, `##` under a single `#` that names the book.
 */
export function parseMarkdownText(
  source: string,
  fileName: string,
  partWord: string,
  /** Draws a formula as MathML, when the file has any (services/maths). */
  renderTex: TexRender | null = null,
): TextBook {
  const render = (text: string): string =>
    renderTex ? renderWithMaths(text, renderTex) : renderMarkdown(text)
  const meta = frontMatter(source.replace(/\r\n?/g, '\n'))
  const lines = meta.body.split('\n')
  let fence = false
  const headings: { index: number; level: number; text: string }[] = []
  lines.forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    const match = fence ? null : /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(line)
    if (match) headings.push({ index, level: match[1]!.length, text: match[2]! })
  })
  const ones = headings.filter((h) => h.level === 1)
  const twos = headings.filter((h) => h.level === 2)
  let title = meta.title
  let splitAt: typeof headings = []
  if (ones.length >= 2) splitAt = ones
  else {
    if (ones.length === 1 && !title) title = ones[0]!.text.replace(/[*_`]/g, '')
    splitAt = twos.length >= 1 ? twos : []
  }
  title = title ?? titleFromFileName(fileName)
  const skip = new Set(ones.length === 1 ? [ones[0]!.index] : [])
  const textOf = (from: number, to: number): string =>
    lines
      .slice(from, to)
      .filter((_, offset) => !skip.has(from + offset))
      .join('\n')

  if (splitAt.length === 0) {
    const blocks = textOf(0, lines.length)
      .split(/\n\s*\n/)
      .map((block) => render(block))
      .filter((html) => html.length > 0)
    const parts = intoParts(blocks, (n) => partWord.replace('{n}', String(n)))
    if (parts.length === 1) parts[0]!.title = title
    return {
      title,
      author: meta.author,
      chapters: parts.length > 0 ? parts : [{ title, body: '' }],
    }
  }

  const chapters: EpubChapter[] = []
  const opening = render(textOf(0, splitAt[0]!.index))
  if (opening.replace(/<[^>]+>/g, '').trim().length > 0) chapters.push({ title, body: opening })
  splitAt.forEach((heading, n) => {
    const end = splitAt[n + 1]?.index ?? lines.length
    chapters.push({
      // The heading's own emphasis marks are not part of its name.
      title: renderInline(heading.text)
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
      body: render(textOf(heading.index + 1, end)),
    })
  })
  return { title, author: meta.author, chapters }
}

/** A short, stable hash of a text (FNV-1a, 32-bit, hex): the same file, the same book id. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
