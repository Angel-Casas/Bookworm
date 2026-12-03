import { describe, expect, it } from 'vitest'
import {
  historyBudget,
  HISTORY_SHARE,
  MAX_HISTORY_TURNS,
  trimHistory,
  type HistoryMessage,
} from '../history'

const words = (text: string) => text.split(' ').length
const thread = (turns: number): HistoryMessage[] =>
  Array.from({ length: turns }, (_, i) => [
    { role: 'user' as const, content: `question ${i}` },
    { role: 'assistant' as const, content: `answer number ${i}` },
  ]).flat()

describe('trimHistory', () => {
  it('sends a short conversation whole', () => {
    const messages = thread(3)
    const result = trimHistory(messages, 1000, MAX_HISTORY_TURNS, words)
    expect(result.kept).toEqual(messages)
    expect(result.droppedTurns).toBe(0)
    expect(result.tokens).toBe(3 * (2 + 3))
  })

  it('keeps the latest exchanges that fit, in order', () => {
    // Each exchange is 5 "tokens"; 12 fits two of them.
    const result = trimHistory(thread(4), 12, MAX_HISTORY_TURNS, words)
    expect(result.kept.map((m) => m.content)).toEqual([
      'question 2',
      'answer number 2',
      'question 3',
      'answer number 3',
    ])
    expect(result.droppedTurns).toBe(2)
  })

  it('never sends a question without its answer', () => {
    // 7 fits one exchange and a half — the half is left behind.
    const result = trimHistory(thread(3), 7, MAX_HISTORY_TURNS, words)
    expect(result.kept.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('stops at a fixed number of exchanges however large the context', () => {
    const result = trimHistory(thread(25), 1_000_000, MAX_HISTORY_TURNS, words)
    expect(result.kept.length).toBe(MAX_HISTORY_TURNS * 2)
    expect(result.droppedTurns).toBe(25 - MAX_HISTORY_TURNS)
    expect(result.kept[result.kept.length - 1]?.content).toBe('answer number 24')
  })

  it('sends nothing when nothing fits, rather than half an exchange', () => {
    expect(trimHistory(thread(2), 3, MAX_HISTORY_TURNS, words).kept).toEqual([])
  })

  it('keeps an answer that was cut off with its question', () => {
    const messages: HistoryMessage[] = [
      { role: 'user', content: 'one' },
      { role: 'assistant', content: '' },
    ]
    expect(trimHistory(messages, 100, MAX_HISTORY_TURNS, words).kept).toEqual(messages)
  })

  it('handles an empty conversation', () => {
    expect(trimHistory([], 100)).toEqual({ kept: [], droppedTurns: 0, tokens: 0 })
  })
})

describe('historyBudget', () => {
  it('gives the conversation a share of the context and the book the rest', () => {
    expect(historyBudget(100_000)).toBe(Math.floor(100_000 * HISTORY_SHARE))
    expect(historyBudget(-5)).toBe(0)
  })
})
