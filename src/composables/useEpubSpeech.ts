/**
 * Reading an EPUB aloud (FEAT-10): the book's side of it. The section on
 * screen is walked for its words, cut into sentences (lib/speech), and each
 * sentence becomes a DOM range — lit with the CSS Custom Highlight API while
 * it is spoken, and followed onto the next page when it starts beyond this
 * one. Where the highlight API is missing the voice still reads; it is the
 * light that is lost, not the reading.
 */
import type { Book, Rendition } from 'epubjs'
import { locate, splitSentences, type SpeechSource } from '@/lib/speech'
import {
  bookLanguage,
  contentsOf,
  shownLocation,
  type SectionContents,
} from '@/services/epubInternals'

const HIGHLIGHT = 'bw-speaking'
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'])
const BLOCK =
  /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TD|TH|DT|DD|FIGCAPTION|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|TR)$/

interface Spoken {
  text: string
  range: Range
}

type CfiConstructor = new () => { compare: (a: string, b: string) => number }

/** The nearest block a text node sits in: sentences do not run across them. */
function blockOf(node: Node): Node | null {
  for (let at = node.parentNode; at; at = at.parentNode) {
    if (at.nodeType === 1 && BLOCK.test((at as Element).tagName.toUpperCase())) return at
  }
  return null
}

/** Every sentence of a section, each with the range it covers on the page. */
function sentencesOf(doc: Document): Spoken[] {
  if (!doc.body) return []
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement && SKIP.has(node.parentElement.tagName.toUpperCase())
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  })
  // Pieces: the text nodes, with a paragraph break between blocks. A break
  // has no node; a sentence never starts or ends inside one.
  const nodes: (Text | null)[] = []
  const lengths: number[] = []
  let joined = ''
  let lastBlock: Node | null | undefined
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const block = blockOf(node)
    if (lastBlock !== undefined && block !== lastBlock) {
      nodes.push(null)
      lengths.push(2)
      joined += '\n\n'
    }
    lastBlock = block
    const text = node.textContent ?? ''
    nodes.push(node as Text)
    lengths.push(text.length)
    joined += text
  }
  const out: Spoken[] = []
  for (const span of splitSentences(joined)) {
    const from = locate(lengths, span.start)
    const to = locate(lengths, span.end - 1)
    const startNode = nodes[from.piece]
    const endNode = nodes[to.piece]
    if (!startNode || !endNode) continue
    const range = doc.createRange()
    try {
      range.setStart(startNode, from.offset)
      range.setEnd(endNode, Math.min(endNode.length, to.offset + 1))
    } catch {
      continue
    }
    out.push({ text: joined.slice(span.start, span.end).replace(/\s+/g, ' '), range })
  }
  return out
}

/** Light a range in its own document, adding the rule for the light once. */
function light(contents: Partial<SectionContents>, range: Range | null): void {
  const win = contents.window as
    | (Window & {
        Highlight?: new (...ranges: Range[]) => unknown
        CSS?: { highlights?: Map<string, unknown> }
      })
    | undefined
  const doc = contents.document
  if (!win || !doc || !win.CSS?.highlights || !win.Highlight) return
  if (!doc.getElementById('bw-speaking-style')) {
    const style = doc.createElement('style')
    style.id = 'bw-speaking-style'
    style.textContent = `::highlight(${HIGHLIGHT}) { background-color: rgba(214, 160, 40, 0.34); }`
    doc.head?.appendChild(style)
  }
  if (range) win.CSS.highlights.set(HIGHLIGHT, new win.Highlight(range))
  else win.CSS.highlights.delete(HIGHLIGHT)
}

export function useEpubSpeech(
  rendition: () => Rendition | null,
  book: () => Book | null,
  EpubCFI: () => CfiConstructor | null,
): { source: () => SpeechSource | null } {
  let spoken: Spoken[] = []
  let contents: Partial<SectionContents> | null = null

  /** The section on screen (the first, in a two-page spread across two). */
  function current(): Partial<SectionContents> | null {
    const r = rendition()
    if (!r) return null
    const index = shownLocation(r)?.start?.index
    const all = contentsOf(r)
    return all.find((c) => c.sectionIndex === index) ?? all[0] ?? null
  }

  function load(from: Partial<SectionContents> | null): string[] {
    contents = from
    spoken = from?.document ? sentencesOf(from.document) : []
    return spoken.map((s) => s.text)
  }

  const source: SpeechSource = {
    lang: null,
    async begin() {
      const r = rendition()
      const here = current()
      const all = load(here)
      // From the first sentence that reaches the top of the page on screen.
      const startCfi = r ? shownLocation(r)?.start?.cfi : undefined
      if (!here?.range || !startCfi) return all
      let point: Range
      try {
        point = here.range(startCfi)
      } catch {
        return all
      }
      const first = spoken.findIndex(
        (s) => s.range.comparePoint(point.startContainer, point.startOffset) <= 0,
      )
      if (first > 0) {
        spoken = spoken.slice(first)
        return spoken.map((s) => s.text)
      }
      return all
    },
    async show(index) {
      const r = rendition()
      const sentence = spoken[index]
      if (!r || !contents || !sentence) return
      light(contents, sentence.range)
      const Cfi = EpubCFI()
      const shown = shownLocation(r)
      if (!Cfi || !contents.cfiFromRange || !shown?.start?.cfi) return
      let cfi: string
      try {
        cfi = contents.cfiFromRange(sentence.range)
      } catch {
        return
      }
      const comparator = new Cfi()
      const end = shown.end?.cfi ?? shown.start.cfi
      // Starts past the page on screen (or before it, after a jump): go to it.
      if (comparator.compare(cfi, end) > 0 || comparator.compare(cfi, shown.start.cfi) < 0) {
        await r.display(cfi)
      }
    },
    async advance() {
      const r = rendition()
      if (!r) return null
      if (contents) light(contents, null)
      const from = shownLocation(r)?.start?.index ?? -1
      // Page on until the next section is on screen, or the book ends.
      for (let tries = 0; tries < 400; tries++) {
        const before = shownLocation(r)?.start?.cfi
        await r.next()
        const now = shownLocation(r)
        if ((now?.start?.index ?? -1) > from) return load(current())
        if (now?.start?.cfi === before) return null
      }
      return null
    },
    clear() {
      if (contents) light(contents, null)
    },
  }

  return {
    source: () => {
      const b = book()
      source.lang = b ? bookLanguage(b) : null
      return rendition() ? source : null
    },
  }
}
