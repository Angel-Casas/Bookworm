/**
 * What Bookworm does to the pages epub.js lays out, inside their iframes:
 * the reader's stylesheet and the night page, Standard Ebooks' parked
 * headings, and the paragraph a selection was made in. DOM work on a book's
 * own documents — moved out of EpubReader so that component is about the
 * rendition, not about every element of every page (ARC, §D).
 */
import {
  isPaperish,
  needsNightInk,
  parseColor,
  NIGHT_BG,
  NIGHT_INK,
  NIGHT_LINK,
} from '@/lib/nightPage'
import { TUCKED_STYLE, isParkedOffPage } from '@/lib/parked'
import type { SectionContents } from '@/services/epubInternals'

/**
 * Night page for the EPUB iframes. epub.js's themes.select() layers the new
 * theme's rules without reliably removing the old ones (caught by the probe:
 * switching back to light kept the coal page), so a <style> tag is injected
 * into and removed from each view's document directly instead.
 */
const PAGE_THEME_STYLE_ID = 'bw-page-theme'
// The page's ground, its default ink and its type are built in lib/pageStyle
// (pageCss). Only what the page itself owns is set there; anything the
// publisher coloured explicitly is judged one element at a time by
// `repaintUnreadable` below, and kept unless it cannot be read.

/** Marks an element this pass has repainted, so it can be put back exactly. */
const NIGHT_INK_MARK = 'data-bw-night-ink'
const NIGHT_BG_MARK = 'data-bw-night-bg'

/**
 * The ground this element will actually be read against.
 *
 * Walks up until something paints, because `background-color` does not
 * inherit: an element's own is `transparent` far more often than not, and what
 * the reader sees behind it is whichever ancestor last drew. Anything this pass
 * has already cleared is skipped — it is showing the night page now.
 */
function groundBehind(element: Element, view: Window): string {
  let node: Element | null = element
  while (node !== null) {
    if (!node.hasAttribute(NIGHT_BG_MARK)) {
      const painted = view.getComputedStyle(node).backgroundColor
      const colour = parseColor(painted)
      if (colour !== null && colour.a > 0) return painted
    }
    node = node.parentElement
  }
  return NIGHT_BG
}

/**
 * Repaint only what the night page has made unreadable.
 *
 * Every element is asked one question — can the ink it ended up with be read on
 * the ground behind it — and left alone unless the answer is no. A publisher's
 * grey aside stays a grey aside; their black body text becomes the page's ink.
 *
 * Paper-white panels go first, and for the same reason: a pale box drawn behind
 * a sidebar is a white slab on a dark page, and dropping it lets the coal show
 * through. Dropping it BEFORE measuring also matters — the text on top of it is
 * then judged against the night, which is what it will really be sitting on.
 *
 * Inline styles, tracked by attribute, so switching back to the day page puts
 * the book exactly as its publisher wrote it.
 */
export function repaintUnreadable(doc: Document, dark: boolean): void {
  const marked = Array.from(
    doc.querySelectorAll<HTMLElement>(`[${NIGHT_INK_MARK}], [${NIGHT_BG_MARK}]`),
  )
  for (const element of marked) {
    element.style.removeProperty('color')
    element.style.removeProperty('background-color')
    element.removeAttribute(NIGHT_INK_MARK)
    element.removeAttribute(NIGHT_BG_MARK)
  }
  if (!dark) return
  const view = doc.defaultView
  if (view === null) return

  const elements = Array.from(doc.body?.querySelectorAll('*') ?? [])
  for (const element of elements) {
    if (!(element instanceof view.HTMLElement)) continue
    if (isPaperish(view.getComputedStyle(element).backgroundColor)) {
      element.style.setProperty('background-color', 'transparent', 'important')
      element.setAttribute(NIGHT_BG_MARK, '')
    }
  }
  for (const element of elements) {
    if (!(element instanceof view.HTMLElement)) continue
    const ink = view.getComputedStyle(element).color
    if (!needsNightInk(ink, groundBehind(element, view))) continue
    // Nothing is exempt, links least of all.
    //
    // Twice this pass excused anchors to the stylesheet, and twice the
    // stylesheet could not deliver. `a[href]` is specificity (0,1,1), and a
    // publisher's `div.toc a.entry { color: #000 !important }` is (0,2,2) — so
    // the rule that was supposed to make links readable simply lost, and the
    // pass had been told not to check. The attempt before that skipped the
    // anchor's whole subtree, where a coloured child never inherits the
    // anchor's colour in the first place.
    //
    // An inline declaration marked !important sits at the top of the cascade,
    // above any stylesheet however specific. Measuring every element and
    // writing the answer inline is the only form of this that cannot be
    // out-argued — which, for a rule whose whole job is that text can be read,
    // is the only form worth having. Inside a link the answer is the LINK's
    // colour, so a repaint never turns part of a link into prose.
    const readable = element.closest('a[href]') === null ? NIGHT_INK : NIGHT_LINK
    element.style.setProperty('color', readable, 'important')
    element.setAttribute(NIGHT_INK_MARK, '')
  }
}

