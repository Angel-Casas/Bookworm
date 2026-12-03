/** Pure Server-Sent-Events parsing helpers for OpenAI-style streaming. */

export interface SseExtraction {
  /** Complete `data:` payloads found in the buffer. */
  events: string[]
  /** Unconsumed tail (incomplete event) to prepend to the next chunk. */
  rest: string
}

/** Split a stream buffer into complete SSE data payloads and the leftover tail. */
export function extractSseEvents(buffer: string): SseExtraction {
  const events: string[] = []
  const normalized = buffer.replace(/\r\n/g, '\n')
  const segments = normalized.split('\n\n')
  const rest = segments.pop() ?? ''
  for (const segment of segments) {
    const dataLines = segment
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
    if (dataLines.length > 0) events.push(dataLines.join('\n'))
  }
  return { events, rest }
}

export interface ChatChunk {
  delta: string | null
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null
  /**
   * What NanoGPT says it actually charged for this request, in USD, when the
   * chunk carries it (`x_nanogpt_pricing.cost`, or `usage.cost`). This is the
   * bill, not an estimate: it includes prompt-cache discounts and the referral
   * discount that tokens × list price cannot see.
   */
  billedUsd: number | null
  done: boolean
  /** The chunk carried reasoning (`delta.reasoning` / `reasoning_content`):
   *  the model thinks before it answers (lib/thinking). Its text is not kept. */
  reasoning: boolean
  /** Why the reply ended, on its last chunk: "stop", or "length" when it ran
   *  out of room (max_tokens) before it was done. */
  finishReason: string | null
  /** An error reported inside the stream, after a 200 — it would otherwise
   *  look like an empty reply. */
  error: string | null
}

/** Interpret one SSE data payload from a chat-completions stream. */
export function parseChatChunk(data: string): ChatChunk {
  const empty = {
    delta: null,
    usage: null,
    billedUsd: null,
    reasoning: false,
    finishReason: null,
    error: null,
  }
  if (data === '[DONE]') return { ...empty, done: true }
  let parsed: unknown
  try {
    parsed = JSON.parse(data)
  } catch {
    return { ...empty, done: false }
  }
  const record = parsed as {
    choices?: Array<{
      delta?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown }
      finish_reason?: unknown
    }>
    error?: unknown
    usage?: {
      prompt_tokens?: unknown
      completion_tokens?: unknown
      total_tokens?: unknown
      cost?: unknown
    }
    x_nanogpt_pricing?: { cost?: unknown }
  }
  const content = record.choices?.[0]?.delta?.content
  const usageRaw = record.usage
  const usage =
    usageRaw && typeof usageRaw.total_tokens === 'number'
      ? {
          promptTokens: typeof usageRaw.prompt_tokens === 'number' ? usageRaw.prompt_tokens : 0,
          completionTokens:
            typeof usageRaw.completion_tokens === 'number' ? usageRaw.completion_tokens : 0,
          totalTokens: usageRaw.total_tokens,
        }
      : null
  const billedRaw = record.x_nanogpt_pricing?.cost ?? usageRaw?.cost
  const billedUsd =
    typeof billedRaw === 'number' && Number.isFinite(billedRaw) && billedRaw >= 0 ? billedRaw : null
  const delta = record.choices?.[0]?.delta
  const thought = delta?.reasoning ?? delta?.reasoning_content
  const finish = record.choices?.[0]?.finish_reason
  const errorRaw = record.error
  const error =
    typeof errorRaw === 'string'
      ? errorRaw
      : typeof errorRaw === 'object' && errorRaw !== null
        ? String((errorRaw as { message?: unknown }).message ?? 'error')
        : null
  return {
    delta: typeof content === 'string' ? content : null,
    usage,
    billedUsd,
    done: false,
    reasoning: typeof thought === 'string' && thought.length > 0,
    finishReason: typeof finish === 'string' ? finish : null,
    error,
  }
}
