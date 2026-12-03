import { describe, expect, it } from 'vitest'
import {
  THINKING_ROOM,
  looksLikeThinking,
  roomFor,
  stripThinking,
  whyUnreadable,
} from '../thinking'

describe('looksLikeThinking', () => {
  it('knows a thinking model by its name', () => {
    expect(looksLikeThinking('upstage/solar-pro-4-thinking', 'Solar Pro 4 Thinking')).toBe(true)
    expect(looksLikeThinking('deepseek-ai/DeepSeek-R1')).toBe(true)
    expect(looksLikeThinking('deepseek-r1-distill-llama-70b')).toBe(true)
    expect(looksLikeThinking('openai/o3-mini')).toBe(true)
    expect(looksLikeThinking('qwen/qwq-32b')).toBe(true)
    expect(looksLikeThinking('x/some-model', 'Some Reasoning Model')).toBe(true)
  })
  it('does not take an ordinary one for it', () => {
    expect(looksLikeThinking('openai/gpt-4o-mini', 'GPT-4o mini')).toBe(false)
    expect(looksLikeThinking('anthropic/claude-sonnet-4')).toBe(false)
    expect(looksLikeThinking('meta/llama-3.1-405b')).toBe(false)
    expect(looksLikeThinking('openai/gpt-4o')).toBe(false)
  })
})

describe('roomFor', () => {
  it('adds room to think, only for a thinking model', () => {
    expect(roomFor(2900, false)).toBe(2900)
    expect(roomFor(2900, true)).toBe(2900 + THINKING_ROOM)
  })
})

describe('stripThinking', () => {
  it('takes the reasoning out and keeps the answer', () => {
    expect(stripThinking('<think>Let me see. {"not":"this"} [x]</think>\n{"questions":[]}')).toBe(
      '{"questions":[]}',
    )
    expect(stripThinking('<THINKING>hm</THINKING>Answer')).toBe('Answer')
    expect(stripThinking('◁think▷hm◁/think▷Answer')).toBe('Answer')
  })
  it('hides a thought still open — half a thought is not an answer', () => {
    expect(stripThinking('<think>still going, {"questions":[')).toBe('')
    expect(stripThinking('Start <think>and then')).toBe('Start ')
  })
  it('drops a reasoning prefix that only closes', () => {
    expect(stripThinking('reasoning without an opening</think>The answer')).toBe('The answer')
  })
  it('leaves an ordinary answer alone', () => {
    expect(stripThinking('Plain **answer** with [Chapter 1].')).toBe(
      'Plain **answer** with [Chapter 1].',
    )
  })
})

describe('whyUnreadable', () => {
  it('tells running out of room from saying nothing from a wrong shape', () => {
    expect(whyUnreadable('{"questions":[{"type":', 'length')).toBe('cut')
    expect(whyUnreadable('', 'stop')).toBe('empty')
    expect(whyUnreadable('<think>only thinking</think>', null)).toBe('empty')
    expect(whyUnreadable('Here are some questions in prose.', 'stop')).toBe('format')
  })
})

describe('whyUnreadable, without a finish reason', () => {
  it('calls JSON left open a reply that ran out of room', () => {
    expect(whyUnreadable('{"questions":[{"type":"choice","question":"Wh', 'stop')).toBe('cut')
    expect(whyUnreadable('{"questions":[{"type":"choice","question":"Wh', null)).toBe('cut')
    expect(whyUnreadable('Sure! Here are some questions.', 'stop')).toBe('format')
  })
})
