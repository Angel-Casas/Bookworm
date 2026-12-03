/**
 * Translating a passage into the reader's language (FEAT-11).
 *
 * A single word already has its gloss (lib/lookup), which explains a foreign
 * word in the reader's language. A sentence or a paragraph is different: the
 * reader wants it in their own language, faithfully, and nothing else. So a
 * passage gets "Translate" in the gloss's place — but only when it does not
 * already look like the reader's language. An English reader of an English
 * book should never be offered "Translate into English".
 *
 * Books carry no language of their own, so that is judged from the passage:
 * by its script first (Cyrillic is not English, kana is Japanese), and within
 * the Latin script by its commonest small words. Pure.
 */
import type { BookInfo, ChatMessage } from '@/lib/prompt'
import { lookupTerm } from '@/lib/lookup'

/** A page and a bit: longer than this is a chapter, a job for the assistant. */
export const TRANSLATE_MAX_CHARS = 1500

export type Script = 'latin' | 'cyrillic' | 'arabic' | 'devanagari' | 'kana' | 'han' | 'other'

const SCRIPTS: [Script, RegExp][] = [
  ['kana', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['han', /\p{Script=Han}/gu],
  ['cyrillic', /\p{Script=Cyrillic}/gu],
  ['arabic', /\p{Script=Arabic}/gu],
  ['devanagari', /\p{Script=Devanagari}/gu],
  ['latin', /\p{Script=Latin}/gu],
]

/** The script most of a text's letters are in. Japanese counts as kana as soon
 *  as a little kana is mixed into its kanji: Chinese has none at all. */
export function dominantScript(text: string): Script {
  const counts = new Map<Script, number>()
  for (const [script, pattern] of SCRIPTS) counts.set(script, text.match(pattern)?.length ?? 0)
  const kana = counts.get('kana') ?? 0
  const han = counts.get('han') ?? 0
  if (kana > 0 && kana * 5 >= han) return 'kana'
  let best: Script = 'other'
  let most = 0
  for (const [script, count] of counts)
    if (script !== 'kana' && count > most) {
      best = script
      most = count
    }
  return best
}

const SCRIPT_OF: Record<string, Script> = {
  en: 'latin',
  de: 'latin',
  fr: 'latin',
  es: 'latin',
  it: 'latin',
  pt: 'latin',
  ru: 'cyrillic',
  ar: 'arabic',
  hi: 'devanagari',
  ja: 'kana',
  zh: 'han',
}

/** The commonest short words of each Latin-script language the app speaks. */
const FUNCTION_WORDS: Record<string, readonly string[]> = {
  en: [
    'the',
    'and',
    'of',
    'to',
    'a',
    'in',
    'is',
    'it',
    'that',
    'was',
    'he',
    'she',
    'with',
    'for',
    'his',
    'her',
    'not',
    'you',
    'had',
    'but',
  ],
  de: [
    'der',
    'die',
    'und',
    'das',
    'nicht',
    'ist',
    'ich',
    'zu',
    'den',
    'sie',
    'es',
    'mit',
    'dem',
    'ein',
    'eine',
    'auf',
    'war',
    'er',
    'sich',
    'auch',
  ],
  fr: [
    'le',
    'la',
    'les',
    'et',
    'de',
    'des',
    'un',
    'une',
    'est',
    'il',
    'elle',
    'que',
    'qui',
    'pas',
    'dans',
    'en',
    'du',
    'au',
    'ne',
    'se',
  ],
  es: [
    'el',
    'la',
    'los',
    'las',
    'y',
    'de',
    'que',
    'en',
    'un',
    'una',
    'es',
    'no',
    'se',
    'por',
    'con',
    'su',
    'del',
    'lo',
    'como',
    'pero',
  ],
  it: [
    'il',
    'la',
    'le',
    'e',
    'di',
    'che',
    'un',
    'una',
    'non',
    'è',
    'per',
    'in',
    'del',
    'della',
    'si',
    'lo',
    'gli',
    'con',
    'ma',
    'era',
  ],
  pt: [
    'o',
    'a',
    'os',
    'as',
    'e',
    'de',
    'que',
    'não',
    'um',
    'uma',
    'em',
    'do',
    'da',
    'se',
    'com',
    'por',
    'ele',
    'ela',
    'mas',
    'era',
  ],
}

/**
 * Whether a passage already reads as `code`. A different script settles it;
 * within the Latin script, it is `code` when its own small words are a fair
 * share of the passage AND more of it than any other language's. When in
 * doubt (too few words to tell) it says yes, and nothing is offered: a
 * missing button costs nothing, a pointless one is an invitation to pay for
 * nothing.
 */
export function looksLike(text: string, code: string): boolean {
  const script = SCRIPT_OF[code]
  if (!script) return true
  const found = dominantScript(text)
  if (found === 'other') return true
  if (found !== script) return false
  if (script !== 'latin') return true
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? []
  if (words.length < 4) return true
  const share = (lang: string): number => {
    const list = new Set(FUNCTION_WORDS[lang] ?? [])
    return words.filter((word) => list.has(word)).length / words.length
  }
  const mine = share(code)
  const best = Math.max(
    ...Object.keys(FUNCTION_WORDS)
      .filter((lang) => lang !== code)
      .map(share),
  )
  return mine >= 0.08 && mine >= best
}

/**
 * The passage to offer a translation of, or null: a selection longer than a
 * gloss handles, short enough to be a passage rather than a chapter, with
 * letters in it, and not already in the reader's language.
 */
export function translatablePassage(selection: string, readerLanguage: string): string | null {
  const text = selection.replace(/\s+/gu, ' ').trim()
  if (text.length === 0 || text.length > TRANSLATE_MAX_CHARS) return null
  if (!/\p{L}/u.test(text)) return null
  if (lookupTerm(text) !== null) return null
  if (looksLike(text, readerLanguage)) return null
  return text
}

/**
 * The request for one translation: a translator, not a commentator. No
 * history, no book text beyond the passage itself, so it costs about what the
 * passage costs, twice.
 */
export function buildTranslateMessages(
  book: BookInfo,
  passage: string,
  into: string,
): ChatMessage[] {
  const authorPart = book.author ? ` by ${book.author}` : ''
  const system = [
    `You translate passages from the book "${book.title}"${authorPart} for a reader who is reading it now.`,
    `Translate the passage into ${into}: faithfully, in natural ${into}, keeping its tone, its paragraphing and the names as they are.`,
    'Reply with the translation only — no preamble, no notes, no quotation marks around it, no markdown.',
    `If the passage is already in ${into}, say so in one short line in ${into} instead.`,
  ].join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: passage },
  ]
}

const LANGUAGE_OF_SCRIPT: Partial<Record<Script, string>> = {
  cyrillic: 'ru',
  arabic: 'ar',
  devanagari: 'hi',
  kana: 'ja',
  han: 'zh',
}

/**
 * The language a longer text is most likely in, among the app's own, or null
 * when it cannot tell — for an imported text file's `dc:language` (FEAT-06).
 * Stricter than `looksLike`: here a wrong answer is written into the book.
 */
export function guessTextLanguage(text: string): string | null {
  const script = dominantScript(text)
  if (script !== 'latin') return LANGUAGE_OF_SCRIPT[script] ?? null
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? []
  if (words.length < 20) return null
  let best: string | null = null
  let bestShare = 0
  for (const [code, list] of Object.entries(FUNCTION_WORDS)) {
    const set = new Set(list)
    const share = words.filter((word) => set.has(word)).length / words.length
    if (share > bestShare) {
      best = code
      bestShare = share
    }
  }
  return bestShare >= 0.1 ? best : null
}
