/**
 * Reading CHANGELOG.md for the "What's new" lines in the update notice
 * (LAUNCH-05). Pure.
 *
 * The changelog is the repository's own file, shipped with each build. The
 * notice asks for it when a newer Bookworm is waiting — so it is the NEW
 * version's file that is read, from the server, not the one the running app
 * was built with.
 */

export interface ChangelogEntry {
  version: string
  /** YYYY-MM-DD, or '' when the heading gives none. */
  date: string
  items: string[]
}

/** `## 1.2.0 — 2026-12-02` (or with a plain hyphen, or no date). */
const HEADING = /^##\s+v?(\d+\.\d+\.\d+[\w.-]*)\s*(?:[—–-]\s*(\d{4}-\d{2}-\d{2}))?\s*$/

/** Every released version, newest first as written. `## Unreleased` is skipped. */
export function parseChangelog(text: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd()
    if (line.startsWith('## ')) {
      const heading = HEADING.exec(line)
      current = heading ? { version: heading[1]!, date: heading[2] ?? '', items: [] } : null
      if (current) entries.push(current)
      continue
    }
    if (!current) continue
    const item = /^\s*[-*]\s+(.+)$/.exec(line)
    if (item) current.items.push(plain(item[1]!))
    else if (/^\s{2,}\S/.test(line) && current.items.length > 0) {
      // A bullet carried on to the next line.
      current.items[current.items.length - 1] += ` ${plain(line.trim())}`
    }
  }
  return entries
}

/** Markdown links and emphasis out: the notice shows words, not markup. */
function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .trim()
}

/** What a newer version brings: its first few lines, if it is newer at all. */
export function whatsNew(
  entries: readonly ChangelogEntry[],
  running: string,
  max = 3,
): { version: string; items: string[] } | null {
  const latest = entries[0]
  if (!latest || latest.items.length === 0) return null
  if (compareVersions(latest.version, running) <= 0) return null
  return { version: latest.version, items: latest.items.slice(0, max) }
}

/** -1, 0 or 1, by major.minor.patch; anything after the patch is ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    v
      .split(/[.-]/)
      .slice(0, 3)
      .map((n) => Number.parseInt(n, 10) || 0)
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1
  }
  return 0
}
