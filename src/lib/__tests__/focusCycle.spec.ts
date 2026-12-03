import { describe, expect, it } from 'vitest'
import { nextFocusIndex } from '../focusCycle'

describe('nextFocusIndex', () => {
  it('moves on, and back', () => {
    expect(nextFocusIndex(4, 1, false)).toBe(2)
    expect(nextFocusIndex(4, 1, true)).toBe(0)
  })
  it('goes round at either end instead of leaving the dialog', () => {
    expect(nextFocusIndex(4, 3, false)).toBe(0)
    expect(nextFocusIndex(4, 0, true)).toBe(3)
  })
  it('starts at the first (or, backwards, the last) when focus is elsewhere', () => {
    expect(nextFocusIndex(4, -1, false)).toBe(0)
    expect(nextFocusIndex(4, -1, true)).toBe(3)
  })
  it('has nowhere to go in a dialog with no controls', () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-1)
  })
})
