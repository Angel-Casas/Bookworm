import { describe, expect, it } from 'vitest'
import { jsonSpans, lastJson, leftOpen, parseLoose } from '../looseJson'

describe('jsonSpans', () => {
  it('ignores braces inside strings', () => {
    const text = '{"a":"a } brace","b":[1,2]}'
    expect(jsonSpans(text)[0]).toEqual({ start: 0, end: text.length, depth: 0 })
  })
})

describe('parseLoose', () => {
  it('forgives a trailing comma, not one inside a string', () => {
    expect(parseLoose('{"a":[1,2,],}')).toEqual({ a: [1, 2] })
    expect(parseLoose('{"a":"x,]"}')).toEqual({ a: 'x,]' })
    expect(parseLoose('{nope')).toBeUndefined()
  })
})

describe('lastJson', () => {
  it('takes the answer after reasoning that has braces of its own', () => {
    const reply =
      'Let me plan {the quiz}: I need {"questions": ...}. Okay.\n```json\n{"verdict":"right","feedback":"Yes."}\n```'
    expect(lastJson(reply)).toEqual({ verdict: 'right', feedback: 'Yes.' })
  })
  it('is null when nothing parses', () => {
    expect(lastJson('no json here')).toBeNull()
  })
})

describe('leftOpen', () => {
  it('sees JSON cut off half-way', () => {
    expect(leftOpen('{"questions":[{"question":"Who')).toBe(true)
    expect(leftOpen('{"questions":[{"question":"Who"}')).toBe(true)
  })
  it('does not see it in whole JSON, or in prose', () => {
    expect(leftOpen('{"a":1} and {"b":[2]}')).toBe(false)
    expect(leftOpen('Just words.')).toBe(false)
  })
})
