/**
 * Flashcards: setting up a deck, asking for one, and reading it. Pure.
 *
 * A quiz is a sitting; flashcards are for keeping. The reader asks for a set
 * of cards over a chapter, everything read so far or the whole book — about
 * what happens, the people, the words, the ideas — and the model writes them
 * once, as data, the way it writes a quiz (lib/quiz). The reader looks them
 * over, keeps the ones worth keeping, and from then on they come back on the
 * spaced-repetition schedule (lib/srs) with nothing more asked of the model.
 *
 * Each card remembers the passage it rests on, so the back of a card can open
 * the book there.
 */
import { jsonValues } from './looseJson'
import {
  FOCUS_INSTRUCTION,
  QUIZ_FOCUSES,
  QUIZ_SCOPES,
  toggleFocus,
  type QuizFocus,
  type QuizScope,
} from './quiz'
import { newSchedule, readSchedule, type Schedule } from './srs'

export interface CardsSetup {
  count: number
  scope: QuizScope
  /** What the cards are about; at least one. */
  focus: QuizFocus[]
  /** Anything else the reader wants, in their own words. */
  note: string
}

export const CARDS_COUNT_MIN = 1
export const CARDS_COUNT_MAX = 30
export const CARDS_COUNTS: readonly number[] = [5, 10, 20] as const
export const CARDS_NOTE_MAX = 300
/** Generous, so a model's long card is kept rather than cut — never a page. */
const FRONT_MAX = 400
const BACK_MAX = 800

export const DEFAULT_CARDS_SETUP: CardsSetup = {
  count: 10,
  scope: 'section',
  focus: ['events', 'characters', 'words'],
  note: '',
}

export { toggleFocus }

/** A card as it is written by the model, before it is kept. */
export interface CardDraft {
  front: string
  back: string
  /** The reference label it rests on, for turning back to it. */
  source: string | null
  quote: string | null
}

/** A card kept with a book, on its schedule. */
export interface Flashcard {
  id: string
  bookId: string
  front: string
  back: string
  quote: string | null
  /** Where in the book it rests: a CFI or a PDF page, when known. */
  position: string | null
  /** "Chapter IV", for the card's corner. */
  place: string | null
  createdAt: number
  schedule: Schedule
}

export function clampCardsCount(count: number): number {
  if (!Number.isFinite(count)) return DEFAULT_CARDS_SETUP.count
  return Math.min(CARDS_COUNT_MAX, Math.max(CARDS_COUNT_MIN, Math.round(count)))
}

/** Read a setup back from storage, taking only what is valid. */
export function normalizeCardsSetup(value: unknown): CardsSetup {
  const raw = (value ?? {}) as Partial<CardsSetup>
  const focus = Array.isArray(raw.focus)
    ? [...new Set(raw.focus.filter((id): id is QuizFocus => QUIZ_FOCUSES.some((f) => f.id === id)))]
    : []
  return {
    count: clampCardsCount(typeof raw.count === 'number' ? raw.count : DEFAULT_CARDS_SETUP.count),
    scope: QUIZ_SCOPES.some((s) => s.id === raw.scope)
      ? (raw.scope as QuizScope)
      : DEFAULT_CARDS_SETUP.scope,
    focus: focus.length > 0 ? focus : [...DEFAULT_CARDS_SETUP.focus],
    note: typeof raw.note === 'string' ? raw.note.slice(0, CARDS_NOTE_MAX) : '',
  }
}

/**
 * The request for a deck, as data. The shape is spelled out by example, as
 * the quiz's is: most models follow an example better than a schema.
 */
