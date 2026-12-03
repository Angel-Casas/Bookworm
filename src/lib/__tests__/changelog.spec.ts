import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { compareVersions, parseChangelog, whatsNew } from '../changelog'

const TEXT = `# Changelog

Some words about it.

## Unreleased

- Not out yet.

## 1.2.0 — 2026-12-20

- Quizzes can be **timed**.
- A [link](https://example.com) in a line,
  carried on to the next.
- Third.
- Fourth.

## 1.1.0 - 2026-12-10

* Older.
`

describe('parseChangelog', () => {
  it('reads each released version, newest first, without the unreleased one', () => {
    const entries = parseChangelog(TEXT)
    expect(entries.map((e) => [e.version, e.date])).toEqual([
      ['1.2.0', '2026-12-20'],
      ['1.1.0', '2026-12-10'],
    ])
    expect(entries[0]!.items[0]).toBe('Quizzes can be timed.')
    expect(entries[0]!.items[1]).toBe('A link in a line, carried on to the next.')
  })
  it('reads the repository’s own changelog', () => {
    const own = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'))
    expect(own.length).toBeGreaterThan(0)
    expect(own[0]!.items.length).toBeGreaterThan(0)
  })
})

describe('whatsNew', () => {
  it('gives the first lines of a newer version, and nothing for the same or older', () => {
    const entries = parseChangelog(TEXT)
    expect(whatsNew(entries, '1.1.0')).toEqual({
      version: '1.2.0',
      items: ['Quizzes can be timed.', 'A link in a line, carried on to the next.', 'Third.'],
    })
    expect(whatsNew(entries, '1.2.0')).toBeNull()
    expect(whatsNew([], '1.0.0')).toBeNull()
  })
  it('compares versions by number, not as text', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBe(1)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('0.9.0', '1.0.0')).toBe(-1)
  })
})
