/**
 * Playing a quiz: reading the quiz the model wrote, and marking answers. Pure.
 *
 * Models do not always do as asked: a code fence around the JSON, a sentence
 * before it, "True" for true, an answer that is the option's letter rather
 * than its words, four options where one is a near copy of the answer. Each
 * question is checked and repaired where the intent is clear, and dropped
 * where it is not — a quiz of four sound questions is better than five with
 * one that cannot be marked.
 */

import { jsonValues, lastJson, unfence } from './looseJson'
import { normalizeQuizSetup, type QuizSetup } from './quiz'

export type QuestionType = 'choice' | 'truefalse' | 'gap' | 'open'

export interface QuizQuestion {
  type: QuestionType
  question: string
  /** Choice only: the options, in the order shown. */
  options: string[]
  /** The correct option's text; "true"/"false"; the missing word; or a model answer. */
  answer: string
  explanation: string
  hint: string | null
  /** The reference label it rests on, for turning back to it. */
  source: string | null
  quote: string | null
}

export type Verdict = 'right' | 'partly' | 'wrong'

/**
 * A quiz kept with the book's notes, whole: the questions with their answers,
 * how it was set up, and where each question's passage is — so it can be
 * played again from the notes without asking the model for anything.
 */
export interface KeptQuiz {
  setup: QuizSetup
  questions: QuizQuestion[]
  /** Reference label → position in the book, for "Show me the passage". */
  sources: Record<string, string>
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const optional = (value: unknown): string | null => text(value) || null

/** The JSON in a reply — an object, or a bare list — wherever the model put it. */
export function extractJson(reply: string): unknown {
  return lastJson(reply)
}

function asTruth(value: unknown): 'true' | 'false' | null {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  const word = text(value).toLowerCase()
  if (['true', 't', 'yes', 'correct'].includes(word)) return 'true'
  if (['false', 'f', 'no', 'incorrect'].includes(word)) return 'false'
  return null
}

/** Normalise for comparing answers: case, accents, punctuation, spacing. */
export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Quotation marks around a whole quote: the quiz sets its own. */
const OUTER_MARKS = /^["“”„«»‘’'「『]+\s*|\s*["“”„«»‘’'」』]+$/g

/** The first field present under any of its names. */
function field(entry: Record<string, unknown>, names: readonly string[]): unknown {
  for (const name of names)
    if (entry[name] !== undefined && entry[name] !== null) return entry[name]
  return undefined
}

/** What models call each type when they do not use Bookworm's word. */
const TYPE_WORDS: Record<string, QuestionType> = {
  choice: 'choice',
  multiplechoice: 'choice',
  multiple: 'choice',
  mcq: 'choice',
  mc: 'choice',
  truefalse: 'truefalse',
  tf: 'truefalse',
  boolean: 'truefalse',
  trueorfalse: 'truefalse',
  gap: 'gap',
  fillintheblank: 'gap',
  fillintheblanks: 'gap',
  fillblank: 'gap',
  blank: 'gap',
  cloze: 'gap',
  open: 'open',
  openended: 'open',
  shortanswer: 'open',
  short: 'open',
  freetext: 'open',
  essay: 'open',
}

function optionList(value: unknown): string[] {
  // A list, or {"A": "…", "B": "…"}.
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value as Record<string, unknown>)
      : []
  return [
    ...new Set(
      raw
        .map((option) =>
          option && typeof option === 'object'
            ? text(
                (option as Record<string, unknown>).text ??
                  (option as Record<string, unknown>).option,
              )
            : text(option),
        )
        .filter((option) => option.length > 0),
    ),
  ]
}

/** The correct option, given as its text, its letter, "B) its text", or its number. */
function pickOption(options: string[], given: unknown): string | undefined {
  if (typeof given === 'number' && Number.isInteger(given)) {
    return options[given] ?? options[given - 1]
  }
  const said = text(given)
  const same = (a: string, b: string): boolean => normalizeAnswer(a) === normalizeAnswer(b)
  const exact = options.find((option) => same(option, said))
  if (exact) return exact
  const lettered = /^\(?([a-f])(?:[).:\s-]+(.*))?$/i.exec(said)
  if (lettered) {
    const byLetter = options[lettered[1]!.toLowerCase().charCodeAt(0) - 97]
    if (!lettered[2] || (byLetter && same(byLetter, lettered[2]))) return byLetter
    return options.find((option) => same(option, lettered[2]!))
  }
  return undefined
}

function readQuestion(raw: unknown): QuizQuestion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const entry = raw as Record<string, unknown>
  const question = text(field(entry, ['question', 'prompt', 'q', 'stem']))
  if (question.length === 0) return null
  const given = field(entry, ['answer', 'correct', 'correct_answer', 'correctAnswer', 'solution'])
  const options = optionList(field(entry, ['options', 'choices', 'alternatives']))
  const word = text(field(entry, ['type', 'kind', 'format']))
    .toLowerCase()
    .replace(/[^a-z]/g, '')
  // No type, or one not known: what the question looks like says.
  const type: QuestionType =
    TYPE_WORDS[word] ??
    (options.length >= 2
      ? 'choice'
      : typeof given === 'boolean' || asTruth(given)
        ? 'truefalse'
        : /_{2,}|\[blank\]/i.test(question)
          ? 'gap'
          : 'open')
  const base = {
    type,
    question,
    options: [] as string[],
    explanation: text(field(entry, ['explanation', 'rationale', 'why', 'reason'])),
    hint: optional(entry.hint),
    source: optional(field(entry, ['source', 'reference', 'ref'])),
    quote: optional(text(field(entry, ['quote', 'evidence', 'passage'])).replace(OUTER_MARKS, '')),
  }

