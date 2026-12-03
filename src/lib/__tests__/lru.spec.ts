import { describe, expect, it } from 'vitest'
import { lruTouch } from '../lru'

describe('lruTouch', () => {
  it('keeps the most recent last, and drops the oldest past the limit', () => {
    expect(lruTouch([], 'a', 2)).toEqual({ order: ['a'], evicted: [] })
    expect(lruTouch(['a'], 'b', 2)).toEqual({ order: ['a', 'b'], evicted: [] })
    expect(lruTouch(['a', 'b'], 'c', 2)).toEqual({ order: ['b', 'c'], evicted: ['a'] })
  })

  it('using one again moves it to the front of the queue instead of adding it', () => {
    expect(lruTouch(['a', 'b'], 'a', 2)).toEqual({ order: ['b', 'a'], evicted: [] })
  })

  it('always keeps the one just used', () => {
    expect(lruTouch(['a', 'b'], 'c', 0)).toEqual({ order: ['c'], evicted: ['a', 'b'] })
  })
})
