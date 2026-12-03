import { describe, expect, it } from 'vitest'
import { extractSseEvents, parseChatChunk } from '../sse'

describe('extractSseEvents', () => {
  it('extracts complete events and keeps the incomplete tail', () => {
    const { events, rest } = extractSseEvents('data: one\n\ndata: two\n\ndata: par')
    expect(events).toEqual(['one', 'two'])
    expect(rest).toBe('data: par')
  })
  it('handles CRLF and multi-line data', () => {
    const { events } = extractSseEvents('data: a\r\ndata: b\r\n\r\n')
    expect(events).toEqual(['a\nb'])
  })
  it('ignores non-data lines (comments, event names)', () => {
    const { events } = extractSseEvents(': keepalive\n\nevent: ping\ndata: x\n\n')
    expect(events).toEqual(['x'])
  })
})

describe('parseChatChunk', () => {
  it('detects the DONE sentinel', () => {
    expect(parseChatChunk('[DONE]').done).toBe(true)
  })
  it('extracts content deltas', () => {
    const chunk = parseChatChunk('{"choices":[{"delta":{"content":"Hi"}}]}')
    expect(chunk.delta).toBe('Hi')
    expect(chunk.done).toBe(false)
  })
  it('extracts usage from the final chunk', () => {
    const chunk = parseChatChunk(
      '{"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}',
    )
    expect(chunk.usage).toEqual({ promptTokens: 10, completionTokens: 5, totalTokens: 15 })
  })
  it('reads what NanoGPT billed from x_nanogpt_pricing', () => {
    const chunk = parseChatChunk(
      '{"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"x_nanogpt_pricing":{"amount":0.0000618,"currency":"USD","cost":0.0000618}}',
    )
    expect(chunk.billedUsd).toBe(0.0000618)
  })
  it('falls back to usage.cost for the bill', () => {
    const chunk = parseChatChunk(
      '{"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15,"cost":0.0002}}',
    )
    expect(chunk.billedUsd).toBe(0.0002)
  })
  it('has no bill when none is reported, or when it is not a usable number', () => {
    expect(parseChatChunk('{"choices":[{"delta":{"content":"Hi"}}]}').billedUsd).toBeNull()
    expect(parseChatChunk('{"x_nanogpt_pricing":{"cost":"0.1"}}').billedUsd).toBeNull()
    expect(parseChatChunk('{"x_nanogpt_pricing":{"cost":-1}}').billedUsd).toBeNull()
  })
  it('survives malformed JSON', () => {
    expect(parseChatChunk('not json').delta).toBeNull()
  })
})

describe('what a chunk says about the reply (2026-11-30)', () => {
  it('notices reasoning, under either name, without keeping it', () => {
    const a = parseChatChunk(
      JSON.stringify({ choices: [{ delta: { reasoning: 'Let me think' } }] }),
    )
    expect(a.reasoning).toBe(true)
    expect(a.delta).toBeNull()
    expect(
      parseChatChunk(JSON.stringify({ choices: [{ delta: { reasoning_content: 'hm' } }] }))
        .reasoning,
    ).toBe(true)
    expect(
      parseChatChunk(JSON.stringify({ choices: [{ delta: { content: 'hi' } }] })).reasoning,
    ).toBe(false)
  })
  it('says why the reply ended', () => {
    expect(
      parseChatChunk(JSON.stringify({ choices: [{ delta: {}, finish_reason: 'length' }] }))
        .finishReason,
    ).toBe('length')
    expect(
      parseChatChunk(JSON.stringify({ choices: [{ delta: { content: 'x' } }] })).finishReason,
    ).toBeNull()
  })
  it('catches an error inside the stream', () => {
    expect(parseChatChunk(JSON.stringify({ error: { message: 'Upstream error' } })).error).toBe(
      'Upstream error',
    )
    expect(parseChatChunk(JSON.stringify({ error: 'busy' })).error).toBe('busy')
    expect(parseChatChunk('[DONE]').error).toBeNull()
  })
})