export function composeCardsRequest(setup: CardsSetup): string {
  const count = clampCardsCount(setup.count)
  const lines = [
    `Write ${count} flashcards on the reference material, covering different parts of it.`,
    `Make them about ${setup.focus.map((id) => FOCUS_INSTRUCTION[id]).join('; and ')}.`,
    'Each card tests one thing worth remembering. The front is a short, specific question in one sentence that the reference material answers; the back is the answer in a few words or one short sentence — never a paragraph.',
    'No yes-or-no questions, and no front that gives away its own answer.',
  ]
  if (setup.scope !== 'whole-book') {
    lines.push('Ask only about the reference material — nothing from later in the book.')
  }
  const note = setup.note.trim().slice(0, CARDS_NOTE_MAX)
  if (note.length > 0) lines.push(`The reader adds: "${note.replace(/"/g, "'")}"`)
  lines.push(
    'Reply with JSON only — no prose before or after it, no code fence — in exactly this shape:',
    '{"cards":[{"front":"the question","back":"the answer","source":"the label of the reference it comes from","quote":"the sentence from the text it rests on, verbatim"}]}',
    'Write "front" and "back" in the language you have been asked to answer in; keep "quote" in the language of the book.',
  )
  return lines.join('\n')
}

/** The cap on a deck's reply: a ceiling for a model that has lost its way. */
export function cardsReplyTokens(count: number): number {
  return Math.min(10000, 800 + clampCardsCount(count) * 250)
}

/** What a deck of this size usually runs to, for pricing it before it is asked for. */
export function cardsTypicalReplyTokens(count: number): number {
  return 100 + clampCardsCount(count) * 90
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

function readDraft(value: unknown): CardDraft | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const front = text(raw.front ?? raw.question ?? raw.q, FRONT_MAX)
  const back = text(raw.back ?? raw.answer ?? raw.a, BACK_MAX)
  if (!front || !back) return null
  return {
    front,
    back,
    source: text(raw.source, 200) || null,
    quote: text(raw.quote, 1000) || null,
  }
}

function listIn(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    const cards = (value as Record<string, unknown>).cards
    if (Array.isArray(cards)) return cards
  }
  return null
}

/**
 * The deck in a reply: the last JSON value that holds cards, read card by
 * card — a malformed card is dropped, not the deck. A front that repeats an
 * earlier one is the same card twice. Null when there are none.
 */
export function parseCards(reply: string, max: number): CardDraft[] | null {
  const values = jsonValues(reply)
  for (let i = values.length - 1; i >= 0; i--) {
    const list = listIn(values[i]!.value)
    if (!list) continue
    const seen = new Set<string>()
    const cards = list
      .map(readDraft)
      .filter((card): card is CardDraft => card !== null)
      .filter((card) => {
        const key = card.front.toLowerCase()
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    if (cards.length > 0) return cards.slice(0, Math.max(1, max))
  }
  return null
}

/** A drafted card, kept: on its schedule, due at once. */
export function keepCard(
  draft: CardDraft,
  id: string,
  bookId: string,
  position: string | null,
  place: string | null,
  now: number,
): Flashcard {
  return {
    id,
    bookId,
    front: draft.front,
    back: draft.back,
    quote: draft.quote,
    position,
    place,
    createdAt: now,
    schedule: newSchedule(now),
  }
}

/** Read a card back from storage or a backup, trusting nothing in it. */
export function readCard(value: unknown, now: number): Flashcard | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.bookId !== 'string') return null
  const front = text(raw.front, FRONT_MAX)
  const back = text(raw.back, BACK_MAX)
  if (!front || !back) return null
  const optional = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
  return {
    id: raw.id,
    bookId: raw.bookId,
    front,
    back,
    quote: optional(raw.quote),
    position: optional(raw.position),
    place: optional(raw.place),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    schedule: readSchedule(raw.schedule, now),
  }
}

/** The cards due now, soonest-due first; a book's alone when one is named. */
export function dueCards(
  cards: readonly Flashcard[],
  now: number,
  bookId: string | null = null,
): Flashcard[] {
  return cards
    .filter((card) => (bookId === null || card.bookId === bookId) && card.schedule.due <= now)
    .sort((a, b) => a.schedule.due - b.schedule.due)
}

/**
 * The cards in a backup worth restoring: the ones not here already. A card
 * that is here has been reviewed here since — its schedule is the newer.
 */
export function cardsToRestore(
  backup: readonly Flashcard[],
  here: readonly Flashcard[],
): Flashcard[] {
  const known = new Set(here.map((card) => card.id))
  return backup.filter((card) => !known.has(card.id))
}
