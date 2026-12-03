/**
 * Which openings to offer, from where the reader is (§F of the pre-launch
 * review). Pure.
 *
 * The panel used to offer the same five buttons whatever was happening: the
 * first page of a novel and its last chapter got "Make a summary" alike. A
 * reader's question is predictable from a few facts the app already has — how
 * far in they are, whether they have just finished a chapter, whether they have
 * been away, what they have selected — so the buttons follow those. Genre is
 * deliberately not one of them: it would be a guess, and a wrong guess offers
 * "What's the author arguing?" about a ghost story.
 */
import { OPENINGS, type Opening } from './prompt'

/** Openings beyond the original five, each for a particular moment. */
export const MORE_OPENINGS: readonly Opening[] = [
  {
    id: 'meaning',
    labelKey: 'opening.meaning',
    question:
      'What does the highlighted word or phrase mean here, in this sentence of this book? Give the sense it has in context in a line or two, and note anything about its period or connotation worth knowing.',
    scope: 'keep',
    needsSelection: true,
  },
  {
    id: 'plain',
    labelKey: 'opening.plain',
    question:
      'Say the highlighted passage again in plain, modern words, keeping its meaning: a short paraphrase, then one line on anything the plain version loses.',
    scope: 'keep',
    needsSelection: true,
  },
  {
    id: 'scene',
    labelKey: 'opening.scene',
    question:
      'Set the scene from the reference material only: who we have met, where and when we are, and the tone so far. Five lines or fewer. Do not guess at what comes later.',
    scope: 'section',
  },
  {
    id: 'notice',
    labelKey: 'opening.notice',
    question:
      'What is worth noticing in the reference material — a theme, a motif, a turn in a character, a line worth remembering (quote it)? Three short points, using only the reference material.',
    scope: 'section',
  },
  {
    id: 'threads',
    labelKey: 'opening.threads',
    question:
      'Which questions and threads are still open in the reference material? List them briefly, without predicting how they resolve and without hinting at anything later in the book.',
    scope: 'book-so-far',
  },
  {
    id: 'words',
    labelKey: 'opening.words',
    question:
      'From the reference material, pick up to six words, names or terms a reader might not know — old, technical, foreign, or used in an old sense. For each, one line on what it means here. Use only the reference material.',
    scope: 'section',
  },
  {
    id: 'context',
    labelKey: 'opening.context',
    question:
      'What background would help me read the reference material — the history, places, customs, ideas or other works it takes for granted? Four short points. Say nothing about what happens later in the book.',
    scope: 'section',
  },
  {
    id: 'ponder',
    labelKey: 'opening.ponder',
    question:
      'Give me three open questions to think about after reading the reference material — the kind a good reading group would discuss. Questions only, no answers, and nothing from later in the book.',
    scope: 'section',
  },
  {
    id: 'timeline',
    labelKey: 'opening.timeline',
    question:
      'List the main events of the reference material in the order they happen, one short line each, eight at most. Use only the reference material; mention nothing from later in the book.',
    scope: 'book-so-far',
  },
  {
    id: 'overall',
    labelKey: 'opening.overall',
    question:
      'I have finished the book. What does it add up to? Its central concerns, how the ending answers the beginning, and one thing worth rereading it for — a short paragraph, then three points.',
    scope: 'whole-book',
  },
] as const

/** Every opening there is, for finding the one a stored turn came from. */
export const ALL_OPENINGS: readonly Opening[] = [...OPENINGS, ...MORE_OPENINGS]

export function openingById(id: string | undefined): Opening | undefined {
  return ALL_OPENINGS.find((opening) => opening.id === id)
}

export interface OpeningContext {
  /** How far through the book, 0–1; null when not yet counted. */
  progress: number | null
  /** How far through the current chapter, 0–1; null when unknown (a PDF page). */
  sectionProgress: number | null
  /** The text the reader has selected, if any. */
  selection: string | null
  /** False for a scanned PDF: there is nothing for the assistant to read. */
  hasText: boolean
  finished: boolean
  /** Days since the reader last had this book open; null on a first visit. */
  daysAway: number | null
}

