import { describe, expect, it } from 'vitest'
import { putBack, takeOut } from '@/lib/removal'

const shelf = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
const ids = (items: { id: string }[]): string[] => items.map((item) => item.id)

describe('takeOut', () => {
  it('splits the shelf into what stays and what goes, with their places', () => {
    const { kept, taken } = takeOut(shelf, ['d', 'b'])
    expect(ids(kept)).toEqual(['a', 'c', 'e'])
    expect(taken.map((t) => [t.item.id, t.index])).toEqual([
      ['b', 1],
      ['d', 3],
    ])
  })

  it('ignores ids that are not on the shelf', () => {
    const { kept, taken } = takeOut(shelf, ['zz'])
    expect(ids(kept)).toEqual(ids(shelf))
    expect(taken).toEqual([])
  })
})

describe('putBack', () => {
  it('restores the original order for books that were not side by side', () => {
    const { kept, taken } = takeOut(shelf, ['a', 'c', 'e'])
    expect(ids(putBack(kept, taken))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('works whatever order the taken list is in', () => {
    const { kept, taken } = takeOut(shelf, ['b', 'd'])
    expect(ids(putBack(kept, [...taken].reverse()))).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('lands past the end at the end, and never adds a book twice', () => {
    const { taken } = takeOut(shelf, ['e'])
    expect(ids(putBack([{ id: 'a' }], taken))).toEqual(['a', 'e'])
    expect(ids(putBack(shelf, taken))).toEqual(ids(shelf))
  })
})
