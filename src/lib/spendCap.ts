/**
 * The reader's limit on a single question.
 *
 * Scope is a multiplier: "Everything I've read" near the end of a long novel
 * on a strong model is a dollar or more per question, and the only thing that
 * said so was a small estimate beside the menu. A question priced over the
 * reader's limit asks for a second press before it is sent — once per
 * question, not once per session, because the limit is about this one.
 */

/** Five cents: dozens of ordinary questions, never a whole-book one unnoticed. */
export const DEFAULT_MESSAGE_CAP_USD = 0.05

/**
 * A stored or typed limit, made sensible. Null means "never ask"; anything
 * that is not a non-negative number falls back to the default.
 */
export function normalizeMessageCap(value: unknown): number | null {
  if (value === null) return null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length === 0) return null
    return normalizeMessageCap(Number(trimmed.replace(',', '.')))
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return DEFAULT_MESSAGE_CAP_USD
  }
  return value
}

/**
 * Whether this send must be confirmed first. An unknown price cannot be judged
 * against a limit, so it does not ask — the estimate beside it already says
 * that the price is unknown.
 */
export function needsConfirmation(costUsd: number | null, capUsd: number | null): boolean {
  return capUsd !== null && costUsd !== null && costUsd > capUsd
}
