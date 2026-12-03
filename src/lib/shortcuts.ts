/**
 * The keyboard shortcuts (FEAT-02): one table that both answers "what does
 * this key do here?" and draws the "?" sheet, so the sheet can never list a
 * key that does nothing or miss one that does something.
 */

export type ShortcutPlace = 'everywhere' | 'library' | 'reader'

export type ShortcutAction =
  | 'help'
  | 'findOnShelf'
  | 'searchBook'
  | 'assistant'
  | 'bookmark'
  | 'notes'
  | 'focus'
  | 'readAloud'
  | 'pageTurn'
  | 'close'

export interface Shortcut {
  /** What the sheet shows, one <kbd> each. */
  keys: readonly string[]
  /** The KeyboardEvent.key values that do it; none for keys handled elsewhere. */
  matches: readonly string[]
  action: ShortcutAction
  place: ShortcutPlace
}

export const SHORTCUTS: readonly Shortcut[] = [
  { keys: ['?'], matches: ['?'], action: 'help', place: 'everywhere' },
  { keys: ['Esc'], matches: [], action: 'close', place: 'everywhere' },
  { keys: ['/'], matches: ['/'], action: 'findOnShelf', place: 'library' },
  { keys: ['←', '→'], matches: [], action: 'pageTurn', place: 'reader' },
  { keys: ['/'], matches: ['/'], action: 'searchBook', place: 'reader' },
  { keys: ['C'], matches: ['c'], action: 'assistant', place: 'reader' },
  { keys: ['B'], matches: ['b'], action: 'bookmark', place: 'reader' },
  { keys: ['N'], matches: ['n'], action: 'notes', place: 'reader' },
  { keys: ['F'], matches: ['f'], action: 'focus', place: 'reader' },
  { keys: ['R'], matches: ['r'], action: 'readAloud', place: 'reader' },
]

export interface KeyLike {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
}

/**
 * The action a key asks for in a place, or null. A key held with Ctrl, ⌘ or
 * Alt belongs to the browser and the system (⌘F, Ctrl+B), never to us; a
 * shifted letter is not its plain letter. "?" is shifted on most layouts,
 * so it is matched by the character it produced, not the key pressed.
 */
export function shortcutFor(
  event: KeyLike,
  place: Exclude<ShortcutPlace, 'everywhere'> | null,
): ShortcutAction | null {
  if (event.ctrlKey === true || event.metaKey === true || event.altKey === true) return null
  const isLetter = /^[a-z]$/i.test(event.key)
  if (isLetter && event.shiftKey === true) return null
  const key = isLetter ? event.key.toLowerCase() : event.key
  for (const shortcut of SHORTCUTS) {
    if (shortcut.place !== 'everywhere' && shortcut.place !== place) continue
    if (shortcut.matches.includes(key)) return shortcut.action
  }
  return null
}

/** Every key a shortcut answers to — what the book's iframe hands up to the page. */
export function isShortcutKey(event: KeyLike): boolean {
  return shortcutFor(event, 'reader') !== null
}

/** The sheet's sections, in order, with only the places that have something. */
export function shortcutSections(): { place: ShortcutPlace; shortcuts: Shortcut[] }[] {
  const order: ShortcutPlace[] = ['reader', 'library', 'everywhere']
  return order
    .map((place) => ({ place, shortcuts: SHORTCUTS.filter((s) => s.place === place) }))
    .filter((section) => section.shortcuts.length > 0)
}
