import { describe, expect, it } from 'vitest'
import {
  MAX_SENTENCE_CHARS,
  locate,
  normaliseRate,
  pdfPageText,
  pickVoice,
  splitSentences,
  voicesFor,
} from '../speech'

const say = (text: string) => splitSentences(text).map((s) => text.slice(s.start, s.end))

describe('splitSentences', () => {
  it('finds the sentences, keeping their closing quotes', () => {
    expect(say('It was late. “Go home,” she said. Did he? He did!')).toEqual([
      'It was late.',
      '“Go home,” she said.',
      'Did he?',
      'He did!',
    ])
    expect(say('“Stop.” He stopped.')).toEqual(['“Stop.”', 'He stopped.'])
  })

  it('does not end a sentence at a title or an initial', () => {
    expect(say('Mr. Darcy met H. G. Wells. Then tea.')).toEqual([
      'Mr. Darcy met H. G. Wells.',
      'Then tea.',
    ])
  })

  it('splits at blank lines, and in Chinese and Japanese at their own marks', () => {
    expect(say('A heading\n\nThen the text.')).toEqual(['A heading', 'Then the text.'])
    expect(say('吾輩は猫である。名前はまだ無い。')).toEqual([
      '吾輩は猫である。',
      '名前はまだ無い。',
    ])
  })

  it('skips what has nothing to say, and breaks what is too long to say at once', () => {
    expect(say('  ***  \n\n— 12 —')).toEqual(['— 12 —'])
    const long = `${'word, '.repeat(120)}end.`
    const parts = say(long)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(MAX_SENTENCE_CHARS)
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(long.replace(/\s+/g, ' ').trim())
  })
})

describe('locate', () => {
  it('finds the piece an offset is in', () => {
    expect(locate([5, 3, 4], 0)).toEqual({ piece: 0, offset: 0 })
    expect(locate([5, 3, 4], 5)).toEqual({ piece: 1, offset: 0 })
    expect(locate([5, 3, 4], 9)).toEqual({ piece: 2, offset: 1 })
    expect(locate([5, 3, 4], 12)).toEqual({ piece: 2, offset: 4 })
  })
})

describe('voices', () => {
  const voices = [
    { name: 'Google UK English', lang: 'en-GB', localService: false },
    { name: 'Daniel', lang: 'en-GB', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true, default: true },
    { name: 'Anna', lang: 'de-DE', localService: true },
  ]

  it('keeps the reader’s choice when it speaks the language', () => {
    expect(pickVoice(voices, 'en', 'Daniel')?.name).toBe('Daniel')
    expect(pickVoice(voices, 'de', 'Daniel')?.name).toBe('Anna')
  })

  it('otherwise prefers a voice on this device, the default first', () => {
    expect(pickVoice(voices, 'en-US', null)?.name).toBe('Samantha')
    expect(pickVoice(voices.slice(0, 2), 'en', null)?.name).toBe('Daniel')
    expect(pickVoice(voices, 'fr', null)).toBeNull()
  })

  it('lists a language’s voices, on-device first', () => {
    expect(voicesFor(voices, 'en').map((v) => v.name)).toEqual([
      'Daniel',
      'Samantha',
      'Google UK English',
    ])
  })

  it('only takes a speed from the list', () => {
    expect(normaliseRate('1.2')).toBe(1.2)
    expect(normaliseRate(7)).toBe(1)
  })
})

describe('pdfPageText', () => {
  it('runs lines on, mends broken words, keeps a blank line a pause', () => {
    const items = [
      { str: 'The worm went', hasEOL: true },
      { str: 'on through the exam-', hasEOL: true },
      { str: 'ination hall.', hasEOL: true },
      { str: '', hasEOL: true },
      { str: 'Next block', hasEOL: false },
      { str: 'here.', hasEOL: true },
    ]
    expect(pdfPageText(items)).toBe(
      'The worm went on through the examination hall.\n\nNext block here.',
    )
  })
})
