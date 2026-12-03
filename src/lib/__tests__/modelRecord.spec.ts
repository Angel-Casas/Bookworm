import { describe, expect, it } from 'vitest'
import { failedLastTime, modelToSuggest, noteOutcome, readModelRecord } from '@/lib/modelRecord'

const DEFAULT = 'openai/gpt-4o-mini'

describe('modelRecord', () => {
  it('counts outcomes and remembers the latest', () => {
    let record = noteOutcome({}, 'llama', false, 1)
    expect(failedLastTime(record, 'llama')).toBe(true)
    record = noteOutcome(record, 'llama', true, 2)
    expect(record.llama).toEqual({ ok: 1, failed: 1, last: 'ok', at: 2 })
    expect(failedLastTime(record, 'llama')).toBe(false)
    expect(failedLastTime(record, 'never-tried')).toBe(false)
  })

  it('suggests the model that most recently managed it, never the one that just failed', () => {
    let record = noteOutcome({}, 'solar', true, 1)
    record = noteOutcome(record, 'qwen', true, 5)
    record = noteOutcome(record, 'llama', false, 9)
    expect(modelToSuggest(record, 'llama', DEFAULT)).toBe('qwen')
    expect(modelToSuggest(record, 'qwen', DEFAULT)).toBe('solar')
  })

  it('falls back to the default, unless the default is the one in use or failed', () => {
    expect(modelToSuggest({}, 'llama', DEFAULT)).toBe(DEFAULT)
    expect(modelToSuggest({}, DEFAULT, DEFAULT)).toBeNull()
    expect(modelToSuggest(noteOutcome({}, DEFAULT, false, 1), 'llama', DEFAULT)).toBeNull()
  })

  it('ignores a blank model id', () => {
    expect(noteOutcome({}, '  ', true, 1)).toEqual({})
  })

  it('reads a stored record, dropping what does not make sense', () => {
    expect(
      readModelRecord({
        good: { ok: 2, failed: 1, last: 'failed', at: 7 },
        odd: { ok: -3, failed: 'x', last: 'ok' },
        bad: { last: 'maybe' },
        '': { last: 'ok' },
      }),
    ).toEqual({
      good: { ok: 2, failed: 1, last: 'failed', at: 7 },
      odd: { ok: 0, failed: 0, last: 'ok', at: 0 },
    })
    expect(readModelRecord(null)).toEqual({})
    expect(readModelRecord([1, 2])).toEqual({})
  })
})
