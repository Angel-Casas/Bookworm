import { describe, expect, it } from 'vitest'
import { autoDock, defaultChatSize } from '../chatDock'

describe('autoDock', () => {
  it('opens beside the book on a laptop or a wide monitor', () => {
    expect(autoDock({ width: 1440, height: 900 })).toBe('side')
    expect(autoDock({ width: 1280, height: 900 })).toBe('side')
    expect(autoDock({ width: 2560, height: 1440 })).toBe('side')
  })
  it('keeps the drawer on phones, tablets and narrow windows', () => {
    expect(autoDock({ width: 390, height: 844 })).toBe('drawer')
    expect(autoDock({ width: 1180, height: 820 })).toBe('drawer')
    expect(autoDock({ width: 1366, height: 1024 })).toBe('drawer')
  })
  it('falls back to the drawer when the window has no size yet', () => {
    expect(autoDock({ width: 0, height: 0 })).toBe('drawer')
  })
})

describe('defaultChatSize', () => {
  it('gives a phone’s drawer room for a conversation', () => {
    expect(defaultChatSize('drawer', { width: 390 })).toBe(62)
  })
  it('keeps the usual share elsewhere, and for the side column', () => {
    expect(defaultChatSize('drawer', { width: 1100 })).toBe(44)
    expect(defaultChatSize('side', { width: 390 })).toBe(44)
  })
})
