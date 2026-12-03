import { describe, expect, it } from 'vitest'
import { formatReport, pushEntry, scrubMessage, type DiagnosticFacts } from '../diagnostics'

describe('scrubMessage', () => {
  it('drops what is quoted — a title, a file name', () => {
    expect(scrubMessage('“War and Peace.epub” could not be read.')).toBe('“…” could not be read.')
    expect(scrubMessage('Failed to open "my diary.pdf" now')).toBe('Failed to open “…” now')
  })

  it('never keeps anything that looks like a key or a token', () => {
    expect(scrubMessage('401 for sk-abcdef1234567890')).toBe('401 for [key]')
    expect(scrubMessage('id 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a')).toBe('id [token]')
    expect(scrubMessage('at blob:http://x/123-456)')).toBe('at blob:…)')
  })

  it('is short', () => {
    expect(scrubMessage('x '.repeat(500)).length).toBeLessThanOrEqual(200)
  })
})

describe('pushEntry', () => {
  it('keeps the latest ten, scrubbed', () => {
    let ring = [] as ReturnType<typeof pushEntry>
    for (let i = 0; i < 14; i++)
      ring = pushEntry(ring, { at: i, kind: 'error', message: `e${i} “t”` })
    expect(ring).toHaveLength(10)
    expect(ring[0]!.message).toBe('e4 “…”')
    expect(ring[9]!.at).toBe(13)
  })
})

describe('formatReport', () => {
  const facts: DiagnosticFacts = {
    version: '1.0.0',
    commit: 'abc1234',
    builtAt: '2026-11-23',
    userAgent: 'TestBrowser/1',
    screen: { width: 390, height: 844, ratio: 3 },
    language: 'de',
    displayMode: 'installed',
    persisted: true,
    storage: { usage: 12_340_000, quota: 2_000_000_000 },
    books: { epub: 3, pdf: 1 },
    lastFailure: 'no-balance',
    errors: [{ at: 1000, kind: 'warn', message: '[bookworm] something' }],
    now: 61_000,
  }

  it('says what it says, line by line', () => {
    const report = formatReport(facts)
    expect(report).toContain('Bookworm 1.0.0 (abc1234, built 2026-11-23)')
    expect(report).toContain('Screen: 390×844 @3x · installed')
    expect(report).toContain('Library: 3 EPUB, 1 PDF')
    expect(report).toContain('Storage: 12.3 MB of 2000 MB · persistent: yes')
    expect(report).toContain('Last assistant failure: no-balance')
    expect(report).toContain('- 60s ago · warn · [bookworm] something')
  })

  it('says so when there is nothing to report', () => {
    const report = formatReport({
      ...facts,
      errors: [],
      storage: null,
      persisted: null,
      lastFailure: null,
    })
    expect(report).toContain('Recent errors: none')
    expect(report).toContain('Storage: unknown · persistent: unknown')
    expect(report).toContain('Last assistant failure: none')
  })
})
