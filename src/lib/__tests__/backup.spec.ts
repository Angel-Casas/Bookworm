import { describe, expect, it } from 'vitest'
import { BACKUP_VERSION, buildManifest, validateManifest } from '../backup'
import type { BookMeta } from '../types'

const book: BookMeta = {
  id: 'b1',
  title: 'Dune',
  author: 'Frank Herbert',
  format: 'epub',
  fileName: 'dune.epub',
  fileSize: 100,
  addedAt: 1,
  lastOpenedAt: null,
  coverBlob: null,
  position: 'epubcfi(/6/4)',
}

describe('buildManifest', () => {
  it('strips cover blobs and records their presence', () => {
    const manifest = buildManifest([book], [], [], [], [], 42)
    expect(manifest.version).toBe(BACKUP_VERSION)
    expect(manifest.exportedAt).toBe(42)
    expect(manifest.books[0]).not.toHaveProperty('coverBlob')
    expect(manifest.books[0]!.hasCover).toBe(false)
    expect(manifest.books[0]!.position).toBe('epubcfi(/6/4)')
  })
})

describe('validateManifest', () => {
  it('round-trips a built manifest', () => {
    const manifest = buildManifest([book], [], [], [], [], 42)
    const parsed = validateManifest(JSON.parse(JSON.stringify(manifest)))
    expect(parsed.books).toHaveLength(1)
  })
  it('keeps a book’s reading days, and drops a damaged map of them (FEAT-09)', () => {
    const entry = { bookId: 'b', readingSeconds: 90, pageTurns: 2, firstReadAt: 1, lastReadAt: 2 }
    const parsed = validateManifest({
      version: 1,
      books: [],
      stats: [
        { ...entry, byDay: { '2026-11-23': 90 } },
        { ...entry, bookId: 'c', byDay: 'junk' },
        { ...entry, bookId: 'd', byDay: { yesterday: 5 } },
      ],
    })
    expect(parsed.stats[0]?.byDay).toEqual({ '2026-11-23': 90 })
    expect(parsed.stats[1]).not.toHaveProperty('byDay')
    expect(parsed.stats[2]).not.toHaveProperty('byDay')
  })
  it('rejects garbage', () => {
    expect(() => validateManifest(null)).toThrow('not an object')
    expect(() => validateManifest({ version: 99 })).toThrow('Unsupported backup version')
    expect(() => validateManifest({ version: 1 })).toThrow('no book list')
    expect(() => validateManifest({ version: 1, books: [{ id: 1 }] })).toThrow('invalid book entry')
    expect(() =>
      validateManifest({ version: 1, books: [{ id: 'x', title: 't', format: 'docx' }] }),
    ).toThrow('Unknown book format')
  })
  it('drops malformed optional entries instead of failing', () => {
    const parsed = validateManifest({
      version: 1,
      books: [],
      annotations: [{ nonsense: true }],
      chats: [{ bookId: 'b', messages: [] }, 'junk'],
      spend: [],
      stats: [
        { bookId: 'b', readingSeconds: 60, pageTurns: 3, firstReadAt: 1, lastReadAt: 2 },
        { bad: 1 },
      ],
    })
    expect(parsed.annotations).toHaveLength(0)
    expect(parsed.chats).toHaveLength(1)
    expect(parsed.stats).toHaveLength(1)
  })
})

describe('handwriting in a backup', () => {
  const page = {
    id: 'b1#2',
    bookId: 'b1',
    page: 2,
    updatedAt: 7,
    strokes: [
      { id: 's', color: '#2b2a28', width: 0.0045, points: [0.1, 0.2, 0.5], pressure: true },
    ],
  }

  it('travels, and comes back as it went', () => {
    const manifest = buildManifest([book], [], [], [], [], 42, [], [], [], [], [page])
    expect(validateManifest(JSON.parse(JSON.stringify(manifest))).ink).toEqual([page])
  })

  it('is left out when there is none, and a damaged page is dropped', () => {
    expect(buildManifest([book], [], [], [], [], 42)).not.toHaveProperty('ink')
    const manifest = { ...buildManifest([book], [], [], [], [], 42), ink: [{ bookId: 'b1' }] }
    expect(validateManifest(manifest)).not.toHaveProperty('ink')
  })
})
