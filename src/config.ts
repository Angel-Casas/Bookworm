/** App-wide constants. */

/**
 * Where a reader is sent to make a NanoGPT account.
 *
 * It carries the project owner's invitation code, and a reader who arrives
 * through it pays 5% LESS on every model call, for as long as the account
 * lasts. NanoGPT returns a small share to the project, which is the only
 * income Bookworm has — there is no subscription, no account and nothing to
 * sell. The app says both halves of that plainly next to the link
 * (`settings.referral`) rather than passing a referral off as a plain URL.
 */
export const NANOGPT_SIGNUP_URL = 'https://nano-gpt.com/r/BnfJfghE'

/**
 * Where the key itself is made. No referral to carry — a reader is signed in
 * by the time they are here, and the page only exists once they are.
 */
export const NANOGPT_API_KEYS_URL = 'https://nano-gpt.com/api'

/** The repository. The support overlay opens issues at `<this>/issues/new`. */
export const GITHUB_REPO_URL = 'https://github.com/Angel-Casas/Bookworm'

export const NANOGPT_API_BASE = 'https://nano-gpt.com/api/v1'

/** Older account endpoints (e.g. check-balance) live outside /v1. */
export const NANOGPT_ACCOUNT_API_BASE = 'https://nano-gpt.com/api'

/**
 * Tokens reserved for the model's answer inside the context window — and the
 * answer's cap (`max_tokens`), so the reservation is never overdrawn.
 */
export const RESERVED_COMPLETION_TOKENS = 4000

/**
 * What an ordinary answer runs to, for pricing a question before it is sent.
 * Measured in the pre-launch review: 50–200 tokens from a small model, 200–700
 * from a large one on the same questions.
 */
export const TYPICAL_REPLY_TOKENS = 600

/**
 * What an ordinary question sends: the chapter so far plus the conversation.
 * Measured in the pre-launch review — gpt-4o-mini questions about a
 * Frankenstein chapter billed $0.0017 each, which is about 9,000 tokens in at
 * its price. Used only to say what a question costs before any is asked.
 */
export const TYPICAL_PROMPT_TOKENS = 9000

/**
 * The model a new reader starts with, so that pasting a key is the last step
 * rather than the second-to-last. Chosen in the pre-launch review: as accurate
 * as Sonnet-class on questions about a book, never spoiled, answers the right
 * length, at about a twentieth of the price. Any book or the reader can pick
 * another.
 */
export const DEFAULT_MODEL_ID = 'openai/gpt-4o-mini'

/** Fallback context budget (tokens) when the selected model's window is unknown. */
export const DEFAULT_CONTEXT_TOKENS = 60000
