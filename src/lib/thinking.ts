/**
 * Thinking models (2026-11-30, Angel's quiz with "Solar Pro 4 Thinking").
 *
 * A model that reasons before it answers spends output tokens on the
 * reasoning — NanoGPT streams it apart from the answer (`delta.reasoning`)
 * but bills it as output, and it draws on the same `max_tokens`. Bookworm's
 * caps were sized for the answer alone: 2,900 for a ten-question quiz, 300 to
 * mark an answer. A thinking model could spend them all thinking and send
 * back a quiz cut off half-way, or nothing at all — paid for, unplayable.
 *
 * So a thinking model gets room to think on top of the answer's cap. Room
 * costs nothing unless it is used: the cap is a ceiling, the bill is what is
 * written. And some models write their reasoning INTO the answer between
 * <think> tags; that is taken out before anything is read or shown.
 *
 * Pure.
 */

import { leftOpen } from './looseJson'

/** Extra output a thinking model may spend reasoning, on top of the answer's cap. */
export const THINKING_ROOM = 16000

/**
 * Whether a model reasons before it answers, by what it is called. Not the
 * last word — a model seen reasoning is remembered as one (stores/settings) —
 * but enough that the first request already has room.
 */
export function looksLikeThinking(id: string, name = ''): boolean {
  const said = `${id} ${name}`.toLowerCase()
  return /think|reason|\bqwq\b|deepseek-r1|(^|[/\s_-])r1([\s_:-]|$)|(^|[/\s_-])o[1345](-mini|-pro)?([\s_:-]|$)/.test(
    said,
  )
}

/** The cap for a reply: the answer's own, and room to think if it will. */
export function roomFor(answerTokens: number, thinking: boolean): number {
  return thinking ? answerTokens + THINKING_ROOM : answerTokens
}

const BLOCKS: readonly [string, string][] = [
  ['<think>', '</think>'],
  ['<thinking>', '</thinking>'],
  ['<reasoning>', '</reasoning>'],
  ['◁think▷', '◁/think▷'],
]

/**
 * The answer without reasoning written into it. A block still open (the
 * model is mid-thought, or was cut off thinking) hides everything after its
 * start — half a thought is not an answer.
 */
export function stripThinking(text: string): string {
  let out = text
  for (const [open, close] of BLOCKS) {
    for (;;) {
      const start = out.toLowerCase().indexOf(open.toLowerCase())
      if (start === -1) break
      const end = out.toLowerCase().indexOf(close.toLowerCase(), start + open.length)
      out = end === -1 ? out.slice(0, start) : out.slice(0, start) + out.slice(end + close.length)
    }
    // A closing tag with no opening one: some models start mid-thought.
    const orphan = out.toLowerCase().indexOf(close.toLowerCase())
    if (orphan !== -1) out = out.slice(orphan + close.length)
  }
  return out.replace(/^\s+/, '')
}

/** Why a reply that should have been a quiz (or a mark, or a list) is not one. */
export type UnreadableReason = 'cut' | 'empty' | 'format'

export function whyUnreadable(reply: string, finishReason: string | null): UnreadableReason {
  const answer = stripThinking(reply)
  // Not every provider says "length" when it stops a reply for room; JSON
  // left open says it for them.
  if (finishReason === 'length' || leftOpen(answer)) return 'cut'
  return answer.trim().length === 0 ? 'empty' : 'format'
}
