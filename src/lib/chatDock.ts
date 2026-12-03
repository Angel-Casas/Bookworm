/**
 * Where the assistant opens when the reader has never said.
 *
 * Under the book, a drawer shares the screen's HEIGHT with the page — and on a
 * laptop (1440×900) that left the conversation two lines tall once the
 * composer, the openings and the scope row had taken theirs. Beside the book,
 * a column takes WIDTH, which a landscape screen has to spare, and the
 * conversation gets the full height. So a wide, landscape window opens it at
 * the side; phones, tablets and narrow windows keep the drawer. Once the
 * reader picks a dock themselves, that choice wins (stores/ui).
 */

export type ChatDock = 'drawer' | 'side'

/** Narrower than this, a column would squeeze the book's page. */
export const SIDE_DOCK_MIN_WIDTH = 1200
/** Width over height; below this the screen has no width to spare. */
export const SIDE_DOCK_MIN_ASPECT = 1.4

export function autoDock(viewport: { width: number; height: number }): ChatDock {
  if (!(viewport.width > 0) || !(viewport.height > 0)) return 'drawer'
  return viewport.width >= SIDE_DOCK_MIN_WIDTH &&
    viewport.width / viewport.height >= SIDE_DOCK_MIN_ASPECT
    ? 'side'
    : 'drawer'
}

/** The share of the reader (percent) the assistant takes until it is dragged. */
export const CHAT_SIZE_DEFAULT = 44

/**
 * A phone's drawer needs more. Its header, openings, scope row and composer
 * are as tall on a phone as anywhere, and at 44% of an 844px screen they took
 * all of it: an answer arrived into a conversation 12px high.
 */
export const CHAT_SIZE_DEFAULT_NARROW = 62
/** Narrower than this is a phone held upright. */
export const NARROW_WIDTH = 600

export function defaultChatSize(dock: ChatDock, viewport: { width: number }): number {
  return dock === 'drawer' && viewport.width > 0 && viewport.width < NARROW_WIDTH
    ? CHAT_SIZE_DEFAULT_NARROW
    : CHAT_SIZE_DEFAULT
}
