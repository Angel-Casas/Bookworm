/**
 * Reading the reader's handwriting into words (ADR-056).
 *
 * An ink card is a drawing; what it says, if anything, is locked in it — it
 * cannot be searched, sent to the assistant, or exported as text. One request
 * to a model that reads images unlocks it: the card goes as a picture, the
 * words come back into the annotation's Write page, for the reader to check
 * and keep. Nothing is saved without them.
 *
 * Pure: which model, what is asked, and what is kept of the answer.
 */
import type { ChatMessage } from '@/lib/prompt'
import { stripThinking } from '@/lib/thinking'

export interface VisionCandidate {
  id: string
  name: string
  promptPrice: number | null
  completionPrice: number | null
  vision?: boolean | null
}

/**
 * The model to read with: the first of the reader's own choices (the book's
 * model, their default, their favourites) that reads images; failing that,
 * the cheapest that does. Null when no model in the list says it can.
 */
export function pickVisionModel<T extends VisionCandidate>(
  models: readonly T[],
  preferred: readonly (string | null | undefined)[],
): T | null {
  const byId = new Map(models.map((model) => [model.id, model]))
  for (const id of preferred) {
    const model = id ? byId.get(id) : undefined
    if (model?.vision === true) return model
  }
  const price = (model: T): number =>
    model.promptPrice === null || model.completionPrice === null
      ? Number.POSITIVE_INFINITY
      : model.promptPrice + model.completionPrice
  const seeing = models.filter((model) => model.vision === true)
  return seeing.reduce<T | null>(
    (best, model) => (!best || price(model) < price(best) ? model : best),
    null,
  )
}

export const HANDWRITING_SYSTEM = [
  'You read handwriting. The image is a note a reader wrote by hand in the margin of a book they are reading.',
  'Transcribe the handwritten words exactly as written, in the language they are written in, keeping line breaks. Do not correct, translate, summarise or comment.',
  'Write a word you cannot read as [?].',
  'If there are no words — only a drawing — reply with a short description of it in square brackets, such as [a sketch of a river].',
  'Reply with the transcription only.',
].join('\n')

export const HANDWRITING_ASK = 'Transcribe this note.'

/** What is sent: the instruction, and the card as an image. */
export function buildHandwritingMessages(imageDataUrl: string): {
  messages: (
    | ChatMessage
    | {
        role: 'user'
        content: (
          { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
        )[]
      }
  )[]
  /** The words of it, for estimating what was spent when the provider does not say. */
  texts: string[]
} {
  return {
    messages: [
      { role: 'system', content: HANDWRITING_SYSTEM },
      {
        role: 'user',
        content: [
          { type: 'text', text: HANDWRITING_ASK },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
    texts: [HANDWRITING_SYSTEM, HANDWRITING_ASK],
  }
}

/**
 * What is kept of the answer: no reasoning, no code fence or quotation marks
 * wrapped around it, no "Transcription:" label. Null for nothing.
 */
export function cleanTranscription(raw: string): string | null {
  let text = stripThinking(raw).trim()
  const fenced = /^```[a-z]*\n([\s\S]*?)\n?```$/i.exec(text)
  if (fenced) text = (fenced[1] ?? '').trim()
  text = text.replace(/^(transcription|transcript|text)\s*:\s*/i, '').trim()
  if (/^["“].*["”]$/s.test(text)) text = text.slice(1, -1).trim()
  return text.length > 0 ? text : null
}
