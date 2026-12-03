import { describe, expect, it } from 'vitest'
import { cutScope, cutText, isFrontMatter, type SourceSection } from '../scopeCut'

const sections: SourceSection[] = [
  { index: 0, label: 'Introduction', text: 'INTRO says the butler did it.', position: 'i' },
  { index: 1, label: 'Chapter 1', text: 'One begins. One ends.', position: 'c1' },
  {
    index: 2,
    label: 'Chapter 2',
    text: 'Two begins quietly. Later: SECRET revealed.',
    position: 'c2',
  },
  { index: 3, label: 'Chapter 3', text: 'Three.', position: 'c3' },
]
const at = (sectionIndex: number, chars: number, visited: number[] = []) => ({
  current: sectionIndex,
  readThrough: { sectionIndex, chars },
  visited: new Set(visited),
})

describe('cutText', () => {
  it('finishes the word the cut lands in', () => {
    expect(cutText('Two begins quietly.', 6)).toEqual({ text: 'Two begins', partial: true })
  })
  it('is whole when the reader is past the end', () => {
    expect(cutText('Three.', 99)).toEqual({ text: 'Three.', partial: false })
  })
  it('is empty when the reader is at the very start', () => {
    expect(cutText('Three.', 0)).toEqual({ text: '', partial: true })
  })
})

describe('cutScope', () => {
  it('never sends a word from after the reader’s page — the invariant', () => {
    for (const scope of ['section', 'book-so-far'] as const) {
      const sent = cutScope(sections, scope, at(2, 19))
        .map((section) => section.text)
        .join(' ')
      expect(sent).not.toContain('SECRET')
      expect(sent).not.toContain('Three')
    }
  })
  it('cuts this chapter where the page ends, and says it is partly read', () => {
    expect(cutScope(sections, 'section', at(2, 19))).toEqual([
      { ...sections[2], text: 'Two begins quietly.', partial: true },
    ])
  })
  it('sends the whole chapter once the reader has reached its end', () => {
    const [chapter] = cutScope(sections, 'section', at(2, 500))
    expect(chapter?.text).toContain('SECRET')
    expect(chapter?.partial).toBe(false)
  })
  it('sends earlier chapters whole, and leaves out an introduction never opened', () => {
    const sent = cutScope(sections, 'book-so-far', at(2, 19))
    expect(sent.map((section) => section.label)).toEqual(['Chapter 1', 'Chapter 2'])
  })
  it('keeps an introduction the reader did open', () => {
    const sent = cutScope(sections, 'book-so-far', at(2, 19, [0]))
    expect(sent.map((section) => section.label)).toEqual(['Introduction', 'Chapter 1', 'Chapter 2'])
  })
  it('falls back to whole sections before the page has been measured', () => {
    const sent = cutScope(sections, 'section', {
      current: 2,
      readThrough: null,
      visited: new Set(),
    })
    expect(sent[0]?.text).toContain('SECRET')
    expect(sent[0]?.partial).toBe(false)
  })
  it('sends everything, unmarked, for the whole book', () => {
    const sent = cutScope(sections, 'whole-book', at(1, 3))
    expect(sent).toHaveLength(4)
    expect(sent.every((section) => !section.partial)).toBe(true)
  })
})

describe('isFrontMatter', () => {
  it('recognises introductions and notes in several languages', () => {
    for (const label of [
      'Introduction',
      'An Introduction',
      'Translator’s Note',
      'Vorwort',
      'Préface',
      'Предисловие',
      '解説',
    ]) {
      expect(isFrontMatter(label)).toBe(true)
    }
  })
  it('leaves the story alone, prologue included', () => {
    for (const label of ['Prologue', 'Chapter 1', 'Letter I', 'The Introduction of Mr Darcy']) {
      expect(isFrontMatter(label)).toBe(false)
    }
  })
})
