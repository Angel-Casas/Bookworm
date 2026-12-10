import { describe, expect, it } from 'vitest'
import {
  EDGE_TURNS_LEARNED,
  TURN_BAND,
  parseEdgeTurns,
  shouldShowZoneHint,
  suppressMultiClickSelection,
  tapZone,
} from '../tapZone'

describe('tapZone', () => {
  it('turns back on the left band and forward on the right band', () => {
    expect(tapZone(0)).toBe('previous')
    expect(tapZone(TURN_BAND - 0.01)).toBe('previous')
    expect(tapZone(1)).toBe('next')
    expect(tapZone(1 - TURN_BAND + 0.01)).toBe('next')
  })

  it('leaves the middle, boundaries included, to the reader', () => {
    expect(tapZone(0.5)).toBe('middle')
    expect(tapZone(TURN_BAND)).toBe('middle')
    expect(tapZone(1 - TURN_BAND)).toBe('middle')
  })

  it('treats a nonsense fraction as the middle', () => {
    expect(tapZone(Number.NaN)).toBe('middle')
  })
})

describe('suppressMultiClickSelection', () => {
  it('holds back double and triple clicks in a turning band', () => {
    expect(suppressMultiClickSelection(0.1, 2)).toBe(true)
    expect(suppressMultiClickSelection(0.9, 3)).toBe(true)
  })

  it('lets a single press select by dragging anywhere', () => {
    expect(suppressMultiClickSelection(0.1, 1)).toBe(false)
    expect(suppressMultiClickSelection(0.9, 1)).toBe(false)
  })

  it('keeps double-click-to-choose-a-word in the middle', () => {
    expect(suppressMultiClickSelection(0.5, 2)).toBe(false)
  })

  it('does nothing where there are no zones (scrolling)', () => {
    expect(suppressMultiClickSelection(null, 3)).toBe(false)
  })
})

describe('parseEdgeTurns', () => {
  it('reads a stored count', () => {
    expect(parseEdgeTurns('2')).toBe(2)
  })

  it('treats nothing stored, or junk, as none', () => {
    expect(parseEdgeTurns(null)).toBe(0)
    expect(parseEdgeTurns('seen')).toBe(0)
    expect(parseEdgeTurns('-4')).toBe(0)
    expect(parseEdgeTurns('1.5')).toBe(0)
  })
})

describe('shouldShowZoneHint', () => {
  it('shows on every new book until the edges have been used', () => {
    expect(shouldShowZoneHint({ firstOpen: true, edgeTurns: 0 })).toBe(true)
    expect(shouldShowZoneHint({ firstOpen: true, edgeTurns: EDGE_TURNS_LEARNED - 1 })).toBe(true)
  })

  it('stops for good once the reader turns pages with the edges', () => {
    expect(shouldShowZoneHint({ firstOpen: true, edgeTurns: EDGE_TURNS_LEARNED })).toBe(false)
    expect(shouldShowZoneHint({ firstOpen: true, edgeTurns: 40 })).toBe(false)
  })

  it('never shows on a book being reopened', () => {
    expect(shouldShowZoneHint({ firstOpen: false, edgeTurns: 0 })).toBe(false)
  })
})
