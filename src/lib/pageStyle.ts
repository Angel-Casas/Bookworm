/**
 * The stylesheet the reader lays over a book's page (pure; the reader injects
 * it into each EPUB view).
 *
 * Two independent choices meet here. The PAGE — paper or night — is always
 * Bookworm's: a warm paper and a warm coal, never a clinical #fff (DES-06). The
 * TYPE is the reader's choice: Bookworm's own setting (a Garamond, an open
 * line, hyphenation — DES-05), a plain sans, or the book's own, exactly as its
 * publisher styled it.
 */
import { NIGHT_BG, NIGHT_INK, NIGHT_LINK } from './nightPage'

/** The day page. Mirrored as --paper-light / --ink-on-paper in assets/main.css. */
export const PAPER = '#f7f1e3'
export const PAPER_INK = '#2a2118'
/** A link's underline on paper: the shelf's gold, darkened to read on cream. */
export const PAPER_LINK_LINE = 'rgba(138, 95, 24, 0.6)'

export type PageTheme = 'light' | 'dark'
export type PageFont = 'book' | 'serif' | 'sans'

/** The faces each choice asks for; the serif is shipped with the app. */
export const PAGE_FONT_STACKS: Record<Exclude<PageFont, 'book'>, string> = {
  serif: "'EB Garamond', Georgia, 'Iowan Old Style', serif",
  sans: "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
}

/**
 * Garamond is drawn small on its body — a short x-height — so at the same
 * nominal size it reads a size smaller than Georgia. Set a step larger, the
 * reader's 100% looks like everyone else's 100%.
 */
export const SERIF_SIZE_FACTOR = 1.125

/** How open the lines are when the type is Bookworm's. */
export const READING_LINE_HEIGHT = 1.55

export interface PageStyleOptions {
  theme: PageTheme
  font: PageFont
  /** The reader's size, as a percentage of the book's (100 = as set). */
  sizePercent: number
  /** @font-face rules for the serif, prepended when it is chosen. */
  serifFaces?: string
}

/** Every tag a publisher is likely to have given a face of its own. */
const TEXT_TAGS = 'body, p, div, span, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dt, dd'

export function pageCss(options: PageStyleOptions): string {
  const parts: string[] = []
  const ours = options.font !== 'book'

  if (options.font === 'serif' && options.serifFaces) parts.push(options.serifFaces)

  // The page itself: its ground and default ink, and nothing else. Never
  // `color: inherit` for a list of tags — inherit means "my parent's", so a tag
  // the list forgot hands the publisher's black down to its children, black on
  // coal. And `a[href]`, not `a`: an `<a id="note4">` is a landing place, often
  // left unclosed, and colouring bare `a` once painted half a chapter gold.
  if (options.theme === 'dark') {
    parts.push(`html, body { background: ${NIGHT_BG} !important; color: ${NIGHT_INK} !important; }
a[href] { color: ${NIGHT_LINK} !important; }
a[href]:visited { color: #d1921e !important; }`)
  } else {
    // The ink is the page's default only — not !important — so a publisher's
    // deliberate colour (a red rubric, a grey aside) is kept on paper.
    parts.push(`html, body { background: ${PAPER} !important; color: ${PAPER_INK}; }`)
  }

  // Size. html only: on html AND body it would compound (120% → 144%).
  const factor = options.font === 'serif' ? SERIF_SIZE_FACTOR : 1
  const size = Math.round(options.sizePercent * factor * 100) / 100
  if (size !== 100) parts.push(`html { font-size: ${size}% !important; }`)

  if (ours) {
    parts.push(`${TEXT_TAGS} { font-family: ${PAGE_FONT_STACKS[options.font as 'serif' | 'sans']} !important; }
body {
  line-height: ${READING_LINE_HEIGHT} !important;
  -webkit-hyphens: auto;
  hyphens: auto;
  hanging-punctuation: first;
  font-kerning: normal;
  font-variant-ligatures: common-ligatures;
  text-rendering: optimizeLegibility;
}
p, li, dd, blockquote { line-height: inherit !important; }`)
    // Links read as text with a gold thread under them, not browser blue. On
    // the night page the links are already gold, and stay so.
    if (options.theme === 'light') {
      parts.push(`a[href] {
  color: inherit !important;
  text-decoration: underline !important;
  text-decoration-color: ${PAPER_LINK_LINE} !important;
  text-decoration-thickness: 1px;
  text-underline-offset: 0.18em;
}`)
    }
  }
  return parts.join('\n')
}

/**
 * Make a stylesheet's root-relative `url(/…)` absolute. A book's page is a
 * framed document of its own whose address is not the app's, so `/assets/…`
 * would be looked for in the wrong place.
 */
export function absoluteUrls(css: string, origin: string): string {
  return css.replace(/url\((['"]?)\//g, `url($1${origin}/`)
}
