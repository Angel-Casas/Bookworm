import { describe, expect, it } from 'vitest'
import { estimateTokens, estimateUsage, fitBlocksToBudget } from '../tokens'

describe('estimateTokens', () => {
  it('estimates ~4 chars per token for Latin text, rounding up', () => {
    expect(estimateTokens('')).toBe(0)
    expect(estimateTokens('abcd')).toBe(1)
    expect(estimateTokens('abcde')).toBe(2)
    expect(estimateTokens('Ça répond — déjà.')).toBe(5)
  })

  // The review's measurements, per character sent (GPT-4o mini – Claude):
  // Japanese 0.98–1.13, Arabic 0.27–0.62, English 0.17–0.34. The estimate
  // must sit at or a little above the top of each range.
  it('counts Japanese at about a token a character, as measured', () => {
    const text = '吾輩は猫である。名前はまだ無い。'.repeat(40)
    const perChar = estimateTokens(text) / text.length
    expect(perChar).toBeGreaterThanOrEqual(1.05)
    expect(perChar).toBeLessThanOrEqual(1.2)
  })
  it('counts Arabic at about half a token a character, as measured', () => {
    const text = 'كان يا ما كان في قديم الزمان رجل يحب القراءة كثيرا. '.repeat(30)
    const perChar = estimateTokens(text) / text.length
    expect(perChar).toBeGreaterThan(0.35)
    expect(perChar).toBeLessThanOrEqual(0.62)
  })
  it('counts Chinese, Korean and rare ideographs as dense too', () => {
    expect(estimateTokens('我读过的全部')).toBe(7)
    expect(estimateTokens('안녕하세요')).toBe(6)
    expect(estimateTokens('𠀀')).toBe(2)
  })
})

describe('fitBlocksToBudget', () => {
  const block = (label: string, size: number) => ({ label, text: 'x'.repeat(size) })

  it('keeps everything under budget', () => {
    const result = fitBlocksToBudget([block('a', 40), block('b', 40)], 100)
    expect(result.blocks).toHaveLength(2)
    expect(result.truncated).toBe(false)
  })
  it('truncates the overflowing block and drops the rest', () => {
    const result = fitBlocksToBudget([block('a', 400), block('b', 400)], 50)
    expect(result.blocks).toHaveLength(1)
    expect(result.blocks[0]!.text).toContain('truncated')
    expect(result.blocks[0]!.text.length).toBeLessThanOrEqual(200)
    expect(result.truncated).toBe(true)
  })
  it('cuts a Japanese block where Japanese runs out of room, not at four characters a token', () => {
    const result = fitBlocksToBudget([{ label: 'ja', text: '猫'.repeat(1000) }], 110)
    expect(result.truncated).toBe(true)
    expect(estimateTokens(result.blocks[0]!.text)).toBeLessThanOrEqual(110)
    // At four characters a token, 440 of them would have been kept.
    expect((result.blocks[0]!.text.match(/猫/g) ?? []).length).toBeLessThan(110)
  })
  it('handles zero budget', () => {
    const result = fitBlocksToBudget([block('a', 10)], 0)
    expect(result.blocks).toHaveLength(0)
    expect(result.truncated).toBe(true)
  })
})

describe('estimateUsage', () => {
  it('counts everything sent as prompt and the partial reply as completion', () => {
    expect(estimateUsage(['abcd', 'abcdefgh'], 'abcde')).toEqual({
      promptTokens: 3,
      completionTokens: 2,
      totalTokens: 5,
    })
  })
  it('handles a reply that never started', () => {
    expect(estimateUsage(['abcd'], '')).toEqual({
      promptTokens: 1,
      completionTokens: 0,
      totalTokens: 1,
    })
  })
})
