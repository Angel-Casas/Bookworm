/**
 * Setting up a quiz, and asking for one.
 *
 * "Quiz me" used to send one canned sentence and turn the chat into a quiz
 * master: three questions as prose, and every answer the reader typed sent the
 * chapter again so the model could mark it. Now the reader chooses what kind
 * of quiz they want — how many questions, over how much of the book, in what
 * form, about what, how hard — and the book text goes out ONCE: the model
 * returns the whole quiz, answers included, as data (lib/quizPlay reads it).
 * Choice, true-or-false and fill-the-gap questions are then marked on the
 * device; only an open answer needs a small marking request, and that carries
 * the question, the expected answer and the reader's — never the book.
 *
 * Pure. The instructions are English (the model follows English best); the
 * questions come back in the reader's language because the system prompt
 * says so.
 */

export type QuizScope = 'section' | 'book-so-far' | 'whole-book'
export type QuizFormat = 'choice' | 'truefalse' | 'gap' | 'open' | 'mixed'
export type QuizFocus = 'events' | 'why' | 'characters' | 'quotes' | 'themes' | 'words'
export type QuizDifficulty = 'gentle' | 'standard' | 'searching'

export interface QuizSetup {
  count: number
  scope: QuizScope
  format: QuizFormat
  /** What the questions are about; at least one. */
  focus: QuizFocus[]
  difficulty: QuizDifficulty
  /** Offer a hint on each question before it is answered. */
  hints: boolean
  /** After each answer, show the passage it rests on, with a way to turn to it. */
  cite: boolean
  /** Anything else the reader wants, in their own words ("only about Elizabeth"). */
  note: string
  /** Seconds per question; 0 is untimed. */
  timer: number
}

export const QUIZ_COUNT_MIN = 1
export const QUIZ_COUNT_MAX = 20
/** A note is a steer, not a second prompt. */
export const QUIZ_NOTE_MAX = 300

export const DEFAULT_QUIZ_SETUP: QuizSetup = {
  count: 5,
  scope: 'section',
  format: 'mixed',
  focus: ['events', 'why', 'characters'],
  difficulty: 'standard',
  hints: true,
  cite: true,
  note: '',
  timer: 0,
}

/** The timer choices: off, or seconds per question. */
export const QUIZ_TIMERS: readonly number[] = [0, 20, 45, 90] as const

/** The counts worth one tap; any number in range can still be typed. */
export const QUIZ_COUNTS: readonly number[] = [3, 5, 10] as const

type Choice<T> = { id: T; labelKey: `quiz.${string}`; hintKey: `quiz.${string}` }

/** The choices, named by catalogue key: the words live in src/i18n. */
export const QUIZ_SCOPES: readonly Choice<QuizScope>[] = [
  { id: 'section', labelKey: 'quiz.scopeSection', hintKey: 'quiz.scopeSectionHint' },
  { id: 'book-so-far', labelKey: 'quiz.scopeSoFar', hintKey: 'quiz.scopeSoFarHint' },
  { id: 'whole-book', labelKey: 'quiz.scopeWhole', hintKey: 'quiz.scopeWholeHint' },
] as const

export const QUIZ_FORMATS: readonly Choice<QuizFormat>[] = [
  { id: 'mixed', labelKey: 'quiz.formatMixed', hintKey: 'quiz.formatMixedHint' },
  { id: 'choice', labelKey: 'quiz.formatChoice', hintKey: 'quiz.formatChoiceHint' },
  { id: 'truefalse', labelKey: 'quiz.formatTrueFalse', hintKey: 'quiz.formatTrueFalseHint' },
  { id: 'gap', labelKey: 'quiz.formatGap', hintKey: 'quiz.formatGapHint' },
  { id: 'open', labelKey: 'quiz.formatOpen', hintKey: 'quiz.formatOpenHint' },
] as const

export const QUIZ_FOCUSES: readonly Choice<QuizFocus>[] = [
  { id: 'events', labelKey: 'quiz.focusEvents', hintKey: 'quiz.focusEventsHint' },
  { id: 'why', labelKey: 'quiz.focusWhy', hintKey: 'quiz.focusWhyHint' },
  { id: 'characters', labelKey: 'quiz.focusCharacters', hintKey: 'quiz.focusCharactersHint' },
  { id: 'quotes', labelKey: 'quiz.focusQuotes', hintKey: 'quiz.focusQuotesHint' },
  { id: 'themes', labelKey: 'quiz.focusThemes', hintKey: 'quiz.focusThemesHint' },
  { id: 'words', labelKey: 'quiz.focusWords', hintKey: 'quiz.focusWordsHint' },
] as const

