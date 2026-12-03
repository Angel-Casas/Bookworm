import { describe, expect, it } from 'vitest'
import {
  composeMarkingRequest,
  extractJson,
  markAnswer,
  normalizeAnswer,
  parseQuiz,
  parseVerdict,
  readKeptQuiz,
  score,
  type QuizQuestion,
} from '../quizPlay'

const choice = {
  type: 'choice',
  question: 'Who keeps the lantern?',
  options: ['Mara', 'Tobias', 'The ferryman', 'Nobody'],
  answer: 'Tobias',
  explanation: 'He climbs the stair each night.',
  hint: 'Think of the stair.',
  source: 'Chapter 1',
  quote: 'Tobias climbed the stair again.',
}

describe('extractJson', () => {
  it('finds the object behind a fence or a sentence', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJson('Here is your quiz: {"a":1} Enjoy!')).toEqual({ a: 1 })
    expect(extractJson('no json here')).toBeNull()
    expect(extractJson('{broken')).toBeNull()
  })
})

describe('parseQuiz', () => {
  it('reads a well-formed quiz', () => {
    const quiz = parseQuiz(JSON.stringify({ questions: [choice] }), 5)
    expect(quiz).toHaveLength(1)
    expect(quiz?.[0]).toMatchObject({ type: 'choice', answer: 'Tobias', source: 'Chapter 1' })
  })

  it('takes an answer given as a letter or a number', () => {
    expect(
      parseQuiz(JSON.stringify({ questions: [{ ...choice, answer: 'B' }] }), 5)?.[0]?.answer,
    ).toBe('Tobias')
    expect(
      parseQuiz(JSON.stringify({ questions: [{ ...choice, answer: 1 }] }), 5)?.[0]?.answer,
    ).toBe('Tobias')
  })

  it('drops a choice question whose answer is not one of its options', () => {
    expect(
      parseQuiz(JSON.stringify({ questions: [{ ...choice, answer: 'Edmund' }] }), 5),
    ).toBeNull()
  })

  it('reads true-or-false however it is spelled', () => {
    const tf = {
      type: 'true/false',
      question: 'Mara is the keeper.',
      answer: false,
      explanation: '',
    }
    expect(parseQuiz(JSON.stringify({ questions: [tf] }), 5)?.[0]).toMatchObject({
      type: 'truefalse',
      answer: 'false',
    })
    expect(
      parseQuiz(JSON.stringify({ questions: [{ ...tf, answer: 'True' }] }), 5)?.[0]?.answer,
    ).toBe('true')
  })

  it('keeps a gap only when there is a gap, however it was drawn', () => {
    const gap = {
      type: 'gap',
      question: 'Tobias climbed the _____ again.',
      answer: 'stair',
      explanation: '',
    }
    expect(parseQuiz(JSON.stringify({ questions: [gap] }), 5)?.[0]?.question).toBe(
      'Tobias climbed the ___ again.',
    )
    expect(
      parseQuiz(JSON.stringify({ questions: [{ ...gap, question: 'No gap.' }] }), 5),
    ).toBeNull()
  })

  it('keeps the sound questions and the requested number', () => {
    const reply = JSON.stringify({
      questions: [
        choice,
        { type: 'riddle', question: '?' },
        { ...choice, question: 'Second?' },
        { ...choice, question: 'Third?' },
      ],
    })
    expect(parseQuiz(reply, 2)).toHaveLength(2)
    expect(parseQuiz(JSON.stringify([choice]), 5)).toHaveLength(1)
  })

  it('has nothing to play from prose', () => {
    expect(parseQuiz('1. Who keeps the lantern?\n2. Why?', 5)).toBeNull()
  })
})

describe('markAnswer', () => {
  const [q] = parseQuiz(JSON.stringify({ questions: [choice] }), 1) as QuizQuestion[]
  const gap: QuizQuestion = {
    ...q!,
    type: 'gap',
    question: 'the ___',
    answer: 'lantern',
    options: [],
  }

  it('marks a choice', () => {
    expect(markAnswer(q!, 'Tobias')).toBe('right')
    expect(markAnswer(q!, 'Mara')).toBe('wrong')
  })

  it('forgives case, accents, punctuation and one slip in a longer typed word', () => {
    expect(markAnswer(gap, ' Lantern. ')).toBe('right')
    expect(markAnswer(gap, 'lanturn')).toBe('right')
    expect(markAnswer(gap, 'candle')).toBe('wrong')
    expect(markAnswer({ ...gap, answer: 'café' }, 'cafe')).toBe('right')
  })

  it('leaves an open answer for reading', () => {
    expect(markAnswer({ ...q!, type: 'open' }, 'anything')).toBeNull()
  })
})

