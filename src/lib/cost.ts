/** Pure money math for LLM usage. Prices are USD per million tokens. */
import { formatMoney, type Locale } from '@/lib/format'

export interface TokenUsage {
  promptTokens: number
  completionTokens: number
}

export interface ModelPricing {
  /** USD per million prompt tokens. */
  promptPrice: number
  /** USD per million completion tokens. */
  completionPrice: number
}

/** Cost of one request in USD, or null when pricing is unknown. */
export function computeCostUsd(usage: TokenUsage, pricing: ModelPricing | null): number | null {
  if (pricing === null) return null
  if (usage.promptTokens < 0 || usage.completionTokens < 0) return null
  return (
    (usage.promptTokens * pricing.promptPrice + usage.completionTokens * pricing.completionPrice) /
    1_000_000
  )
}

/**
 * Format a USD amount for display. Small LLM costs need sub-cent precision:
 * amounts under a cent keep enough decimals to stay meaningful. The SHAPE of
 * the number — grouping, decimal mark, which side the sign goes — belongs to
 * the reader's language, so it is asked for (see lib/format).
 */
export function formatUsd(amount: number | null, locale: Locale = 'en'): string {
  return formatMoney(amount, locale)
}

export interface TypicalQuestion {
  /** What one ordinary question costs, in USD. */
  usd: number
  /** Roughly how many such questions a dollar buys, rounded to two
   *  significant figures; null when the model is free. */
  perDollar: number | null
}

/**
 * The price of an ordinary question with a model — the figure a newcomer needs
 * before they top up an account, stated in the unit they think in ("$1 is
 * about 600 questions") rather than per million tokens. Null when the model's
 * price is unknown.
 */
export function typicalQuestion(
  pricing: { promptPrice: number | null; completionPrice: number | null } | null,
  promptTokens: number,
  replyTokens: number,
): TypicalQuestion | null {
  if (pricing === null || pricing.promptPrice === null || pricing.completionPrice === null) {
    return null
  }
  const usd = computeCostUsd(
    { promptTokens, completionTokens: replyTokens },
    { promptPrice: pricing.promptPrice, completionPrice: pricing.completionPrice },
  )
  if (usd === null || !Number.isFinite(usd) || usd < 0) return null
  if (usd === 0) return { usd: 0, perDollar: null }
  return { usd, perDollar: roughly(1 / usd) }
}

/** Two significant figures, never below one: 588 → 590, 23.4 → 23, 0.4 → 1. */
function roughly(count: number): number {
  if (count < 1) return 1
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(count)) - 1)
  return Math.round(count / magnitude) * magnitude
}

/**
 * What one book's conversation has cost since a moment — "this visit" in the
 * assistant's header (FEAT-04). Null records are unpriced, not free: they are
 * counted separately so the header can say "≈" rather than understate.
 */
export function spendSince(
  records: readonly { bookId: string; at: number; costUsd: number | null; estimated?: boolean }[],
  bookId: string,
  since: number,
): { usd: number; count: number; approximate: boolean } {
  let usd = 0
  let count = 0
  let approximate = false
  for (const record of records) {
    if (record.bookId !== bookId || record.at < since) continue
    count += 1
    if (record.costUsd === null || record.estimated === true) approximate = true
    usd += record.costUsd ?? 0
  }
  return { usd, count, approximate }
}

/** "gpt-4o-mini" for "openai/gpt-4o-mini": the name a reader recognises. */
export function shortModelName(modelId: string): string {
  const slash = modelId.lastIndexOf('/')
  return slash === -1 ? modelId : modelId.slice(slash + 1)
}

/** What an answer carries about its price (FEAT-04). */
export interface AnswerCost {
  modelId: string
  usd: number | null
  estimated?: boolean
}

/** "$0.0018 · gpt-4o-mini" — "≈" when estimated, "—" when unpriced. */
export function costLabel(cost: AnswerCost, locale: Locale = 'en'): string {
  const price =
    cost.usd === null ? '—' : `${cost.estimated === true ? '≈' : ''}${formatUsd(cost.usd, locale)}`
  return `${price} · ${shortModelName(cost.modelId)}`
}
