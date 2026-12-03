import { describe, expect, it } from 'vitest'
import {
  computeCostUsd,
  costLabel,
  formatUsd,
  shortModelName,
  spendSince,
  typicalQuestion,
} from '../cost'

describe('computeCostUsd', () => {
  const pricing = { promptPrice: 0.5, completionPrice: 1.5 }

  it('computes prompt + completion cost per million tokens', () => {
    expect(computeCostUsd({ promptTokens: 1_000_000, completionTokens: 0 }, pricing)).toBe(0.5)
    expect(computeCostUsd({ promptTokens: 420, completionTokens: 6 }, pricing)).toBeCloseTo(
      0.000219,
      9,
    )
  })
  it('returns null without pricing or with nonsense usage', () => {
    expect(computeCostUsd({ promptTokens: 10, completionTokens: 10 }, null)).toBeNull()
    expect(computeCostUsd({ promptTokens: -1, completionTokens: 0 }, pricing)).toBeNull()
  })
})

describe('formatUsd', () => {
  it('uses more decimals for smaller amounts', () => {
    expect(formatUsd(12.3456)).toBe('$12.35')
    expect(formatUsd(0.1234)).toBe('$0.12')
    expect(formatUsd(0.0234)).toBe('$0.0234')
    expect(formatUsd(0.000219)).toBe('$0.000219')
  })
  it('handles edge cases', () => {
    expect(formatUsd(0)).toBe('$0.00')
    expect(formatUsd(null)).toBe('—')
    expect(formatUsd(Number.NaN)).toBe('—')
    expect(formatUsd(-5)).toBe('—')
  })
})

describe('typicalQuestion', () => {
  it('prices an ordinary question and says what a dollar buys', () => {
    // A mini-class model: $0.15 / $0.60 per million, 9000 in and 600 out.
    const q = typicalQuestion({ promptPrice: 0.15, completionPrice: 0.6 }, 9000, 600)
    expect(q?.usd).toBeCloseTo(0.00171, 6)
    expect(q?.perDollar).toBe(580)
  })

  it('rounds what a dollar buys to two significant figures', () => {
    expect(typicalQuestion({ promptPrice: 3, completionPrice: 15 }, 9000, 600)?.perDollar).toBe(28)
    expect(
      typicalQuestion({ promptPrice: 0.01, completionPrice: 0.01 }, 9000, 600)?.perDollar,
    ).toBe(10000)
  })

  it('says at least one question when a dollar buys less', () => {
    expect(typicalQuestion({ promptPrice: 200, completionPrice: 600 }, 9000, 600)?.perDollar).toBe(
      1,
    )
  })

  it('has no count for a free model', () => {
    expect(typicalQuestion({ promptPrice: 0, completionPrice: 0 }, 9000, 600)).toEqual({
      usd: 0,
      perDollar: null,
    })
  })

  it('knows nothing when the price is unknown', () => {
    expect(typicalQuestion(null, 9000, 600)).toBeNull()
    expect(typicalQuestion({ promptPrice: null, completionPrice: 1 }, 9000, 600)).toBeNull()
  })
})

describe('spendSince', () => {
  const records = [
    { bookId: 'a', at: 100, costUsd: 0.001 },
    { bookId: 'a', at: 200, costUsd: 0.002 },
    { bookId: 'b', at: 250, costUsd: 0.5 },
    { bookId: 'a', at: 300, costUsd: null },
  ]

  it('adds this book’s spend since the moment', () => {
    expect(spendSince(records.slice(0, 3), 'a', 150)).toEqual({
      usd: 0.002,
      count: 1,
      approximate: false,
    })
  })

  it('says when an unpriced or estimated one is in it', () => {
    expect(spendSince(records, 'a', 150)).toEqual({ usd: 0.002, count: 2, approximate: true })
    expect(
      spendSince([{ bookId: 'a', at: 1, costUsd: 0.1, estimated: true }], 'a', 0).approximate,
    ).toBe(true)
  })

  it('is nothing for a book with nothing', () => {
    expect(spendSince(records, 'c', 0)).toEqual({ usd: 0, count: 0, approximate: false })
  })
})

describe('shortModelName', () => {
  it('keeps the part after the provider', () => {
    expect(shortModelName('openai/gpt-4o-mini')).toBe('gpt-4o-mini')
    expect(shortModelName('anthropic/claude/x')).toBe('x')
    expect(shortModelName('local-model')).toBe('local-model')
  })
})

describe('costLabel', () => {
  it('says the price and the model', () => {
    expect(costLabel({ modelId: 'openai/gpt-4o-mini', usd: 0.0123 })).toBe('$0.0123 · gpt-4o-mini')
    expect(costLabel({ modelId: 'x/y', usd: 0.0123, estimated: true })).toBe('≈$0.0123 · y')
    expect(costLabel({ modelId: 'x/y', usd: null })).toBe('— · y')
  })
})
