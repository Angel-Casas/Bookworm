/**
 * Pure token-budget helpers. Estimates are heuristic, and depend on the script.
 *
 * "Four characters a token" is roughly right for English and badly wrong for
 * the rest of the eleven languages Bookworm speaks. Measured against NanoGPT
 * in the pre-launch review (prompt tokens reported per character sent):
 *
 *   English   0.17 (GPT-4o mini) – 0.34 (Claude)
 *   Arabic    0.27 – 0.62
 *   Japanese  0.98 – 1.13
 *
 * At a flat 0.25, a Japanese book was priced at a quarter of its cost and
 * "the whole book" could be sent at four times the room the model has. Each
 * character is now weighed by its script, erring towards the higher of the
 * measured models: a little over-estimated is a price the reader is pleasantly
 * wrong about; under-estimated is a request that fails.
 */

/** Latin and its punctuation, digits, spaces: the old four-to-a-token. */
const LATIN = 0.25
/** Chinese, Japanese and Korean: about a token a character, or more. */
const CJK = 1.1
/** Other scripts — Cyrillic, Greek, Arabic, Hebrew, Devanagari, Thai… */
const OTHER = 0.5

/** Kept for the Latin case: four characters a token. */
export const CHARS_PER_TOKEN = 1 / LATIN

function weight(code: number): number {
  if (code < 0x0370) return LATIN // ASCII, Latin-1, Latin Extended, IPA
  if (code >= 0x2000 && code <= 0x2bff) return LATIN // punctuation, symbols, arrows
  if (
    (code >= 0x2e80 && code <= 0x9fff) || // CJK radicals and punctuation, kana, ideographs
    (code >= 0xac00 && code <= 0xd7af) || // Hangul
    (code >= 0xf900 && code <= 0xfaff) || // compatibility ideographs
    (code >= 0xff00 && code <= 0xffef) // full-width forms
  ) {
    return CJK
  }
  // Each half of a surrogate pair: rare ideographs and emoji, a CJK weight in all.
  if (code >= 0xd800 && code <= 0xdfff) return CJK / 2
  return OTHER
}

/** Rough token count for a text, by script. Deterministic; errs slightly high. */
export function estimateTokens(text: string): number {
  let total = 0
  for (let index = 0; index < text.length; index += 1) total += weight(text.charCodeAt(index))
  return Math.ceil(total)
}

export interface TextBlock {
  label: string
  text: string
}

export interface FitResult {
  blocks: TextBlock[]
  truncated: boolean
  estimatedTokens: number
}

const TRUNCATION_MARKER = '\n[… truncated to fit the model context …]'

/**
 * Fit blocks into a token budget, preserving order and priority (earlier blocks
 * win). A block that partially fits is truncated with an ellipsis marker; later
 * blocks are dropped entirely. Counted in tokens, by script, so a Japanese
 * chapter is cut where a Japanese chapter runs out of room.
 */
export function fitBlocksToBudget(blocks: TextBlock[], maxTokens: number): FitResult {
  const budget = Math.max(0, maxTokens)
  const kept: TextBlock[] = []
  let used = 0
  let truncated = false

  for (const block of blocks) {
    const remaining = budget - used
    if (remaining <= 0) {
      truncated = true
      break
    }
    const tokens = estimateTokens(block.text)
    if (tokens <= remaining) {
      kept.push(block)
      used += tokens
      continue
    }
    // Cut at the share of the text that fits, at this block's own density.
    const perChar = tokens / block.text.length
    const room = remaining - estimateTokens(TRUNCATION_MARKER)
    const sliceLength = room > 0 ? Math.floor(room / perChar) : 0
    if (sliceLength > 0) {
      kept.push({ label: block.label, text: block.text.slice(0, sliceLength) + TRUNCATION_MARKER })
      used = budget
    }
    truncated = true
    break
  }

  return { blocks: kept, truncated, estimatedTokens: used }
}

export interface EstimatedUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

/**
 * Usage for a reply that never reported its own: one the reader stopped, or
 * one cut off by a dropped connection. NanoGPT has billed the prompt and
 * whatever was generated, but the stream ended before its `usage` arrived,
 * so the tokens are estimated from what was sent and what came back.
 */
export function estimateUsage(sentTexts: readonly string[], reply: string): EstimatedUsage {
  const promptTokens = sentTexts.reduce((total, text) => total + estimateTokens(text), 0)
  const completionTokens = estimateTokens(reply)
  return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens }
}