export const QUIZ_DIFFICULTIES: readonly Choice<QuizDifficulty>[] = [
  { id: 'gentle', labelKey: 'quiz.levelGentle', hintKey: 'quiz.levelGentleHint' },
  { id: 'standard', labelKey: 'quiz.levelStandard', hintKey: 'quiz.levelStandardHint' },
  { id: 'searching', labelKey: 'quiz.levelSearching', hintKey: 'quiz.levelSearchingHint' },
] as const

export const FOCUS_INSTRUCTION: Record<QuizFocus, string> = {
  events: 'what happens — events, who does what, and in what order',
  why: 'why things happen — motives, causes, consequences, and what a passage implies rather than states',
  characters: 'the people — who they are, how they relate, and how they change',
  quotes:
    'the words on the page — quote a line verbatim and ask who says it, about whom, or where it falls',
  themes: 'ideas and themes — what the text is concerned with, and how a scene bears on it',
  words:
    'vocabulary — words from the text that a reader may not know, asked about in the sense they have there',
}

const DIFFICULTY_INSTRUCTION: Record<QuizDifficulty, string> = {
  gentle:
    'Keep it gentle: things a reader who has just read it will remember. Wrong options should be clearly wrong.',
  standard:
    'Pitch it for an attentive reader: some questions straightforward, some that need a moment of thought. Wrong options should be plausible.',
  searching:
    'Make it searching: details, inferences and connections a careful reader would notice. Wrong options should be close enough to need real recall.',
}

const FORMAT_INSTRUCTION: Record<QuizFormat, string> = {
  choice: 'Every question is "choice": four options, exactly one correct.',
  truefalse:
    'Every question is "truefalse": a statement about the text that is either true or false.',
  gap: 'Every question is "gap": a sentence quoted verbatim from the text with one important word replaced by ___.',
  open: 'Every question is "open": answered in a sentence or two.',
  mixed: 'Mix the types: mostly "choice", with some "truefalse", "gap" and "open".',
}

/** Keep a typed count inside the range, and a whole number. */
export function clampQuizCount(count: number): number {
  if (!Number.isFinite(count)) return DEFAULT_QUIZ_SETUP.count
  return Math.min(QUIZ_COUNT_MAX, Math.max(QUIZ_COUNT_MIN, Math.round(count)))
}

/** The focuses a setup from before there were several. */
const OLD_KINDS: Record<string, QuizFocus[]> = {
  recall: ['events'],
  why: ['why'],
  quotes: ['quotes'],
  mixed: ['events', 'why', 'quotes'],
}

const isOne = <T extends string>(list: readonly Choice<T>[], value: unknown): value is T =>
  list.some((entry) => entry.id === value)

/** Read a setup back from storage, taking only what is valid. */
export function normalizeQuizSetup(value: unknown): QuizSetup {
  const raw = (value ?? {}) as Partial<QuizSetup> & { kind?: unknown }
  const focus = Array.isArray(raw.focus)
    ? [...new Set(raw.focus.filter((entry): entry is QuizFocus => isOne(QUIZ_FOCUSES, entry)))]
    : typeof raw.kind === 'string' && raw.kind in OLD_KINDS
      ? [...OLD_KINDS[raw.kind]!]
      : []
  return {
    count: clampQuizCount(typeof raw.count === 'number' ? raw.count : DEFAULT_QUIZ_SETUP.count),
    scope: isOne(QUIZ_SCOPES, raw.scope) ? raw.scope : DEFAULT_QUIZ_SETUP.scope,
    format: isOne(QUIZ_FORMATS, raw.format) ? raw.format : DEFAULT_QUIZ_SETUP.format,
    focus: focus.length > 0 ? focus : [...DEFAULT_QUIZ_SETUP.focus],
    difficulty: isOne(QUIZ_DIFFICULTIES, raw.difficulty)
      ? raw.difficulty
      : DEFAULT_QUIZ_SETUP.difficulty,
    hints: typeof raw.hints === 'boolean' ? raw.hints : DEFAULT_QUIZ_SETUP.hints,
    cite: typeof raw.cite === 'boolean' ? raw.cite : DEFAULT_QUIZ_SETUP.cite,
    note: typeof raw.note === 'string' ? raw.note.slice(0, QUIZ_NOTE_MAX) : '',
    timer: QUIZ_TIMERS.includes(raw.timer as number) ? (raw.timer as number) : 0,
  }
}

