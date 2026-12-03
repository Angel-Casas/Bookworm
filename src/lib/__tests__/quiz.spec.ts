import { describe, expect, it } from 'vitest'
import {
  clampQuizCount,
  composeQuizPrompt,
  composeQuizRequest,
  DEFAULT_QUIZ_SETUP,
  normalizeQuizSetup,
  QUIZ_COUNT_MAX,
  QUIZ_COUNT_MIN,
  QUIZ_NOTE_MAX,
  quizReplyTokens,
  toggleFocus,
  type QuizSetup,
} from '../quiz'

const setup = (over: Partial<QuizSetup> = {}): QuizSetup => ({ ...DEFAULT_QUIZ_SETUP, ...over })

describe('clampQuizCount', () => {
  it('keeps a count inside the range, in whole questions', () => {
    expect(clampQuizCount(0)).toBe(QUIZ_COUNT_MIN)
    expect(clampQuizCount(999)).toBe(QUIZ_COUNT_MAX)
    expect(clampQuizCount(4.6)).toBe(5)
    expect(clampQuizCount(Number.NaN)).toBe(DEFAULT_QUIZ_SETUP.count)
  })
})

describe('normalizeQuizSetup', () => {
  it('reads a stored setup back', () => {
    const stored = setup({
      count: 10,
      scope: 'whole-book',
      format: 'gap',
      focus: ['words'],
      difficulty: 'searching',
      hints: false,
      cite: false,
      note: 'only Elizabeth',
    })
    expect(normalizeQuizSetup(JSON.parse(JSON.stringify(stored)))).toEqual(stored)
  })

  it('replaces anything it does not recognise with the default', () => {
    expect(
      normalizeQuizSetup({
        scope: 'everything',
        format: 'essay',
        focus: ['gossip'],
        difficulty: 9,
        count: 'lots',
      }),
    ).toEqual(DEFAULT_QUIZ_SETUP)
  })

  it('carries a setup saved before there were several focuses', () => {
    expect(normalizeQuizSetup({ kind: 'why', count: 3 }).focus).toEqual(['why'])
    expect(normalizeQuizSetup({ kind: 'mixed' }).focus).toEqual(['events', 'why', 'quotes'])
  })

  it('keeps a note short and drops repeated focuses', () => {
    expect(normalizeQuizSetup({ note: 'x'.repeat(1000) }).note.length).toBe(QUIZ_NOTE_MAX)
    expect(normalizeQuizSetup({ focus: ['why', 'why', 'themes'] }).focus).toEqual(['why', 'themes'])
  })
})

describe('toggleFocus', () => {
  it('turns a focus on and off, but never leaves none', () => {
    expect(toggleFocus(['events'], 'why')).toEqual(['events', 'why'])
    expect(toggleFocus(['events', 'why'], 'events')).toEqual(['why'])
    expect(toggleFocus(['events'], 'events')).toEqual(['events'])
  })
})

describe('composeQuizRequest', () => {
  it('asks for the number of questions, the focus, the level and the form', () => {
    const request = composeQuizRequest(
      setup({ count: 7, focus: ['words'], difficulty: 'gentle', format: 'gap' }),
    )
    expect(request).toContain('7 questions')
    expect(request).toMatch(/vocabulary/)
    expect(request).toMatch(/gentle/i)
    expect(request).toMatch(/Every question is "gap"/)
  })

  it('asks for the quiz as JSON, answers included', () => {
    const request = composeQuizRequest(setup())
    expect(request).toMatch(/Reply with JSON only/)
    expect(request).toContain('"answer"')
    expect(request).toContain('"source"')
  })

  it('keeps to what has been read unless the whole book was chosen', () => {
    expect(composeQuizRequest(setup({ scope: 'section' }))).toMatch(/nothing from later/)
    expect(composeQuizRequest(setup({ scope: 'whole-book' }))).not.toMatch(/nothing from later/)
  })

  it("passes the reader's own words on, quoted and short", () => {
    const request = composeQuizRequest(setup({ note: 'only about "Mr Darcy"' }))
    expect(request).toContain(`The reader adds: "only about 'Mr Darcy'"`)
    expect(composeQuizRequest(setup({ note: '   ' }))).not.toContain('The reader adds')
  })
})

describe('composeQuizPrompt (the chat quiz, when a model cannot write data)', () => {
  it('carries the same choices as instructions to a quiz master', () => {
    const prompt = composeQuizPrompt(setup({ count: 3, focus: ['characters'], note: 'be playful' }))
    expect(prompt).toContain('3 questions')
    expect(prompt).toMatch(/the people/)
    expect(prompt).toMatch(/one question at a time/)
    expect(prompt).toContain('be playful')
  })
})

describe('quizReplyTokens', () => {
  it('gives a bigger quiz more room, within a ceiling', () => {
    expect(quizReplyTokens(10)).toBeGreaterThan(quizReplyTokens(3))
    expect(quizReplyTokens(20)).toBeLessThanOrEqual(12000)
  })
})

describe('the timer', () => {
  it('is off unless one of the offered lengths was chosen', () => {
    expect(DEFAULT_QUIZ_SETUP.timer).toBe(0)
    expect(normalizeQuizSetup({ timer: 45 }).timer).toBe(45)
    expect(normalizeQuizSetup({ timer: 7 }).timer).toBe(0)
    expect(normalizeQuizSetup({ timer: 'fast' }).timer).toBe(0)
  })
})
