import { describe, expect, it } from 'vitest'
import {
  buildHandwritingMessages,
  cleanTranscription,
  HANDWRITING_SYSTEM,
  pickVisionModel,
} from '../handwriting'

const models = [
  { id: 'text/only', name: 'Text', promptPrice: 0.1, completionPrice: 0.2, vision: false },
  { id: 'see/dear', name: 'Dear', promptPrice: 5, completionPrice: 15, vision: true },
  { id: 'see/cheap', name: 'Cheap', promptPrice: 0.2, completionPrice: 0.4, vision: true },
  { id: 'see/varies', name: 'Auto', promptPrice: null, completionPrice: null, vision: true },
  { id: 'unknown', name: 'Unknown', promptPrice: 0.01, completionPrice: 0.01, vision: null },
]

describe('pickVisionModel', () => {
  it('takes the reader’s own choice when it reads images', () => {
    expect(pickVisionModel(models, ['see/dear', 'see/cheap'])?.id).toBe('see/dear')
  })

  it('passes over a choice that does not', () => {
    expect(pickVisionModel(models, ['text/only', null, 'see/dear'])?.id).toBe('see/dear')
  })

  it('otherwise takes the cheapest that does — never one that might not', () => {
    expect(pickVisionModel(models, ['text/only', 'unknown'])?.id).toBe('see/cheap')
  })

  it('is null when no model says it can', () => {
    expect(pickVisionModel(models.slice(0, 1), [])).toBeNull()
  })
})

describe('buildHandwritingMessages', () => {
  it('sends the card as an image beside the instruction', () => {
    const { messages, texts } = buildHandwritingMessages('data:image/png;base64,AAAA')
    expect(messages[0]).toEqual({ role: 'system', content: HANDWRITING_SYSTEM })
    expect(messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'Transcribe this note.' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
      ],
    })
    expect(texts).toHaveLength(2)
  })
})

describe('cleanTranscription', () => {
  it('keeps the words and their lines', () => {
    expect(cleanTranscription('  buy milk\nand eggs  ')).toBe('buy milk\nand eggs')
  })

  it('takes off what models wrap around an answer', () => {
    expect(cleanTranscription('```\nCall Ana\n```')).toBe('Call Ana')
    expect(cleanTranscription('Transcription: Call Ana')).toBe('Call Ana')
    expect(cleanTranscription('“Call Ana”')).toBe('Call Ana')
    expect(cleanTranscription('<think>hmm</think>Call Ana')).toBe('Call Ana')
  })

  it('is nothing for nothing', () => {
    expect(cleanTranscription('   ')).toBeNull()
  })
})
