/**
 * A problem report the reader can read before they send it (LAUNCH-05). Pure.
 *
 * Bookworm has no telemetry and will not grow any; when something goes wrong
 * the only way we hear of it is a reader filing an issue. This is what makes
 * that issue useful: the version, the browser, the screen, how the library is
 * made up (counts, never titles), the storage situation, and the last few
 * errors — scrubbed of anything that could be the reader's: their key, their
 * books' titles, their words.
 */

export interface DiagnosticEntry {
  at: number
  kind: 'error' | 'rejection' | 'warn'
  message: string
}

export interface DiagnosticFacts {
  version: string
  commit: string
  builtAt: string
  userAgent: string
  screen: { width: number; height: number; ratio: number }
  language: string
  /** 'installed' or 'tab'. */
  displayMode: string
  persisted: boolean | null
  storage: { usage: number; quota: number } | null
  books: { epub: number; pdf: number }
  lastFailure: string | null
  errors: readonly DiagnosticEntry[]
  now: number
}

export const MAX_ENTRIES = 10
const MAX_MESSAGE = 200

/**
 * What an error message may keep. Anything quoted is replaced — Bookworm's
 * own messages quote a file name or a title — as is anything that looks like
 * a key or a token, and blob addresses.
 */
export function scrubMessage(text: string): string {
  return text
    .replace(/[“"‘'«「][^”"’'»」]{0,300}[”"’'»」]/g, '“…”')
    .replace(/\bsk-[A-Za-z0-9_-]{6,}/g, '[key]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/blob:[^\s)]+/g, 'blob:…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE)
}

/** Keeps the latest entries only, scrubbed on the way in. */
export function pushEntry(
  ring: readonly DiagnosticEntry[],
  entry: DiagnosticEntry,
  max = MAX_ENTRIES,
): DiagnosticEntry[] {
  const next = [...ring, { ...entry, message: scrubMessage(entry.message) }]
  return next.slice(Math.max(0, next.length - max))
}

function mb(bytes: number): string {
  return `${Math.round(bytes / 1e5) / 10} MB`
}

/** The report, as plain text: what is copied and what is shown before copying. */
export function formatReport(facts: DiagnosticFacts): string {
  const lines = [
    `Bookworm ${facts.version} (${facts.commit}, built ${facts.builtAt})`,
    `Browser: ${facts.userAgent}`,
    `Screen: ${facts.screen.width}×${facts.screen.height} @${facts.screen.ratio}x · ${facts.displayMode}`,
    `Language: ${facts.language}`,
    `Library: ${facts.books.epub} EPUB, ${facts.books.pdf} PDF`,
    `Storage: ${
      facts.storage ? `${mb(facts.storage.usage)} of ${mb(facts.storage.quota)}` : 'unknown'
    } · persistent: ${facts.persisted === null ? 'unknown' : facts.persisted ? 'yes' : 'no'}`,
    `Last assistant failure: ${facts.lastFailure ?? 'none'}`,
  ]
  if (facts.errors.length === 0) {
    lines.push('Recent errors: none')
  } else {
    lines.push(`Recent errors (${facts.errors.length}):`)
    for (const entry of facts.errors) {
      const ago = Math.max(0, Math.round((facts.now - entry.at) / 1000))
      lines.push(`- ${ago}s ago · ${entry.kind} · ${entry.message}`)
    }
  }
  return lines.join('\n')
}
