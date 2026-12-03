import { describe, expect, it } from 'vitest'
import { classifyImportError, fingerprintOf, looksLikeZip, sameSizeBooks } from '../importCheck'

describe('fingerprintOf', () => {
  it('writes the size and the digest as hex', () => {
    expect(fingerprintOf(42, new Uint8Array([0, 1, 171, 255]))).toBe('v1:42:0001abff')
    expect(fingerprintOf(7, new Uint8Array([16]).buffer)).toBe('v1:7:10')
  })

  it('tells files of the same opening but different sizes apart', () => {
    const digest = new Uint8Array([1, 2, 3])
    expect(fingerprintOf(1, digest)).not.toBe(fingerprintOf(2, digest))
  })
})

describe('sameSizeBooks', () => {
  it('keeps only the books that could be this file', () => {
    const books = [
      { id: 'a', fileSize: 10 },
      { id: 'b', fileSize: 11 },
      { id: 'c', fileSize: 10 },
    ]
    expect(sameSizeBooks(books, 10).map((b) => b.id)).toEqual(['a', 'c'])
    expect(sameSizeBooks(books, 12)).toEqual([])
  })
})

describe('classifyImportError', () => {
  const named = (name: string, message = '', extra = {}) =>
    Object.assign(new Error(message), { name }, extra)

  it('knows an unsupported file', () => {
    expect(classifyImportError(named('UnsupportedFileError'))).toBe('unsupported')
  })

  it('knows a full disk, however the browser says it', () => {
    expect(classifyImportError(named('QuotaExceededError'))).toBe('storageFull')
    expect(classifyImportError(named('NS_ERROR_DOM_QUOTA_REACHED'))).toBe('storageFull')
    expect(classifyImportError(named('Error', '', { code: 22 }))).toBe('storageFull')
    expect(classifyImportError(named('AbortError', 'Transaction aborted: quota exceeded'))).toBe(
      'storageFull',
    )
    expect(
      classifyImportError(named('AbortError', '', { inner: named('QuotaExceededError') })),
    ).toBe('storageFull')
    expect(
      classifyImportError(named('Error', 'wrapped', { cause: named('QuotaExceededError') })),
    ).toBe('storageFull')
  })

  it('calls everything else unreadable', () => {
    expect(classifyImportError(named('Error', 'Invalid PDF structure'))).toBe('unreadable')
    expect(classifyImportError(named('AbortError', 'The transaction was aborted'))).toBe(
      'unreadable',
    )
    expect(classifyImportError('a string')).toBe('unreadable')
    expect(classifyImportError(null)).toBe('unreadable')
  })
})

describe('looksLikeZip', () => {
  it('knows the start of a ZIP (and so of an EPUB)', () => {
    expect(looksLikeZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe(true)
    expect(looksLikeZip(new TextEncoder().encode('not really an epub'))).toBe(false)
    expect(looksLikeZip(new TextEncoder().encode('%PDF-1.7'))).toBe(false)
    expect(looksLikeZip(new Uint8Array([0x50, 0x4b]))).toBe(false)
  })
})
