/**
 * NanoGPT HTTP client (OpenAI-compatible API). All network side effects for
 * the LLM live here; parsing logic is pure and lives in src/lib/sse.ts.
 */
import { providerDetail } from '@/lib/failure'
import { roomFor } from '@/lib/thinking'
import { NANOGPT_ACCOUNT_API_BASE, NANOGPT_API_BASE, RESERVED_COMPLETION_TOKENS } from '@/config'
import { hasVariablePrice, isSelectableModel } from '@/lib/modelIndex'
import { extractSseEvents, parseChatChunk } from '@/lib/sse'
import type { ChatMessage } from '@/lib/prompt'

export class NanoGptError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** What NanoGPT itself said about the refusal (lib/failure providerDetail). */
    readonly detail: string | null = null,
  ) {
    super(message)
    this.name = 'NanoGptError'
  }
}

export interface NanoModel {
  id: string
  name: string
  contextLength: number | null
  /** USD per million tokens. */
  promptPrice: number | null
  completionPrice: number | null
  /** The model reads images (`capabilities.vision`); null where the list did
   *  not say (ADR-056). */
  vision?: boolean | null
}

interface RawModel {
  id?: unknown
  name?: unknown
  context_length?: unknown
  pricing?: { prompt?: unknown; completion?: unknown }
  capabilities?: { vision?: unknown }
}

/** A part of a message: words, or an image (a data: URL — PNG, JPEG or WebP). */
export type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

/** A message as sent: a chat message, or one carrying an image too. */
export interface OutgoingMessage {
  role: ChatMessage['role']
  content: string | ContentPart[]
}

const OFFLINE_MESSAGE = 'Could not reach NanoGPT. Check your internet connection and try again.'

async function safeFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch {
    throw new NanoGptError(OFFLINE_MESSAGE, null)
  }
}

export async function listModels(): Promise<NanoModel[]> {
  const response = await safeFetch(`${NANOGPT_API_BASE}/models?detailed=true`)
  if (!response.ok) {
    throw new NanoGptError(`Could not load model list (HTTP ${response.status}).`, response.status)
  }
  const payload = (await response.json()) as { data?: RawModel[] }
  const models: NanoModel[] = []
  for (const raw of payload.data ?? []) {
    if (typeof raw.id !== 'string') continue
    // Support assistants and the like are not books' models — drop them here,
    // so nothing downstream can offer, pin or restore one.
    if (!isSelectableModel({ id: raw.id })) continue
    // The auto model reports zeroes because its price depends on what it
    // picks; carrying those through would price a message at nothing.
    const varies = hasVariablePrice(raw.id)
    models.push({
      id: raw.id,
      name: typeof raw.name === 'string' ? raw.name : raw.id,
      contextLength: typeof raw.context_length === 'number' ? raw.context_length : null,
      promptPrice: !varies && typeof raw.pricing?.prompt === 'number' ? raw.pricing.prompt : null,
      completionPrice:
        !varies && typeof raw.pricing?.completion === 'number' ? raw.pricing.completion : null,
      vision: typeof raw.capabilities?.vision === 'boolean' ? raw.capabilities.vision : null,
    })
  }
  return models
}

export interface ChatUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface StreamChatOptions {
  apiKey: string
  model: string
  messages: readonly OutgoingMessage[]
  onDelta: (text: string) => void
  signal?: AbortSignal
  /**
   * The longest ANSWER the model may write. Defaults to the room the context
   * budget already reserves for an answer, so a model that loops or rambles
   * cannot spend past what the estimate assumed.
   */
  maxTokens?: number
  /** The model reasons before it answers: give it room to (lib/thinking). */
  thinking?: boolean
}

export interface StreamResult {
  usage: ChatUsage | null
  /** What NanoGPT reported charging, when it said; see lib/sse. */
  billedUsd: number | null
  /** "length" when the reply ran out of room before it was done. */
  finishReason: string | null
  /** The model sent reasoning: it is a thinking model, whatever its name. */
  reasoned: boolean
}

/** A max_tokens every model on NanoGPT accepts. */
const SAFE_CAP = 4000

async function openStream(options: StreamChatOptions, maxTokens: number): Promise<Response> {
  return safeFetch(`${NANOGPT_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: maxTokens,
    }),
    signal: options.signal ?? null,
  })
}

/** Stream a chat completion; resolves with usage (and the bill) when the stream ends. */
export async function streamChat(options: StreamChatOptions): Promise<StreamResult> {
  const answer = options.maxTokens ?? RESERVED_COMPLETION_TOKENS
  // Caps are generous; a model whose output limit is lower refuses with a
  // 400, and a refused request is not billed — so step down and ask again:
  // the full room, then the answer's own cap, then a cap every model takes.
  const caps = [
    ...new Set([roomFor(answer, options.thinking === true), answer, Math.min(answer, SAFE_CAP)]),
  ]
  let response = await openStream(options, caps[0]!)
  for (const cap of caps.slice(1)) {
    if (response.status !== 400) break
    await response.text().catch(() => '')
    response = await openStream(options, cap)
  }

  if (!response.ok || response.body === null) {
    const detail = await response.text().catch(() => '')
    const friendly =
      response.status === 401 || response.status === 403
        ? 'Your NanoGPT API key was rejected. Check it in Settings.'
        : response.status === 402
          ? 'Your NanoGPT balance appears to be empty.'
          : `The model request failed (HTTP ${response.status}). ${detail.slice(0, 200)}`
    throw new NanoGptError(friendly, response.status, providerDetail(detail))
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let usage: ChatUsage | null = null
  let billedUsd: number | null = null
  let finishReason: string | null = null
  let reasoned = false
  const result = (): StreamResult => ({ usage, billedUsd, finishReason, reasoned })

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const { events, rest } = extractSseEvents(buffer)
    buffer = rest
    for (const event of events) {
      const chunk = parseChatChunk(event)
      // An error after the 200 — the provider gave up mid-reply. Said as an
      // error, with its words, rather than passed off as an empty answer.
      if (chunk.error !== null) {
        throw new NanoGptError(
          `The model stopped with an error: ${chunk.error}`,
          502,
          providerDetail(JSON.stringify({ error: { message: chunk.error } })),
        )
      }
      if (chunk.reasoning) reasoned = true
      if (chunk.finishReason !== null) finishReason = chunk.finishReason
      if (chunk.delta) options.onDelta(chunk.delta)
      if (chunk.usage) usage = chunk.usage
      if (chunk.billedUsd !== null) billedUsd = chunk.billedUsd
      if (chunk.done) return result()
    }
  }
  return result()
}

export interface Balance {
  usdBalance: number
}

/** Fetch the account balance (separate legacy endpoint using x-api-key auth). */
export async function checkBalance(apiKey: string): Promise<Balance> {
  const response = await safeFetch(`${NANOGPT_ACCOUNT_API_BASE}/check-balance`, {
    method: 'POST',
    headers: { 'x-api-key': apiKey },
  })
  if (!response.ok) {
    throw new NanoGptError(`Balance check failed (HTTP ${response.status}).`, response.status)
  }
  const payload = (await response.json()) as { usd_balance?: unknown }
  const parsed = Number.parseFloat(String(payload.usd_balance))
  if (!Number.isFinite(parsed)) {
    throw new NanoGptError('Balance response was not understood.', null)
  }
  return { usdBalance: parsed }
}
