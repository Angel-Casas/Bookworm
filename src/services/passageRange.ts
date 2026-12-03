/**
 * A quoted passage as a DOM range: the text under `root` read in order, the
 * quote found in it (lib/passageFind), and the match mapped back to the text
 * nodes it covers. Text in different blocks is kept apart by a space, so a
 * heading's last word and the paragraph's first do not run together.
 */
import { findClaim, findQuote } from '@/lib/passageFind'

const BLOCKS = 'p,div,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,dd,dt,section,article,pre,figcaption'

/**
 * The range of `quote` under `root`; failing that (or with no quote), of the
 * sentence that best matches `claim`.
 */
export function rangeForQuote(root: Element, quote: string, claim?: string): Range | null {
  const doc = root.ownerDocument
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: { node: Text; start: number }[] = []
  let text = ''
  let lastBlock: Element | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? ''
    if (value.length === 0) continue
    const block = node.parentElement?.closest(BLOCKS) ?? null
    if (text.length > 0 && block !== lastBlock) text += ' '
    lastBlock = block
    nodes.push({ node: node as Text, start: text.length })
    text += value
  }
  const span = (quote ? findQuote(text, quote) : null) ?? (claim ? findClaim(text, claim) : null)
  if (!span) return null

  // The node holding an index (a separator snaps forward to the next node).
  const at = (index: number, end: boolean): { node: Text; offset: number } | null => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const entry = nodes[i]!
      const length = entry.node.nodeValue!.length
      if (index > entry.start || (!end && index === entry.start)) {
        if (index - entry.start <= length) return { node: entry.node, offset: index - entry.start }
        // In the separator after this node.
        const next = nodes[i + 1]
        return end
          ? { node: entry.node, offset: length }
          : next
            ? { node: next.node, offset: 0 }
            : null
      }
    }
    return nodes[0] ? { node: nodes[0].node, offset: 0 } : null
  }
  const from = at(span.start, false)
  const to = at(span.end, true)
  if (!from || !to) return null
  const range = doc.createRange()
  try {
    range.setStart(from.node, from.offset)
    range.setEnd(to.node, to.offset)
  } catch {
    return null
  }
  return range.collapsed ? null : range
}
