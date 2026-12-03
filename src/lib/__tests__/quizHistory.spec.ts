import { describe, expect, it } from 'vitest'
import {
  progressOf,
  newestFirst,
  overflow,
  quizNoteText,
  readQuizRecord,
  recordsToRestore,
  type QuizRecord,
} from '../quizHistory'
import type { KeptQuiz } from '../quizPlay'

const quiz: KeptQuiz = {
  setup: {
    count: 2,
    scope: 'section',
    format: 'choice',
    focus: ['events'],
    difficulty: 'standard',
    hints: true,
    cite: true,
    note: '',
    timer: 0,
  },
  questions: [
    {
      type: 'choice',
      question: 'Who keeps the lantern?',
      options: ['Mara', 'Tobias'],
      answer: 'Tobias',
      explanation: '',
      hint: null,
      source: 'Chapter 1',
      quote: null,
    },
    {
      type: 'truefalse',
      question: 'It is lit at dusk.',
      options: [],
      answer: 'true',
      explanation: '',
      hint: null,
      source: null,
      quote: null,
    },
  ],
  sources: { 'Chapter 1': 'epubcfi(/6/4!)' },
}

const record = (id: string, playedAt: number, kept: string | null = null): QuizRecord => ({
  id,
  bookId: 'b',
  playedAt,
  quiz,
  points: 1,
  out: 2,
  marks: ['right', 'wrong'],
  modelId: 'm',
  answers: [
    { given: 'Tobias', verdict: 'right', feedback: null },
    { given: 'false', verdict: 'wrong', feedback: null },
  ],
  finished: true,
  place: 'Chapter 1',
  keptNoteId: kept,
})

describe('readQuizRecord', () => {
  it('reads a record back whole', () => {
    expect(readQuizRecord(JSON.parse(JSON.stringify(record('a', 5))))).toEqual(record('a', 5))
  })
  it('refuses one without a playable quiz, and repairs what it can', () => {
    expect(readQuizRecord({ id: 'a', bookId: 'b', quiz: { questions: [] } })).toBeNull()
    expect(readQuizRecord(null)).toBeNull()
    const odd = readQuizRecord({ ...record('a', 5), points: 9, marks: ['right', 'nope', 'x'] })!
    expect(odd.points).toBe(2)
    expect(odd.marks).toEqual(['right', null])
  })
})

describe('overflow', () => {
  it('lets the oldest unkept go, never a kept one', () => {
    const records = [record('old', 1, 'note'), record('mid', 2), record('new', 3), record('top', 4)]
    expect(overflow(records, 3)).toEqual(['mid'])
    expect(overflow(records, 1)).toEqual(['top', 'new', 'mid'])
    expect(overflow(records, 10)).toEqual([])
  })
})

describe('newestFirst and recordsToRestore', () => {
  it('orders by when they were played, and adds only what is new', () => {
    expect(newestFirst([record('a', 1), record('b', 2)]).map((r) => r.id)).toEqual(['b', 'a'])
    expect(
      recordsToRestore([record('a', 1), record('b', 2)], [record('a', 1)]).map((r) => r.id),
    ).toEqual(['b'])
  })
})

describe('quizNoteText', () => {
  it('writes the score, then each question with how it went', () => {
    const text = quizNoteText(quiz.questions, ['right', 'wrong'], 1, 2, {
      head: (p, o) => `Quiz — ${p} out of ${o}`,
      answerWas: (a) => `The answer: ${a}`,
      truth: (v) => (v === 'true' ? 'True' : 'False'),
      number: (n) => String(n),
    })
    expect(text).toBe(
      [
        'Quiz — 1 out of 2',
        '',
        '✓ Who keeps the lantern?',
        '   The answer: Tobias',
        '✗ It is lit at dusk.',
        '   The answer: True',
      ].join('\n'),
    )
  })
})

describe('a quiz left half-way', () => {
  it('is read back unfinished, with its answers, and knows where to carry on', () => {
    const half = readQuizRecord({
      ...record('h', 9),
      finished: false,
      answers: [{ given: 'Tobias', verdict: 'right', feedback: 'Yes.' }, null],
      marks: ['right', null],
    })!
    expect(half.finished).toBe(false)
    expect(half.answers[0]).toEqual({ given: 'Tobias', verdict: 'right', feedback: 'Yes.' })
    expect(progressOf(half)).toEqual({ answered: 1, next: 1 })
    expect(progressOf(record('f', 1))).toEqual({ answered: 2, next: 2 })
  })
  it('reads a record from before answers were kept as finished, from its marks', () => {
    const old = readQuizRecord({ ...record('o', 1), answers: undefined, finished: undefined })!
    expect(old.finished).toBe(true)
    expect(old.answers.map((a) => a?.verdict ?? null)).toEqual(['right', 'wrong'])
  })
})
