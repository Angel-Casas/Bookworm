import { describe, expect, it } from 'vitest'
import type { BackupManifest } from '../backup'
import { planRestore, restoreChangesNothing, type LocalSnapshot } from '../restorePlan'

const book = (id: string, lastOpenedAt: number | null, extra = {}) =>
  ({
    id,
    title: id,
    author: null,
    format: 'epub',
    addedAt: 1,
    lastOpenedAt,
    hasCover: false,
    ...extra,
  }) as never

const manifest = (over: Partial<BackupManifest> = {}): BackupManifest => ({
  version: 1,
  exportedAt: 500,
  books: [],
  annotations: [],
  chats: [],
  spend: [],
  stats: [],
  ...over,
})

const empty: LocalSnapshot = { books: [], annotationIds: [], chats: [], stats: [], spendIds: [] }

describe('planRestore', () => {
  it('adds what this device does not have', () => {
    const plan = planRestore(manifest({ books: [book('a', 10)] }), empty)
    expect(plan.books.add).toEqual(['a'])
  })

  it('never rolls a book back: the side opened more recently wins', () => {
    const local: LocalSnapshot = {
      ...empty,
      books: [
        { id: 'newer-here', lastOpenedAt: 900, addedAt: 1 },
        { id: 'newer-there', lastOpenedAt: 100, addedAt: 1 },
        { id: 'same', lastOpenedAt: 300, addedAt: 1 },
      ],
    }
    const plan = planRestore(
      manifest({ books: [book('newer-here', 400), book('newer-there', 400), book('same', 300)] }),
      local,
    )
    expect(plan.books).toEqual({ add: [], replace: ['newer-there'], keep: ['newer-here', 'same'] })
  })

  it('counts finishing a book as touching it', () => {
    const local: LocalSnapshot = {
      ...empty,
      books: [{ id: 'a', lastOpenedAt: 100, finishedAt: 950, addedAt: 1 }],
    }
    expect(planRestore(manifest({ books: [book('a', 400)] }), local).books.keep).toEqual(['a'])
  })

  it('keeps the newer conversation and the later reading stats', () => {
    const local: LocalSnapshot = {
      ...empty,
      chats: [
        { bookId: 'a', updatedAt: 900 },
        { bookId: 'b', updatedAt: 100 },
      ],
      stats: [
        { bookId: 'a', lastReadAt: 900 },
        { bookId: 'b', lastReadAt: null },
      ],
    }
    const plan = planRestore(
      manifest({
        chats: [
          { bookId: 'a', messages: [], updatedAt: 400 },
          { bookId: 'b', messages: [], updatedAt: 400 },
          { bookId: 'c', messages: [], updatedAt: 400 },
        ],
        stats: [
          { bookId: 'a', readingSeconds: 1, pageTurns: 1, firstReadAt: 1, lastReadAt: 400 },
          { bookId: 'b', readingSeconds: 1, pageTurns: 1, firstReadAt: 1, lastReadAt: 400 },
        ],
      }),
      local,
    )
    expect(plan.chats).toEqual({ add: ['c'], replace: ['b'], keep: ['a'] })
    expect(plan.stats.take).toEqual(['b'])
  })

  it('adds marks and spend this device does not have, and never overwrites one', () => {
    const plan = planRestore(
      manifest({
        annotations: [{ id: 'm1' }, { id: 'm2' }] as never,
        spend: [{ id: 's1' }, { id: 's2' }] as never,
      }),
      { ...empty, annotationIds: ['m1'], spendIds: ['s2'] },
    )
    expect(plan.annotations.add).toEqual(['m2'])
    expect(plan.spend.add).toEqual(['s1'])
  })

  it('knows when a backup would change nothing', () => {
    const local: LocalSnapshot = { ...empty, books: [{ id: 'a', lastOpenedAt: 900, addedAt: 1 }] }
    expect(restoreChangesNothing(planRestore(manifest({ books: [book('a', 400)] }), local))).toBe(
      true,
    )
    expect(restoreChangesNothing(planRestore(manifest({ books: [book('b', 1)] }), local))).toBe(
      false,
    )
  })
})