/** Long enough away that "Where was I?" is the first thing they want. */
export const AWAY_DAYS = 7
/** "Opening pages" and "late in the book", as fractions of it. */
export const EARLY = 0.05
export const LATE = 0.75
/** Through this much of a chapter counts as having finished it. */
export const CHAPTER_DONE = 0.95

/** Days between two moments, for `daysAway`; null when there was no visit. */
export function daysBetween(previous: number | null | undefined, now: number): number | null {
  if (previous == null) return null
  return Math.max(0, (now - previous) / (24 * 60 * 60 * 1000))
}

/**
 * Whether to greet a returning reader with "Remind me where I was" above the
 * page (FEAT-01): the same moment the assistant leads with its recap — away a
 * week or more, past the opening pages, not finished, a book with text.
 * Nothing is sent until they press it.
 */
export function offerReturnRecap(
  context: Pick<OpeningContext, 'daysAway' | 'progress' | 'finished' | 'hasText'>,
): boolean {
  return (
    context.hasText &&
    !context.finished &&
    context.daysAway !== null &&
    context.daysAway >= AWAY_DAYS &&
    (context.progress ?? 0) > EARLY
  )
}

/**
 * "12 days ago", "3 weeks ago", "4 months ago", in the reader's language.
 * Weeks from a fortnight, months from two of them: "45 days ago" is a number
 * to work out, "6 weeks ago" is a length of time.
 */
export function awayPhrase(days: number, locale: string): string {
  const whole = Math.max(1, Math.floor(days))
  const [amount, unit]: [number, Intl.RelativeTimeFormatUnit] =
    whole >= 60
      ? [Math.round(whole / 30), 'month']
      : whole >= 14
        ? [Math.round(whole / 7), 'week']
        : [whole, 'day']
  try {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-amount, unit)
  } catch {
    return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-amount, unit)
  }
}

/**
 * A single word (or a short run of characters in a script without spaces) is
 * asked about as a word; anything longer is a passage.
 */
export function isWordSelection(selection: string): boolean {
  const text = selection.trim()
  if (text.length === 0) return false
  if (/\s/.test(text)) return false
  return text.length <= 40
}

/**
 * The openings for this moment, most useful first, at most `max`. The quiz and
 * the flashcards are kept where they fit, at the end: each is set up in a
 * sheet before anything is sent, so they cost nothing to offer.
 */
export function chooseOpenings(context: OpeningContext, max = 6): Opening[] {
  if (!context.hasText) return []
  const ids: string[] = []

  // A selection is the clearest statement of what the reader wants to ask.
  if (context.selection && context.selection.trim().length > 0) {
    ids.push(
      ...(isWordSelection(context.selection) ? ['meaning', 'explain'] : ['explain', 'plain']),
    )
  }

  const progress = context.progress ?? 0
  // Same rule as the card above the page, so the two always agree.
  if (offerReturnRecap(context)) ids.push('recap')

  // Most useful first: a narrow screen shows only the first few.
  if (context.finished) {
    ids.push('overall', 'who', 'ponder', 'notice', 'timeline')
  } else if (context.sectionProgress !== null && context.sectionProgress >= CHAPTER_DONE) {
    ids.push('summary', 'notice', 'ponder', 'words', 'who')
  } else if (progress <= EARLY) {
    ids.push('scene', 'who', 'context', 'words', 'ponder')
  } else if (progress >= LATE) {
    ids.push('threads', 'recap', 'who', 'timeline', 'notice')
  } else {
    ids.push('recap', 'summary', 'who', 'context', 'words')
  }

  const kept = ['quiz', 'cards']
  const unique = [...new Set(ids)].filter((id) => !kept.includes(id))
  const chosen = [...unique.slice(0, Math.max(0, max - kept.length)), ...kept].slice(0, max)
  return chosen.map((id) => openingById(id)).filter((opening): opening is Opening => !!opening)
}
