/**
 * Taking books off the shelf, and putting them back exactly where they stood.
 *
 * One book or several go the same way: each remembers the place it held in the
 * list it left, so an Undo can slot them back in. Putting back goes in
 * ascending order of those places — each insert then lands in a list that
 * already holds everything that stood before it, so the original order comes
 * back whole even when the books were not next to each other.
 */

/** A book taken out of a list, and the place it held there. */
export interface TakenOut<T> {
  item: T
  index: number
}

/**
 * Split `items` into what stays and what goes. Ids that are not in the list
 * are ignored; the taken-out items come back in their original order.
 */
export function takeOut<T extends { id: string }>(
  items: readonly T[],
  ids: Iterable<string>,
): { kept: T[]; taken: TakenOut<T>[] } {
  const wanted = new Set(ids)
  const kept: T[] = []
  const taken: TakenOut<T>[] = []
  items.forEach((item, index) => {
    if (wanted.has(item.id)) taken.push({ item, index })
    else kept.push(item)
  })
  return { kept, taken }
}

/**
 * Put taken-out items back into `items` at the places they held. An item whose
 * id is already in the list is not added twice; a place past the end lands at
 * the end.
 */
export function putBack<T extends { id: string }>(
  items: readonly T[],
  taken: readonly TakenOut<T>[],
): T[] {
  const next = [...items]
  const present = new Set(items.map((item) => item.id))
  const inOrder = [...taken].sort((a, b) => a.index - b.index)
  for (const { item, index } of inOrder) {
    if (present.has(item.id)) continue
    next.splice(Math.min(index, next.length), 0, item)
    present.add(item.id)
  }
  return next
}