  if (type === 'truefalse') {
    const answer = asTruth(given)
    return answer ? { ...base, answer } : null
  }
  if (type === 'gap') {
    const answer = text(given)
    const blanked = question.replace(/_{2,}|\[blank\]|…{3,}/i, '___')
    return answer && blanked.includes('___') ? { ...base, question: blanked, answer } : null
  }
  if (type === 'open') {
    const answer = text(given)
    return answer ? { ...base, answer } : null
  }

  // Choice: two to six distinct options, and an answer that is one of them.
  if (options.length < 2 || options.length > 6) return null
  const answer = pickOption(options, given)
  return answer ? { ...base, options, answer } : null
}

/** A value that is a quiz: {"questions":[…]} or a bare list. */
function quizList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    const inner =
      (value as Record<string, unknown>).questions ?? (value as Record<string, unknown>).quiz
    if (Array.isArray(inner)) return inner
    if (inner && typeof inner === 'object') return quizList(inner)
  }
  return null
}

function readAll(list: readonly unknown[]): QuizQuestion[] {
  const seen = new Set<string>()
  const out: QuizQuestion[] = []
  for (const raw of list) {
    const question = readQuestion(raw)
    if (!question) continue
    const key = normalizeAnswer(question.question)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(question)
  }
  return out
}

/**
 * The quiz in a reply, or null when there is none worth playing. The last
 * whole quiz in it wins (one written after the model's reasoning). Failing
 * that — a reply cut off, or one broken by a stray quote — every question
 * that is whole on its own is played: four sound questions beat none.
 */
export function parseQuiz(reply: string, max: number): QuizQuestion[] | null {
  const keep = (questions: QuizQuestion[]): QuizQuestion[] | null =>
    questions.length > 0 ? questions.slice(0, Math.max(1, max)) : null
  const values = jsonValues(reply)
  for (let i = values.length - 1; i >= 0; i--) {
    const list = quizList(values[i]!.value)
    const questions = list ? readAll(list) : []
    if (questions.length > 0) return keep(questions)
  }
  const after = unfence(reply).lastIndexOf('"questions"')
  return keep(readAll(values.filter(({ span }) => span.start > after).map(({ value }) => value)))
}

/** Levenshtein distance, for forgiving a slip of the finger in a typed word. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0]!
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const kept = row[j]!
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
      previous = kept
    }
  }
  return row[b.length]!
}

/**
 * Mark an answer on the device. Null for an open answer, which needs reading.
 * A typed gap word is forgiven one slip in five letters or more.
 */
export function markAnswer(question: QuizQuestion, given: string): Verdict | null {
  if (question.type === 'open') return null
  const said = normalizeAnswer(given)
  const wanted = normalizeAnswer(question.answer)
  if (said === wanted) return 'right'
  if (question.type === 'gap' && wanted.length >= 5 && distance(said, wanted) <= 1) return 'right'
  return 'wrong'
}

/** The small request that marks an open answer — no book text in it. */
export function composeMarkingRequest(
  question: QuizQuestion,
  given: string,
  answerIn: string | null,
): { system: string; user: string } {
  return {
    system: [
      'You mark one answer in a reading quiz, fairly and kindly.',
      'Judge the reader\'s answer against the expected one: "right" if it says the same thing in any words, "partly" if it is on the way but misses something that matters, "wrong" otherwise.',
      'Reply with JSON only: {"verdict":"right|partly|wrong","feedback":"one or two sentences to the reader"}.',
      ...(answerIn ? [`Write the feedback in ${answerIn}.`] : []),
    ].join('\n'),
    user: JSON.stringify({
      question: question.question,
      expected: question.answer,
      reader: given.slice(0, 1000),
    }),
  }
}

export function parseVerdict(reply: string): { verdict: Verdict; feedback: string } | null {
  const data = extractJson(reply) as { verdict?: unknown; feedback?: unknown } | null
  const verdict = text(data?.verdict).toLowerCase()
  if (verdict !== 'right' && verdict !== 'partly' && verdict !== 'wrong') return null
  return { verdict, feedback: text(data?.feedback) }
}

/** Points for a verdict: half for "partly". */
export function points(verdict: Verdict | null): number {
  return verdict === 'right' ? 1 : verdict === 'partly' ? 0.5 : 0
}

export function score(verdicts: readonly (Verdict | null)[]): { points: number; out: number } {
  return {
    points: verdicts.reduce((total, verdict) => total + points(verdict), 0),
    out: verdicts.length,
  }
}

/**
 * Read a kept quiz back — from storage or a backup, so trusted no further than
 * a fresh reply: every question goes through the same checks.
 */
export function readKeptQuiz(value: unknown): KeptQuiz | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as { setup?: unknown; questions?: unknown; sources?: unknown }
  const questions = parseQuiz(JSON.stringify({ questions: raw.questions ?? [] }), 50)
  if (!questions) return null
  const sources: Record<string, string> = {}
  if (raw.sources && typeof raw.sources === 'object') {
    for (const [label, position] of Object.entries(raw.sources as Record<string, unknown>)) {
      if (typeof position === 'string') sources[label] = position
    }
  }
  return { setup: normalizeQuizSetup(raw.setup), questions, sources }
}
