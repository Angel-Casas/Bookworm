/**
 * Finding a quoted passage in the text of a page. Pure.
 *
 * A quiz names the sentence each answer rests on, "verbatim" — but a model's
 * verbatim is not always the book's: straight quotes for curly, a dash for an
 * em dash, a word dropped or changed in the middle, a sentence trimmed. So
 * both sides are folded (case, accents, punctuation and spacing ignored) and
 * the quote is found whole if it can be; failing that, by its first and last
 * few words; failing that, by either end. Nothing is sent anywhere: the
 * passage is found on the device, so lighting it costs nothing.
 */

export interface Folded {
  /** Letters and digits, lower-cased, words separated by single spaces. */
  text: string
  /** For each folded character, the index of the character it came from. */
  map: number[]
}

export function fold(source: string): Folded {
  let text = ''
  const map: number[] = []
  let gap = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (c === '­') continue // a soft hyphen is inside a word
    const plain = c.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    if (/^[\p{L}\p{N}]+$/u.test(plain)) {
      if (gap && text.length > 0) {
        text += ' '
        map.push(i)
      }
      gap = false
      for (const ch of plain) {
        text += ch
        map.push(i)
      }
    } else {
      gap = true
    }
  }
  return { text, map }
}

export interface Span {
  start: number
  /** Exclusive. */
  end: number
}

/** Where the quote is in the text (indices into the original text), or null. */
export function findQuote(text: string, quote: string): Span | null {
  const needle = fold(quote).text
  if (needle.length < 4) return null
  const hay = fold(text)
  const back = (start: number, end: number): Span => ({
    start: hay.map[start]!,
    end: hay.map[Math.min(end, hay.map.length) - 1]! + 1,
  })

  const whole = hay.text.indexOf(needle)
  if (whole !== -1) return back(whole, whole + needle.length)

  const words = needle.split(' ')
  if (words.length < 4) return null
  const k = Math.min(6, Math.max(3, Math.floor(words.length / 3)))
  const head = words.slice(0, k).join(' ')
  const tail = words.slice(-k).join(' ')
  const reach = Math.ceil(needle.length * 1.5) + 40

  // Both ends, the tail after the head and not too far from it.
  let fromHead = -1
  for (let at = hay.text.indexOf(head); at !== -1; at = hay.text.indexOf(head, at + 1)) {
    if (fromHead === -1) fromHead = at
    const end = hay.text.indexOf(tail, at + head.length)
    if (end !== -1 && end + tail.length - at <= reach) return back(at, end + tail.length)
  }
  // One end: as much of the passage as the quote is long.
  if (fromHead !== -1) return back(fromHead, Math.min(hay.text.length, fromHead + needle.length))
  const atTail = hay.text.indexOf(tail)
  if (atTail !== -1)
    return back(Math.max(0, atTail + tail.length - needle.length), atTail + tail.length)
  return null
}

/** Words too common to say which sentence a claim is about. */
const COMMON = new Set(
  'that this with from have were been their there they them what when which while would could should about into than then also only more most other some such very just over even each those these where after before because through being does said like will upon your shall must much many'.split(
    ' ',
  ),
)

function contentWords(folded: string): string[] {
  return folded.split(' ').filter((word) => word.length >= 4 && !COMMON.has(word))
}

/**
 * The sentence in the text a claim most likely rests on, when no words were
 * quoted: the one sharing the most of the claim's telling words, rarer words
 * counting for more. A paraphrase shares names, places and the odd word
 * ("Cynetha", "proscriptions") with its source. Null when no sentence shares
 * enough to be more than a guess — then the reader goes to the section, as
 * before, rather than to a wrong line.
 */
export function findClaim(text: string, claim: string): Span | null {
  const wanted = new Set(contentWords(fold(claim).text))
  if (wanted.size < 3) return null
  const sentences: { span: Span; words: Set<string> }[] = []
  for (const match of text.matchAll(/[^.!?…]+[.!?…]*["”’)]*/g)) {
    const start = match.index ?? 0
    const words = new Set(contentWords(fold(match[0]).text))
    if (words.size > 0) sentences.push({ span: { start, end: start + match[0].length }, words })
  }
  const spread = new Map<string, number>()
  for (const { words } of sentences)
    for (const word of words) spread.set(word, (spread.get(word) ?? 0) + 1)
  let best: { span: Span; score: number; shared: number } | null = null
  for (const sentence of sentences) {
    let score = 0
    let shared = 0
    for (const word of wanted) {
      if (!sentence.words.has(word)) continue
      shared++
      score += Math.log(1 + sentences.length / (spread.get(word) ?? 1))
    }
    if (!best || score > best.score) best = { span: sentence.span, score, shared }
  }
  if (!best || best.shared < 3 || best.shared < wanted.size * 0.3) return null
  // Without the spaces around it.
  const raw = text.slice(best.span.start, best.span.end)
  const lead = raw.length - raw.trimStart().length
  return { start: best.span.start + lead, end: best.span.start + raw.trimEnd().length }
}
