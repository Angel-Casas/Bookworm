/**
 * Least-recently-used bookkeeping, as a pure step: given the order things
 * were last used in and the one used now, the new order and what falls out.
 */
export function lruTouch<K>(
  order: readonly K[],
  used: K,
  limit: number,
): { order: K[]; evicted: K[] } {
  const next = [...order.filter((key) => key !== used), used]
  const over = Math.max(0, next.length - Math.max(1, limit))
  return { order: next.slice(over), evicted: next.slice(0, over) }
}