describe('marking an open answer', () => {
  it('sends the question and the two answers, never the book', () => {
    const request = composeMarkingRequest(
      { ...choice, type: 'open', options: [], hint: null, source: null, quote: null },
      'He likes the view',
      'Español',
    )
    expect(JSON.parse(request.user)).toEqual({
      question: choice.question,
      expected: 'Tobias',
      reader: 'He likes the view',
    })
    expect(request.system).toMatch(/Español/)
    expect(request.user).not.toMatch(/reference/i)
  })

  it('reads a verdict, and nothing else', () => {
    expect(parseVerdict('{"verdict":"Partly","feedback":"Close."}')).toEqual({
      verdict: 'partly',
      feedback: 'Close.',
    })
    expect(parseVerdict('{"verdict":"maybe"}')).toBeNull()
    expect(parseVerdict('Right!')).toBeNull()
  })
})

describe('score', () => {
  it('gives half a point for "partly"', () => {
    expect(score(['right', 'partly', 'wrong', null])).toEqual({ points: 1.5, out: 4 })
  })
})

describe('normalizeAnswer', () => {
  it('compares words, not typography', () => {
    expect(normalizeAnswer('  Élan—vital! ')).toBe('elan vital')
  })
})

describe('readKeptQuiz', () => {
  it('reads a kept quiz back, setup, questions and passages', () => {
    const kept = readKeptQuiz({
      setup: { count: 3, timer: 20 },
      questions: [choice],
      sources: { 'Chapter 1': 'epubcfi(/6/4)', broken: 7 },
    })
    expect(kept?.questions).toHaveLength(1)
    expect(kept?.setup.timer).toBe(20)
    expect(kept?.sources).toEqual({ 'Chapter 1': 'epubcfi(/6/4)' })
  })

  it('trusts a kept quiz no further than a fresh reply', () => {
    expect(readKeptQuiz({ questions: [{ ...choice, answer: 'Edmund' }] })).toBeNull()
    expect(readKeptQuiz('a quiz')).toBeNull()
    expect(readKeptQuiz(null)).toBeNull()
  })
})

describe('parseQuiz, from models that do not quite do as asked', () => {
  const q = (n: number): string =>
    `{"type":"choice","question":"Question ${n}?","options":["a${n}","b${n}","c${n}"],"answer":"b${n}","explanation":"Because."}`

  it('takes the quiz after reasoning written out with braces in it', () => {
    const reply = `I should write {"questions": [...]} with 2 items. Draft: ${q(9)}\n\nFinal:\n{"questions":[${q(1)},${q(2)}]}`
    expect(parseQuiz(reply, 5)!.map((x) => x.question)).toEqual(['Question 1?', 'Question 2?'])
  })

  it('plays the whole questions of a reply cut off half-way', () => {
    const reply = `{"questions":[${q(1)},${q(2)},{"type":"choice","question":"Quest`
    expect(parseQuiz(reply, 5)!.map((x) => x.question)).toEqual(['Question 1?', 'Question 2?'])
  })

  it('plays the sound questions around one broken by an unescaped quote', () => {
    const broken = '{"type":"open","question":"Why?","answer":"He said "no" twice"}'
    const reply = `{"questions":[${q(1)},${broken},${q(3)}]}`
    expect(parseQuiz(reply, 5)!.map((x) => x.question)).toEqual(['Question 1?', 'Question 3?'])
  })

  it('forgives a trailing comma', () => {
    expect(parseQuiz(`{"questions":[${q(1)},]}`, 5)).toHaveLength(1)
  })

  it('reads other names for the types and fields', () => {
    const reply = JSON.stringify({
      quiz: {
        questions: [
          {
            type: 'multiple_choice',
            prompt: 'Which city?',
            choices: { A: 'Athens', B: 'Sparta', C: 'Thebes' },
            correct_answer: 'B) Sparta',
            rationale: 'It says so.',
          },
          { type: 'true/false', question: 'Each city was sovereign.', correctAnswer: true },
          { type: 'fill_in_the_blank', question: 'Plato wrote the ___.', answer: 'Republic' },
          { type: 'short_answer', question: 'Why small states?', answer: 'Geography.' },
          { question: 'No type, with options', options: ['x', 'y'], answer: 'a' },
        ],
      },
    })
    const quiz = parseQuiz(reply, 10)!
    expect(quiz.map((x) => [x.type, x.answer])).toEqual([
      ['choice', 'Sparta'],
      ['truefalse', 'true'],
      ['gap', 'Republic'],
      ['open', 'Geography.'],
      ['choice', 'x'],
    ])
    expect(quiz[0]!.explanation).toBe('It says so.')
  })

  it('reads options given as objects', () => {
    const reply = JSON.stringify([
      { type: 'choice', question: 'Q?', options: [{ text: 'one' }, { text: 'two' }], answer: 2 },
    ])
    expect(parseQuiz(reply, 5)![0]!.answer).toBe('two')
  })
})

describe('the quote a question rests on', () => {
  it('loses the quotation marks a model put round it — the page sets its own', () => {
    const reply = JSON.stringify([
      { type: 'open', question: 'Q?', answer: 'A.', quote: '“Each city was sovereign.”' },
      { type: 'open', question: 'R?', answer: 'B.', quote: 'He said "no" twice.' },
    ])
    const [first, second] = parseQuiz(reply, 5)!
    expect(first!.quote).toBe('Each city was sovereign.')
    expect(second!.quote).toBe('He said "no" twice.')
  })
})
