/**
 * Finding the mathematics in what a model wrote. Pure.
 *
 * Models write maths in LaTeX between delimiters — `$…$` and `\(…\)` inline,
 * `$$…$$` and `\[…\]` on a line of their own — and the reader of a maths or
 * physics book was shown the source: `\frac{a}{b}` where a fraction should be,
 * and `a*b*c` turned into an italic b by the markdown renderer.
 *
 * This file only finds the spans; drawing them is KaTeX's job (services/maths),
 * loaded when an answer has any. Code stays code: nothing inside a fenced
 * block or a `backtick span` is maths, whatever it contains.
 *
 * A single `$` is the hard case, because it is also money. "It cost $5 and
 * then $10" must stay prose. The rule is pandoc's: an opening `$` is followed
 * by something other than a space, a closing `$` follows something other than
 * a space and is not followed by a digit, and the two sit in one paragraph.
 * `\$` is a dollar sign, always.
 */

import { escapeHtml, renderMarkdown } from './markdown'

export type MathsPart =
  { kind: 'text'; text: string } | { kind: 'maths'; tex: string; display: boolean; source: string }

/** Ranges [start, end) that are code: fenced blocks and backtick spans. */
function codeRanges(source: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  // Fenced blocks, line by line, as lib/markdown reads them. An unclosed fence
  // runs to the end, as it does there.
  let offset = 0
  let fence: { mark: string; start: number } | null = null
  const plain: Array<[number, number]> = []
  let plainStart = 0
  for (const line of source.split('\n')) {
    const end = offset + line.length + 1
    const mark = /^\s*(```|~~~)/.exec(line)?.[1]
    if (fence) {
      if (mark && line.trim().startsWith(fence.mark)) {
        ranges.push([fence.start, end])
        fence = null
        plainStart = end
      }
    } else if (mark) {
      plain.push([plainStart, offset])
      fence = { mark, start: offset }
    }
    offset = end
  }
  if (fence) ranges.push([fence.start, source.length])
  else plain.push([plainStart, source.length])
  // Backtick spans, outside the fences.
  for (const [from, to] of plain) {
    const pattern = /(`+)[\s\S]*?\1/g
    const text = source.slice(from, to)
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      ranges.push([from + match.index, from + match.index + match[0].length])
    }
  }
  return ranges.sort((a, b) => a[0] - b[0])
}

/** Where the next code range starting at or after `at` begins, if `at` is not in one. */
function codeAt(ranges: Array<[number, number]>, at: number): [number, number] | null {
  for (const range of ranges) {
    if (range[0] <= at && at < range[1]) return range
    if (range[0] > at) break
  }
  return null
}

function crossesCode(ranges: Array<[number, number]>, from: number, to: number): boolean {
  return ranges.some(([start, end]) => start < to && end > from)
}

/** Split an answer into prose and maths, in order. Adjacent prose is joined. */
export function splitMaths(source: string): MathsPart[] {
  const parts: MathsPart[] = []
  const code = codeRanges(source)
  let text = ''
  const pushMaths = (tex: string, display: boolean, raw: string): void => {
    if (text) parts.push({ kind: 'text', text })
    text = ''
    parts.push({ kind: 'maths', tex, display, source: raw })
  }

  let i = 0
  while (i < source.length) {
    const inCode = codeAt(code, i)
    if (inCode) {
      text += source.slice(i, inCode[1])
      i = inCode[1]
      continue
    }
    const two = source.slice(i, i + 2)

    if (two === '\\$') {
      text += '$'
      i += 2
      continue
    }

    // $$…$$ and \[…\]: display maths, which may span lines.
    const displayClose = two === '$$' ? '$$' : two === '\\[' ? '\\]' : null
    if (displayClose) {
      const close = source.indexOf(displayClose, i + 2)
      const tex = close === -1 ? '' : source.slice(i + 2, close).trim()
      if (tex && !crossesCode(code, i, close)) {
        pushMaths(tex, true, source.slice(i, close + 2))
        i = close + 2
        continue
      }
    }

    // \(…\): inline, unambiguous.
    if (two === '\\(') {
      const close = source.indexOf('\\)', i + 2)
      const tex = close === -1 ? '' : source.slice(i + 2, close).trim()
      if (tex && !crossesCode(code, i, close) && !source.slice(i, close).includes('\n\n')) {
        pushMaths(tex, false, source.slice(i, close + 2))
        i = close + 2
        continue
      }
    }

    // $…$: inline, if it does not read as money.
    if (source[i] === '$' && two !== '$$') {
      const close = closingDollar(source, i)
      if (close !== -1 && !crossesCode(code, i, close)) {
        pushMaths(source.slice(i + 1, close), false, source.slice(i, close + 1))
        i = close + 1
        continue
      }
    }

    text += source[i]
    i += 1
  }
  if (text) parts.push({ kind: 'text', text })
  return parts
}

/** The `$` that closes the one at `open`, or -1 when this one is not maths. */
function closingDollar(source: string, open: number): number {
  const first = source[open + 1]
  if (first === undefined || /\s/.test(first)) return -1
  for (let j = open + 1; j < source.length; j += 1) {
    const character = source[j]
    if (character === '\n' && source[j + 1] === '\n') return -1
    if (character === '\\') {
      j += 1
      continue
    }
    if (character !== '$') continue
    const before = source[j - 1] ?? ''
    const after = source[j + 1] ?? ''
    if (j === open + 1 || /\s/.test(before) || /\d/.test(after) || after === '$') return -1
    return j
  }
  return -1
}

/** Whether an answer has any maths in it at all — the cheap test before loading KaTeX. */
export function hasMaths(source: string): boolean {
  if (!/[$\\]/.test(source)) return false
  return splitMaths(source).some((part) => part.kind === 'maths')
}

/** The line the system prompt adds, so models write maths the way this file reads it. */
export const MATHS_INSTRUCTION =
  'Write mathematics in LaTeX: $…$ inline, $$…$$ on its own line for displayed equations.'

/** Draws one formula: KaTeX, handed in by whoever has loaded it (services/maths). */
export type TexRender = (tex: string, display: boolean) => string

const MATHS_OPEN = ''
const MATHS_CLOSE = ''

/**
 * Markdown with its maths drawn: the formulas travel through the markdown
 * renderer as private-use placeholders (as in an answer, ChatMessage) and are
 * swapped for `render`'s markup after. With no renderer yet, the TeX shows as
 * code — readable, and replaced the moment KaTeX arrives.
 */
export function renderWithMaths(source: string, render: TexRender | null): string {
  const parts = splitMaths(source)
  const formulas = parts.flatMap((part) => (part.kind === 'maths' ? [part] : []))
  if (formulas.length === 0) return renderMarkdown(source)
  let index = -1
  const prose = parts
    .map((part) =>
      part.kind === 'maths' ? `${MATHS_OPEN}${(index += 1)}${MATHS_CLOSE}` : part.text,
    )
    .join('')
  return renderMarkdown(prose).replace(
    new RegExp(`${MATHS_OPEN}(\\d+)${MATHS_CLOSE}`, 'g'),
    (_match, digits: string) => {
      const part = formulas[Number(digits)]
      if (!part) return ''
      if (!render) return `<code class="tex">${escapeHtml(part.source)}</code>`
      return `<span class="maths${part.display ? ' display' : ''}">${render(part.tex, part.display)}</span>`
    },
  )
}
