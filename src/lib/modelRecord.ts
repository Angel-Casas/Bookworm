/**
 * Which models have managed to write a quiz or a set of flashcards — kept on
 * this device, so a model that cannot is not paid for twice. Pure.
 *
 * Angel, 2026-12-03: a Llama model answered a quiz request in a form Bookworm
 * cannot play, and the only offer was "Try again" — the same model, the same
 * request, the same money for, most likely, the same reply. A model that
 * answers in prose once usually does again. So each outcome is noted, and
 * from then on: when a reply cannot be read, the model that last managed it
 * is offered first; when a quiz or deck is set up with a model that failed
 * last time, the reader is told before anything is spent.
 *
 * Only a reply in the wrong FORM counts against a model. A reply cut off
 * (out of room) or empty is the request's trouble, not the model's — and a
 * second try with more room is the right answer to it.
 */

export interface ModelOutcome {
  /** Times a quiz or deck came back in a form Bookworm could use. */
  ok: number
  /** Times it came back in a form it could not. */
  failed: number
  /** The latest of the two, and when. */
  last: 'ok' | 'failed'
  at: number
}

export type ModelRecord = Record<string, ModelOutcome>

/** The record after one more outcome for a model. */
export function noteOutcome(
  record: ModelRecord,
  modelId: string,
  ok: boolean,
  now: number,
): ModelRecord {
  const id = modelId.trim()
  if (!id) return record
  const before = record[id] ?? { ok: 0, failed: 0, last: 'ok', at: 0 }
  return {
    ...record,
    [id]: {
      ok: before.ok + (ok ? 1 : 0),
      failed: before.failed + (ok ? 0 : 1),
      last: ok ? 'ok' : 'failed',
      at: now,
    },
  }
}

/** The model's last attempt came back in a form that could not be used. */
export function failedLastTime(record: ModelRecord, modelId: string): boolean {
  return record[modelId.trim()]?.last === 'failed'
}

/**
 * The model to offer instead of `current`: the one that most recently
 * managed it, else the app's default — never `current` itself, and never one
 * whose last try failed. Null when there is nothing better to offer.
 */
export function modelToSuggest(
  record: ModelRecord,
  current: string,
  fallback: string,
): string | null {
  const worked = Object.entries(record)
    .filter(([id, outcome]) => id !== current && outcome.last === 'ok')
    .sort((a, b) => b[1].at - a[1].at)
  if (worked[0]) return worked[0][0]
  if (fallback && fallback !== current && !failedLastTime(record, fallback)) return fallback
  return null
}

/** Read the record back from storage, keeping only entries that make sense. */
export function readModelRecord(value: unknown): ModelRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: ModelRecord = {}
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!id || !raw || typeof raw !== 'object') continue
    const entry = raw as Partial<ModelOutcome>
    const count = (n: unknown): number =>
      typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0
    if (entry.last !== 'ok' && entry.last !== 'failed') continue
    out[id] = {
      ok: count(entry.ok),
      failed: count(entry.failed),
      last: entry.last,
      at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : 0,
    }
  }
  return out
}
