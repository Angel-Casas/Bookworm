/**
 * Elements a book has parked off the page.
 *
 * A common way to hide text visually while keeping it for screen readers is
 * to position it far outside the page: Standard Ebooks does it to the
 * headings of its titlepage, imprint and colophon
 * (`position: absolute; left: -999em`). In a browser that costs nothing. In
 * epub.js it is fatal: the paginated view measures the section by the extent
 * of its content, the parked heading at −24,000px counts, the section is laid
 * out 25,000px wide, and "next page" scrolls into blank columns forever.
 *
 * Such an element is recognised from its computed style alone — positioned,
 * and offset by more than a whole page — so the reader can fold it into a
 * one-pixel box inside the page instead, which hides it just as well and
 * leaves it where a screen reader will still find it.
 */

/** The computed values that decide it, as `getComputedStyle` reports them. */
export interface PositionedStyle {
  position: string
  left: string
  right: string
  top: string
}

export function isParkedOffPage(
  style: PositionedStyle,
  page: { width: number; height: number },
): boolean {
  if (style.position !== 'absolute' && style.position !== 'fixed') return false
  const beyond = (value: string, span: number): boolean => {
    const offset = Number.parseFloat(value)
    return Number.isFinite(offset) && span > 0 && offset <= -span
  }
  return (
    beyond(style.left, page.width) ||
    beyond(style.right, page.width) ||
    beyond(style.top, page.height)
  )
}

/**
 * The style that keeps a parked element hidden without moving it out of the
 * page: the usual "visually hidden" box, left at its STATIC position — where
 * it would have stood in the text. Not `left: 0`: that is the page's padding
 * edge, outside the text, and widening the content by even the padding was
 * enough to push the imprint onto a second, blank spread.
 */
export const TUCKED_STYLE: Readonly<Record<string, string>> = {
  position: 'absolute',
  left: 'auto',
  right: 'auto',
  top: 'auto',
  bottom: 'auto',
  width: '1px',
  height: '1px',
  margin: '0',
  padding: '0',
  overflow: 'hidden',
  'clip-path': 'inset(50%)',
  'white-space': 'nowrap',
}
