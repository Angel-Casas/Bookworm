/**
 * Reading aloud (FEAT-10), the parts that are only arithmetic: where the
 * sentences are, which voice to use, how fast.
 *
 * Speech is spoken a sentence at a time. That is what lets the sentence being
 * read be lit on the page, and it is also what keeps Chrome talking: one long
 * utterance is cut off after about fifteen seconds there.
 */

export interface Span {
  start: number
  end: number
}

/** Longer than this and a "sentence" is split again, at a comma or a space. */
export const MAX_SENTENCE_CHARS = 280

const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'st',
  'sr',
  'jr',
  'vs',
  'etc',
  'no',
  'fig',
  'cf',
  'mt',
  'capt',
  'col',
  'gen',
  'lt',
  'rev',
])

function endsAt(text: string, i: number): boolean {
  const mark = text[i] ?? ''
  if ('。！？'.includes(mark)) return true
  if (!'.!?…'.includes(mark)) return false
  // Closing quotes and brackets belong to the sentence they close.
  let j = i + 1
  while (j < text.length && /["'”’»)\]]/u.test(text[j]!)) j++
  if (j < text.length && !/\s/u.test(text[j]!)) return false
  if (mark !== '.') return true
  const word = /(\p{L}+)$/u.exec(text.slice(0, i))?.[1] ?? ''
  if (word.length === 1 && /\p{Lu}/u.test(word)) return false // "H. G. Wells"
  return !ABBREVIATIONS.has(word.toLowerCase())
}

/** Where a too-long sentence can be broken: after the last comma, semicolon
 *  or dash before the limit, else the last space, else at the limit. */
function breakLong(text: string, span: Span, out: Span[]): void {
  let { start } = span
  while (span.end - start > MAX_SENTENCE_CHARS) {
    const window = text.slice(start, start + MAX_SENTENCE_CHARS)
    let cut = Math.max(
      window.lastIndexOf(', '),
      window.lastIndexOf('; '),
      window.lastIndexOf(' — '),
      window.lastIndexOf('、'),
      window.lastIndexOf('，'),
    )
    if (cut < MAX_SENTENCE_CHARS / 3) cut = window.lastIndexOf(' ')
    const end = cut > 0 ? start + cut + 1 : start + MAX_SENTENCE_CHARS
    out.push({ start, end })
    start = end
  }
  out.push({ start, end: span.end })
}

/**
 * The sentences in a text, as offsets into it, trimmed of the space around
 * them. Text with nothing to say aloud (only spaces and punctuation) has no
 * sentences.
 */
export function splitSentences(text: string): Span[] {
  const raw: Span[] = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n' && text[i + 1] === '\n') {
      raw.push({ start, end: i })
      start = i + 1
    } else if (endsAt(text, i)) {
      let end = i + 1
      while (end < text.length && /["'”’»)\]]/u.test(text[end]!)) end++
      raw.push({ start, end })
      start = end
      i = end - 1
    }
  }
  raw.push({ start, end: text.length })
  const out: Span[] = []
  for (const span of raw) {
    let { start: s, end: e } = span
    while (s < e && /\s/u.test(text[s]!)) s++
    while (e > s && /\s/u.test(text[e - 1]!)) e--
    if (!/[\p{L}\p{N}]/u.test(text.slice(s, e))) continue
    breakLong(text, { start: s, end: e }, out)
  }
  return out
}

/**
 * Where an offset into the joined text of several pieces (text nodes) falls:
 * which piece, and how far into it. An offset on a boundary belongs to the
 * piece it starts, except at the very end.
 */
export function locate(
  lengths: readonly number[],
  offset: number,
): { piece: number; offset: number } {
  let before = 0
  for (let piece = 0; piece < lengths.length; piece++) {
    const length = lengths[piece]!
    if (offset < before + length || piece === lengths.length - 1) {
      return { piece, offset: Math.min(length, Math.max(0, offset - before)) }
    }
    before += length
  }
  return { piece: 0, offset: 0 }
}

export interface VoiceInfo {
  name: string
  lang: string
  localService?: boolean
  default?: boolean
}

const base = (lang: string): string => lang.toLowerCase().split(/[-_]/)[0] ?? ''

/**
 * The voice to read a book in `lang`: the reader's own choice if it speaks
 * that language; otherwise one on this device (no audio sent anywhere), the
 * browser's default first; otherwise any voice for the language. Null when
 * nothing speaks it — then the browser picks, from the utterance's `lang`.
 */
export function pickVoice(
  voices: readonly VoiceInfo[],
  lang: string,
  preferred: string | null,
): VoiceInfo | null {
  const speaks = voices.filter((voice) => base(voice.lang) === base(lang))
  const chosen = preferred ? speaks.find((voice) => voice.name === preferred) : undefined
  if (chosen) return chosen
  const local = speaks.filter((voice) => voice.localService !== false)
  return local.find((voice) => voice.default) ?? local[0] ?? speaks[0] ?? null
}

/** The voices to offer for a language, on-device ones first, by name. */
export function voicesFor(voices: readonly VoiceInfo[], lang: string): VoiceInfo[] {
  return voices
    .filter((voice) => base(voice.lang) === base(lang))
    .sort(
      (a, b) =>
        Number(b.localService !== false) - Number(a.localService !== false) ||
        a.name.localeCompare(b.name),
    )
}

/** Speeds a reader can pick. */
export const RATES = [0.8, 1, 1.2, 1.5, 1.8] as const

/** A stored speed, made safe. */
export function normaliseRate(raw: unknown): number {
  const value = Number(raw)
  return (RATES as readonly number[]).includes(value) ? value : 1
}

/**
 * What a reader can read aloud from: the page on screen onwards, a section or
 * a page at a time. EPUB lights the sentence and turns pages to follow it;
 * PDF reads its pages in turn.
 */
export interface SpeechSource {
  /** The book's language when it says, else null. */
  lang: string | null
  /** The sentences from the page on screen to the end of its section. */
  begin(): Promise<string[]>
  /** Sentence `index` is about to be spoken: light it, keep it on screen. */
  show(index: number): Promise<void>
  /** On to the next section; its sentences, or null at the end of the book. */
  advance(): Promise<string[] | null>
  /** Take the light off. */
  clear(): void
}

/**
 * A PDF page's words as a reader would say them: lines run on with a space, a
 * word broken across lines by a hyphen is joined again, and a blank line
 * between blocks stays a pause.
 */
export function pdfPageText(items: readonly { str?: string; hasEOL?: boolean }[]): string {
  let out = ''
  for (const item of items) {
    const str = item.str ?? ''
    if (item.hasEOL && /\p{L}-$/u.test(str)) out += str.slice(0, -1)
    else out += str + (item.hasEOL ? '\n' : str.length > 0 && !str.endsWith(' ') ? ' ' : '')
  }
  return out
    .split(/\n[ \t]*\n/)
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .filter((block) => block.length > 0)
    .join('\n\n')
}
