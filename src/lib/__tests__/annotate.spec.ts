import { describe, expect, it } from 'vitest'
import { cleanComment, isAnnotated, MAX_COMMENT_LENGTH } from '../annotate'
import type { Annotation } from '@/lib/types'

function mark(partial: Partial<Annotation> & Pick<Annotation, 'type'>): Annotation {
  return { id: 'a', bookId: 'b', position: '1', label: '', text: null, createdAt: 1, ...partial }
}

describe('cleanComment', () => {
  it('keeps what was written, trimmed', () => {
    expect(cleanComment('  A thought.  ')).toBe('A thought.')
  })

  it('is nothing when nothing was written', () => {
    expect(cleanComment('')).toBeNull()
    expect(cleanComment('   \n\t\n ')).toBeNull()
    expect(cleanComment(null)).toBeNull()
    expect(cleanComment(undefined)).toBeNull()
    expect(cleanComment(42)).toBeNull()
  })

  it('settles line endings and closes up long gaps', () => {
    expect(cleanComment('one\r\ntwo\rthree')).toBe('one\ntwo\nthree')
    expect(cleanComment('one\n\n\n\n\ntwo')).toBe('one\n\ntwo')
    expect(cleanComment('one   \ntwo\t')).toBe('one\ntwo')
  })

  it('keeps a single blank line between paragraphs', () => {
    expect(cleanComment('one\n\ntwo')).toBe('one\n\ntwo')
  })

  it('is capped', () => {
    const long = 'x'.repeat(MAX_COMMENT_LENGTH + 50)
    expect(cleanComment(long)?.length).toBe(MAX_COMMENT_LENGTH)
  })
})

describe('isAnnotated', () => {
  it('counts every annotation', () => {
    expect(isAnnotated(mark({ type: 'annotation', comment: 'Hm.' }))).toBe(true)
  })

  it('counts a highlight only when something was written on it', () => {
    expect(isAnnotated(mark({ type: 'highlight', text: 'x', comment: 'why?' }))).toBe(true)
    expect(isAnnotated(mark({ type: 'highlight', text: 'x' }))).toBe(false)
    expect(isAnnotated(mark({ type: 'highlight', text: 'x', comment: '  ' }))).toBe(false)
  })

  it('counts a highlight that was drawn on', () => {
    expect(isAnnotated(mark({ type: 'highlight', text: 'x', sketch: true }))).toBe(true)
  })

  it('never counts bookmarks or kept answers', () => {
    expect(isAnnotated(mark({ type: 'bookmark', comment: 'stray' }))).toBe(false)
    expect(isAnnotated(mark({ type: 'note', text: 'answer', comment: 'stray' }))).toBe(false)
  })
})