/** Turn a focus on or off, never leaving none. */
export function toggleFocus(focus: readonly QuizFocus[], id: QuizFocus): QuizFocus[] {
  if (!focus.includes(id)) return [...focus, id]
  const rest = focus.filter((entry) => entry !== id)
  return rest.length > 0 ? rest : [...focus]
}

/**
 * The request for a quiz as data. The shape is spelled out field by field
 * because most models follow an example better than a schema.
 */
export function composeQuizRequest(setup: QuizSetup): string {
  const count = clampQuizCount(setup.count)
  const focus = setup.focus.map((id) => FOCUS_INSTRUCTION[id])
  const lines = [
    `Write a quiz of ${count} ${count === 1 ? 'question' : 'questions'} on the reference material, covering different parts of it.`,
    `Ask about ${focus.join('; and ')}.`,
    DIFFICULTY_INSTRUCTION[setup.difficulty],
    FORMAT_INSTRUCTION[setup.format],
  ]
  if (setup.scope !== 'whole-book') {
    lines.push('Ask only about the reference material — nothing from later in the book.')
  }
  const note = setup.note.trim().slice(0, QUIZ_NOTE_MAX)
  if (note.length > 0) lines.push(`The reader adds: "${note.replace(/"/g, "'")}"`)
  lines.push(
    'Reply with JSON only — no prose before or after it, no code fence — in exactly this shape:',
    '{"questions":[{"type":"choice","question":"…","options":["…","…","…","…"],"answer":"the correct option, copied exactly","explanation":"one or two sentences on why","hint":"a nudge that does not give it away","source":"the label of the reference it comes from","quote":"the sentence from the text it rests on, verbatim"}]}',
    'For "truefalse", "answer" is "true" or "false" and there are no options. For "gap", "question" contains ___ once and "answer" is the missing word. For "open", "answer" is a model answer in a sentence or two.',
    'Write the questions, options, explanations and hints in the language you have been asked to answer in; keep "quote" in the language of the book.',
  )
  return lines.join('\n')
}

/**
 * What a chat quiz asks for, when a model cannot write the quiz as data: the
 * same choices, as instructions to a quiz master.
 */
export function composeQuizPrompt(setup: QuizSetup): string {
  const count = clampQuizCount(setup.count)
  const lines = [
    `Quiz me on the reference material with ${count} ${count === 1 ? 'question' : 'questions'}, covering different parts of it.`,
    `Ask about ${setup.focus.map((id) => FOCUS_INSTRUCTION[id]).join('; and ')}.`,
    DIFFICULTY_INSTRUCTION[setup.difficulty],
    `Ask one question at a time and number it (1 of ${count}). Wait for my answer, tell me whether I was right and why in a line or two, then ask the next one.`,
  ]
  if (setup.cite) {
    lines.push('When you tell me an answer, name the part of the reference material it comes from.')
  }
  if (setup.scope !== 'whole-book') {
    lines.push('Ask only about the reference material — nothing from later in the book.')
  }
  const note = setup.note.trim()
  if (note.length > 0) lines.push(note)
  return lines.join('\n')
}

/**
 * The cap on a quiz's reply. A ceiling, not a charge: the bill is what the
 * model writes. It is set well above what a quiz needs (about 180 tokens a
 * question) — wordy models, long quotes and languages that take more tokens
 * a word must never be cut off; it only stops a model that has lost its way.
 */
export function quizReplyTokens(count: number): number {
  return Math.min(12000, 1000 + clampQuizCount(count) * 500)
}

/** What a quiz of this size usually runs to, for pricing it before it starts. */
export function quizTypicalReplyTokens(count: number): number {
  return 150 + clampQuizCount(count) * 180
}
