/**
 * How much of a conversation goes out with the next question (BUG-07). Pure.
 *
 * Every question used to carry the whole conversation with this book, which is
 * one thread for as long as the book is on the shelf: each question cost more
 * than the last, and a long thread plus "everything I've read" could overflow
 * the model's context outright. The most recent exchanges are what a follow-up
 * question leans on, so those are kept — whole, never a question without its
 * answer — up to a share of the context and a fixed number of exchanges.
 */
import { estimateTokens } from './tokens'

/** Never more than this many question-and-answer exchanges. */
export const MAX_HISTORY_TURNS = 10
/** At most this share of the context goes to the conversation; the book
 *  gets the rest. */
export const HISTORY_SHARE = 0.3

export interface HistoryMessage {
  /** Only a question starts an exchange; anything else continues one. */
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface TrimmedHistory<T extends HistoryMessage> {
  /** The messages to send, in their original order. */
  kept: T[]
  /** Whole exchanges left out, oldest first. */
  droppedTurns: number
  /** Estimated tokens of what is kept. */
  tokens: number
}

/** The token budget for the conversation, out of the context left for input. */
export function historyBudget(contextTokens: number): number {
  return Math.max(0, Math.floor(contextTokens * HISTORY_SHARE))
}

/**
 * Keep the latest exchanges that fit. An exchange starts at a question and
 * runs to the next one, so an answer always travels with the question it
 * answered.
 */
export function trimHistory<T extends HistoryMessage>(
  messages: readonly T[],
  budgetTokens: number,
  maxTurns: number = MAX_HISTORY_TURNS,
  count: (text: string) => number = estimateTokens,
): TrimmedHistory<T> {
  // Split into exchanges, each beginning at a question. Anything before the
  // first question (there should be nothing) belongs to the first exchange.
  const turns: T[][] = []
  for (const message of messages) {
    if (message.role === 'user' || turns.length === 0) turns.push([message])
    else turns[turns.length - 1]!.push(message)
  }

  const keptTurns: T[][] = []
  let tokens = 0
  for (let i = turns.length - 1; i >= 0; i--) {
    if (keptTurns.length >= maxTurns) break
    const turn = turns[i]!
    const cost = turn.reduce((total, message) => total + count(message.content), 0)
    if (tokens + cost > budgetTokens) break
    keptTurns.unshift(turn)
    tokens += cost
  }
  return {
    kept: keptTurns.flat(),
    droppedTurns: turns.length - keptTurns.length,
    tokens,
  }
}
