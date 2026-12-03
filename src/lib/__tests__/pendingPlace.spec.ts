import { describe, expect, it } from 'vitest'
import { placeToRescue, readPendingPlace } from '../pendingPlace'

const kept = { bookId: 'a', position: '3', progress: 0.9, at: 100 }

describe('readPendingPlace', () => {
  it('reads what was kept', () => {
    expect(readPendingPlace(JSON.stringify(kept))).toEqual(kept)
  })

  it('refuses anything malformed', () => {
    expect(readPendingPlace(null)).toBeNull()
    expect(readPendingPlace('not json')).toBeNull()
    expect(readPendingPlace(JSON.stringify({ ...kept, position: 3 }))).toBeNull()
    expect(readPendingPlace(JSON.stringify({ ...kept, at: 'yesterday' }))).toBeNull()
  })

  it('drops a progress that is not a fraction', () => {
    expect(readPendingPlace(JSON.stringify({ ...kept, progress: 7 }))?.progress).toBeNull()
  })
})

describe('placeToRescue', () => {
  it('applies a place the book does not have', () => {
    expect(placeToRescue(kept, { id: 'a', position: '1', progress: 0.3 })).toEqual({
      position: '3',
      progress: 0.9,
    })
  })

  it('leaves other books, and a book already there, alone', () => {
    expect(placeToRescue(kept, { id: 'b', position: '1' })).toBeNull()
    expect(placeToRescue(kept, { id: 'a', position: '3', progress: 0.9 })).toBeNull()
    expect(placeToRescue(null, { id: 'a', position: '1' })).toBeNull()
  })

  it('keeps the known progress when the kept place has none', () => {
    expect(
      placeToRescue({ ...kept, progress: null }, { id: 'a', position: '1', progress: 0.4 }),
    ).toEqual({
      position: '3',
      progress: 0.4,
    })
  })
})
