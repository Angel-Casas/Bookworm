/**
 * The page's tap zones: which part of the page a click or tap landed in.
 *
 * The outer bands turn the page; the middle is the reader's own (it shows the
 * chrome, and a double-click there still chooses a word). One definition, so
 * the view that turns pages, the readers that guard the bands against
 * multi-click selection, and the first-open hint that draws them all agree.
 */

/** How much of the page's width each turning band takes, from its edge. */
export const TURN_BAND = 0.28

export type TapZone = 'previous' | 'next' | 'middle'

/** Where a tap at `fraction` (0 = left edge, 1 = right edge) landed. */
export function tapZone(fraction: number): TapZone {
  if (!Number.isFinite(fraction)) return 'middle'
  if (fraction < TURN_BAND) return 'previous'
  if (fraction > 1 - TURN_BAND) return 'next'
  return 'middle'
}

/**
 * Whether a mouse press should be kept from choosing text.
 *
 * A double or triple click in a turning band is a reader turning pages
 * quickly, not one asking for a word or a paragraph — so the browser's
 * multi-click selection is held back there. A single press still selects
 * by dragging, and the middle keeps double-click-to-choose-a-word.
 */
export function suppressMultiClickSelection(fraction: number | null, clickCount: number): boolean {
  if (fraction === null || clickCount < 2) return false
  return tapZone(fraction) !== 'middle'
}

/**
 * Page turns made with the bands before the reader counts as having learned
 * them. Until then, every NEW book (never opened) starts with the bands
 * glowing (PageZoneHint); a book being reopened never does.
 */
export const EDGE_TURNS_LEARNED = 3

/** The stored count of edge turns, read defensively (absent or junk is 0). */
export function parseEdgeTurns(raw: string | null): number {
  const count = Number(raw)
  return Number.isInteger(count) && count > 0 ? count : 0
}

/** Whether opening this book should show where the page turns. */
export function shouldShowZoneHint(state: { firstOpen: boolean; edgeTurns: number }): boolean {
  return state.firstOpen && state.edgeTurns < EDGE_TURNS_LEARNED
}