/**
 * Dress one rendered section: the reader's stylesheet (built in lib/pageStyle),
 * replacing the last one, then the night-page pass over what it computes to.
 */
export function dressPage(doc: Document, css: string, dark: boolean): void {
  doc.getElementById(PAGE_THEME_STYLE_ID)?.remove()
  if (css.length > 0) {
    const style = doc.createElement('style')
    style.id = PAGE_THEME_STYLE_ID
    style.textContent = css
    doc.head.appendChild(style)
  }
  // After the stylesheet, never before: the pass measures what the element
  // ACTUALLY computes to, and the page's own rules are part of that.
  repaintUnreadable(doc, dark)
}

/**
 * Fold back inside the page anything the book parked far outside it.
 *
 * Standard Ebooks hides the headings of its titlepage, imprint and colophon at
 * `left: -999em`. epub.js sizes a section by the extent of its content, so
 * that one heading made the imprint 25,000px wide and Next scrolled into blank
 * columns — the reader was stuck on page 2 of the most popular free editions
 * there are (see lib/parked). The element is given the usual visually-hidden
 * box instead, inside the page, and the section is measured again.
 *
 * Measured against the PANE, not the section's window: by the time this runs
 * the section has already been laid out at its inflated width.
 */
export function tuckParked(
  contents: SectionContents,
  page: { width: number; height: number },
): void {
  const body = contents.document.body
  if (!body) return
  let tucked = 0
  for (const element of body.querySelectorAll<HTMLElement>('*')) {
    const style = contents.window.getComputedStyle(element)
    if (!isParkedOffPage(style, page)) continue
    for (const [property, value] of Object.entries(TUCKED_STYLE)) {
      element.style.setProperty(property, value, 'important')
    }
    tucked += 1
  }
  if (tucked > 0) contents.resizeCheck?.()
}

/**
 * The block of prose a selection was made in — the paragraph, list item or
 * cell, not the whole chapter. It is the context a single word needs to be
 * glossed, and it comes from inside the iframe because that is where the
 * book's own document lives.
 */
const BLOCK_TAGS = 'p,li,blockquote,dd,dt,td,th,h1,h2,h3,h4,h5,h6,section,div,body'
const MAX_CONTEXT_CHARS = 1200

export function blockTextAround(selection: Selection | null): string {
  const node = selection?.anchorNode ?? null
  if (!node) return ''
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
  const block = element?.closest?.(BLOCK_TAGS) ?? element
  const text = block?.textContent ?? ''
  if (text.length <= MAX_CONTEXT_CHARS) return text
  // A chapter wrapped in a single <div> would otherwise hand over the whole
  // chapter. Trim it AROUND the selected words rather than from the front —
  // a window that does not contain the word is worse than no window at all.
  const at = text.indexOf(selection?.toString() ?? '')
  const from = at === -1 ? 0 : Math.max(0, at - MAX_CONTEXT_CHARS / 2)
  return text.slice(from, from + MAX_CONTEXT_CHARS)
}
