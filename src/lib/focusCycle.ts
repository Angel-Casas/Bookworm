/**
 * Where Tab goes inside a dialog: on to the next control, and round from the
 * last back to the first (Shift+Tab the other way), never out to the page
 * behind it.
 *
 * `current` is the index of the focused control among the dialog's controls,
 * or -1 when focus is not on any of them (it has just opened, or focus
 * escaped): Tab then goes to the first, Shift+Tab to the last.
 */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1
  if (current < 0 || current >= count) return backwards ? count - 1 : 0
  return backwards ? (current - 1 + count) % count : (current + 1) % count
}
