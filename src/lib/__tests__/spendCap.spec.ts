import { describe, expect, it } from 'vitest'
import { DEFAULT_MESSAGE_CAP_USD, needsConfirmation, normalizeMessageCap } from '../spendCap'

describe('normalizeMessageCap', () => {
  it('keeps a sensible limit, including zero (always ask)', () => {
    expect(normalizeMessageCap(0.2)).toBe(0.2)
    expect(normalizeMessageCap(0)).toBe(0)
  })
  it('reads what was typed, with either decimal mark', () => {
    expect(normalizeMessageCap('0.10')).toBe(0.1)
    expect(normalizeMessageCap('0,25')).toBe(0.25)
  })
  it('treats an empty field or null as "never ask"', () => {
    expect(normalizeMessageCap('')).toBeNull()
    expect(normalizeMessageCap('  ')).toBeNull()
    expect(normalizeMessageCap(null)).toBeNull()
  })
  it('falls back to the default for anything unusable', () => {
    expect(normalizeMessageCap(undefined)).toBe(DEFAULT_MESSAGE_CAP_USD)
    expect(normalizeMessageCap(-1)).toBe(DEFAULT_MESSAGE_CAP_USD)
    expect(normalizeMessageCap('abc')).toBe(DEFAULT_MESSAGE_CAP_USD)
  })
})

describe('needsConfirmation', () => {
  it('asks only above the limit', () => {
    expect(needsConfirmation(0.06, 0.05)).toBe(true)
    expect(needsConfirmation(0.05, 0.05)).toBe(false)
    expect(needsConfirmation(0.01, 0.05)).toBe(false)
  })
  it('never asks with no limit, or with no price to judge', () => {
    expect(needsConfirmation(5, null)).toBe(false)
    expect(needsConfirmation(null, 0.05)).toBe(false)
  })
})
