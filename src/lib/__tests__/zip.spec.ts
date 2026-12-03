import { deflateSync, inflateSync, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  crc32,
  dataStart,
  layoutZip,
  LOCAL_HEADER_SIZE,
  METHOD_DEFLATE,
  METHOD_STORE,
  NotAZipError,
  readDirectory,
  readEndRecord,
  ZipTooLargeError,
  type ZipEntryInfo,
} from '../zip'

const at = new Date(2026, 10, 23, 9, 30, 12)

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** Builds an archive the way the backup does: headers from layoutZip, data in the gaps. */
function build(files: { name: string; data: Uint8Array; deflate?: boolean }[]): Uint8Array {
  const stored = files.map((file) => (file.deflate ? deflateSync(file.data) : file.data))
  const entries: ZipEntryInfo[] = files.map((file, i) => ({
    name: file.name,
    method: file.deflate ? METHOD_DEFLATE : METHOD_STORE,
    crc: crc32(file.data),
    compressedSize: stored[i]!.length,
    size: file.data.length,
  }))
  let next = 0
  return concat(layoutZip(entries, at).map((part) => part ?? stored[next++]!))
}

/** Reads an archive the way the restore does: end record, directory, then slices. */
function read(zip: Uint8Array, tailSize = 200): Record<string, Uint8Array> {
  const tailStart = Math.max(0, zip.length - tailSize)
  const dir = readEndRecord(zip.subarray(tailStart), tailStart, zip.length)
  const out: Record<string, Uint8Array> = {}
  for (const entry of readDirectory(zip.subarray(dir.offset, dir.offset + dir.size), dir.count)) {
    const start = dataStart(
      zip.subarray(entry.headerOffset, entry.headerOffset + LOCAL_HEADER_SIZE),
      entry.headerOffset,
    )
    const data = zip.subarray(start, start + entry.compressedSize)
    out[entry.name] = entry.method === METHOD_DEFLATE ? inflateSync(data) : data
  }
  return out
}

// An EPUB is itself a ZIP: its bytes are full of ZIP signatures.
const innerZip = zipSync({
  mimetype: strToU8('application/epub+zip'),
  'a.xhtml': strToU8('<p>Hi</p>'),
})

describe('crc32', () => {
  it('matches the standard check value, whole or in chunks', () => {
    const bytes = strToU8('123456789')
    expect(crc32(bytes)).toBe(0xcbf43926)
    expect(crc32(bytes.subarray(4), crc32(bytes.subarray(0, 4)))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })
})

describe('layoutZip', () => {
  it('writes an archive any unzip can open — books stored, the manifest deflated', () => {
    const manifest = strToU8(JSON.stringify({ version: 1, note: 'é ✓'.repeat(50) }))
    const zip = build([
      { name: 'manifest.json', data: manifest, deflate: true },
      { name: 'files/a', data: innerZip },
      { name: 'covers/a', data: new Uint8Array([1, 2, 3]) },
      { name: 'empty', data: new Uint8Array() },
    ])
    const opened = unzipSync(zip)
    // fflate's arrays and the test's can come from different realms: compare contents.
    expect(Array.from(opened['manifest.json']!)).toEqual(Array.from(manifest))
    expect(Array.from(opened['files/a']!)).toEqual(Array.from(innerZip))
    expect(Array.from(opened['covers/a']!)).toEqual([1, 2, 3])
    expect(opened['empty']!.length).toBe(0)
  })

  it('refuses an archive past 4 GB instead of writing a broken one', () => {
    const huge: ZipEntryInfo = { name: 'x', method: 0, crc: 0, compressedSize: 3e9, size: 3e9 }
    expect(() => layoutZip([huge, { ...huge, name: 'y' }], at)).toThrow(ZipTooLargeError)
  })
})

describe('reading', () => {
  it('reads back what it wrote, nested ZIP signatures and all', () => {
    const zip = build([
      { name: 'manifest.json', data: strToU8('{}'), deflate: true },
      { name: 'files/a', data: innerZip },
      { name: 'files/b', data: innerZip },
    ])
    const out = read(zip)
    expect(out['files/a']).toEqual(innerZip)
    expect(out['files/b']).toEqual(innerZip)
    expect(new TextDecoder().decode(out['manifest.json'])).toBe('{}')
  })

  it('reads backups made by the old zipSync exporter', () => {
    const old = zipSync({
      'manifest.json': strToU8('{"version":1}'),
      'files/a': [innerZip, { level: 0 }],
      'spines/a.json': strToU8('{"modelId":"m"}'),
    })
    const out = read(old)
    expect(out['files/a']).toEqual(innerZip)
    expect(new TextDecoder().decode(out['spines/a.json'])).toBe('{"modelId":"m"}')
  })

  it('finds the end record past a trailing comment', () => {
    const zip = build([{ name: 'a', data: strToU8('hello') }])
    const commented = concat([zip, strToU8('note')])
    commented[zip.length - 2] = 4 // comment length
    expect(new TextDecoder().decode(read(commented)['a'])).toBe('hello')
  })

  it('says plainly when a file is not an archive, or is cut short', () => {
    expect(() => read(strToU8('just some text, not a zip at all'))).toThrow(NotAZipError)
    const zip = build([{ name: 'a', data: strToU8('hello') }])
    const cut = zip.subarray(10)
    expect(() => read(cut)).toThrow(NotAZipError)
  })
})
