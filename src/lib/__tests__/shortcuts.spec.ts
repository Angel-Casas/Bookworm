import { describe, expect, it } from 'vitest'
import { SHORTCUTS, isShortcutKey, shortcutFor, shortcutSections } from '../shortcuts'

describe('shortcutFor', () => {
  it('finds the reader’s keys in the reader only', () => {
    expect(shortcutFor({ key: 'c' }, 'reader')).toBe('assistant')
    expect(shortcutFor({ key: 'c' }, 'library')).toBeNull()
    expect(shortcutFor({ key: '/' }, 'reader')).toBe('searchBook')
    expect(shortcutFor({ key: '/' }, 'library')).toBe('findOnShelf')
  })

  it('answers "?" anywhere, shifted or not', () => {
    expect(shortcutFor({ key: '?', shiftKey: true }, 'library')).toBe('help')
    expect(shortcutFor({ key: '?' }, null)).toBe('help')
  })

  it('leaves the browser’s and the system’s keys alone', () => {
    expect(shortcutFor({ key: 'f', metaKey: true }, 'reader')).toBeNull()
    expect(shortcutFor({ key: 'b', ctrlKey: true }, 'reader')).toBeNull()
    expect(shortcutFor({ key: 'n', altKey: true }, 'reader')).toBeNull()
    expect(shortcutFor({ key: 'F', shiftKey: true }, 'reader')).toBeNull()
  })

  it('takes a capital from Caps Lock as the letter', () => {
    expect(shortcutFor({ key: 'B' }, 'reader')).toBe('bookmark')
  })

  it('is nothing for a key with no shortcut', () => {
    expect(shortcutFor({ key: 'x' }, 'reader')).toBeNull()
    expect(shortcutFor({ key: 'ArrowRight' }, 'reader')).toBeNull()
  })
})

describe('the table', () => {
  it('has one action per key per place', () => {
    const seen = new Set<string>()
    for (const s of SHORTCUTS)
      for (const key of s.matches) {
        const id = `${s.place}:${key}`
        expect(seen.has(id)).toBe(false)
        seen.add(id)
      }
  })

  it('hands up from the book only the keys that do something', () => {
    expect(isShortcutKey({ key: 'n' })).toBe(true)
    expect(isShortcutKey({ key: 'z' })).toBe(false)
  })

  it('draws the sheet reader first, every shortcut once', () => {
    const sections = shortcutSections()
    expect(sections.map((s) => s.place)).toEqual(['reader', 'library', 'everywhere'])
    expect(sections.flatMap((s) => s.shortcuts).length).toBe(SHORTCUTS.length)
  })
})
