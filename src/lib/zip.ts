/**
 * The bytes of a ZIP archive, written and read without holding the archive
 * (BUG-18). Pure: headers in, headers out; the books themselves never pass
 * through here.
 *
 * A backup used to be built with `zipSync` — every book read into memory, then
 * copied again into one archive — and restored with `unzipSync`, the same in
 * reverse: about twice the library in memory, on the main thread. A 300 MB
 * library on a phone was likely to kill the tab.
 *
 * Now the archive is a Blob made of parts: a small header we write here, then
 * the book's own Blob, untouched, then the next header. Restoring reads the
 * directory at the end of the file and slices each book straight out of it;
 * neither direction copies a book into JavaScript memory.
 *
 * Why not fflate's streaming `Zip`/`Unzip`: its streaming writer always
 * appends data descriptors, and its streaming reader finds the end of such an
 * entry by scanning for a signature. An EPUB is itself a ZIP, full of those
 * signatures, stored uncompressed in a backup — the reader would cut books
 * short. Sizes in the local headers and a central directory avoid that
 * entirely, and any unzip tool can open the result. Archives stay under 4 GB
 * (no ZIP64); `ZipTooLargeError` says so plainly.
 */

export const METHOD_STORE = 0
export const METHOD_DEFLATE = 8
const MAX_32 = 0xffffffff
const UTF8_FLAG = 0x0800
const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const END_SIG = 0x06054b50
export const LOCAL_HEADER_SIZE = 30
export const END_RECORD_SIZE = 22
/** The end record sits in the last 22 bytes, plus a comment of up to 64 KB. */
export const END_SEARCH_SIZE = END_RECORD_SIZE + 0xffff

export class ZipTooLargeError extends Error {
  constructor() {
    super('The library is too large for one backup file (over 4 GB).')
    this.name = 'ZipTooLargeError'
  }
}

export class NotAZipError extends Error {
  constructor(detail: string) {
    super(`Not a Bookworm backup: ${detail}`)
    this.name = 'NotAZipError'
  }
}

let table: Uint32Array | null = null
function crcTable(): Uint32Array {
  if (table) return table
  table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
}

/** CRC-32, fed in chunks: start from 0, pass the previous result back in. */
export function crc32(chunk: Uint8Array, previous = 0): number {
  const t = crcTable()
  let c = ~previous >>> 0
  for (let i = 0; i < chunk.length; i++) c = t[(c ^ chunk[i]!) & 0xff]! ^ (c >>> 8)
  return ~c >>> 0
}

export interface ZipEntryInfo {
  name: string
  method: typeof METHOD_STORE | typeof METHOD_DEFLATE
  crc: number
  /** Bytes as stored in the archive. */
  compressedSize: number
  /** Bytes once read out. */
  size: number
}

/** MS-DOS date and time, as ZIP keeps them (two-second resolution). */
export function dosDateTime(at: Date): { time: number; date: number } {
  const year = Math.max(1980, at.getFullYear())
  return {
    time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
  }
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function header(size: number, signature: number): [Uint8Array, DataView] {
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, signature, true)
  return [bytes, view]
}

export function localHeader(entry: ZipEntryInfo, at: Date): Uint8Array {
  const name = encoder.encode(entry.name)
  const { time, date } = dosDateTime(at)
  const [bytes, view] = header(LOCAL_HEADER_SIZE + name.length, LOCAL_SIG)
  view.setUint16(4, 20, true) // version needed: 2.0
  view.setUint16(6, UTF8_FLAG, true)
  view.setUint16(8, entry.method, true)
  view.setUint16(10, time, true)
  view.setUint16(12, date, true)
  view.setUint32(14, entry.crc, true)
  view.setUint32(18, entry.compressedSize, true)
  view.setUint32(22, entry.size, true)
  view.setUint16(26, name.length, true)
  view.setUint16(28, 0, true)
  bytes.set(name, LOCAL_HEADER_SIZE)
  return bytes
}

function centralHeader(entry: ZipEntryInfo, offset: number, at: Date): Uint8Array {
  const name = encoder.encode(entry.name)
  const { time, date } = dosDateTime(at)
  const [bytes, view] = header(46 + name.length, CENTRAL_SIG)
  view.setUint16(4, 20, true) // made by
  view.setUint16(6, 20, true) // needed
  view.setUint16(8, UTF8_FLAG, true)
  view.setUint16(10, entry.method, true)
  view.setUint16(12, time, true)
  view.setUint16(14, date, true)
  view.setUint32(16, entry.crc, true)
  view.setUint32(20, entry.compressedSize, true)
  view.setUint32(24, entry.size, true)
  view.setUint16(28, name.length, true)
  view.setUint32(42, offset, true)
  bytes.set(name, 46)
  return bytes
}

/**
 * Lays out an archive: for each entry, its local header, to be followed by
 * its data; then the directory, to close the file. Returns the parts in
 * order, with `null` where each entry's own data goes.
 */
export function layoutZip(entries: readonly ZipEntryInfo[], at: Date): (Uint8Array | null)[] {
  const parts: (Uint8Array | null)[] = []
  const directory: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    if (entry.compressedSize > MAX_32 || entry.size > MAX_32) throw new ZipTooLargeError()
    const local = localHeader(entry, at)
    directory.push(centralHeader(entry, offset, at))
    parts.push(local, null)
    offset += local.length + entry.compressedSize
    if (offset > MAX_32) throw new ZipTooLargeError()
  }
  if (entries.length > 0xffff) throw new ZipTooLargeError()
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0)
  const [end, view] = header(END_RECORD_SIZE, END_SIG)
  view.setUint16(8, entries.length, true)
  view.setUint16(10, entries.length, true)
  view.setUint32(12, directorySize, true)
  view.setUint32(16, offset, true)
  parts.push(...directory, end)
  return parts
}

export interface ZipDirectory {
  /** Where the central directory starts, and how long it is. */
  offset: number
  size: number
  count: number
}

/** Finds the end record in the tail of a file (`tailStart` = where the tail begins). */
export function readEndRecord(tail: Uint8Array, tailStart: number, fileSize: number): ZipDirectory {
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  for (let i = tail.length - END_RECORD_SIZE; i >= 0; i--) {
    if (view.getUint32(i, true) !== END_SIG) continue
    const commentLength = view.getUint16(i + 20, true)
    if (i + END_RECORD_SIZE + commentLength !== tail.length) continue
    const count = view.getUint16(i + 10, true)
    const size = view.getUint32(i + 12, true)
    const offset = view.getUint32(i + 16, true)
    if (offset === MAX_32 || count === 0xffff)
      throw new NotAZipError('ZIP64 archives are not supported.')
    if (offset + size > tailStart + i || offset + size > fileSize) {
      throw new NotAZipError('the file is damaged or incomplete.')
    }
    return { offset, size, count }
  }
  throw new NotAZipError('this is not a ZIP file.')
}

export interface ZipDirectoryEntry extends ZipEntryInfo {
  /** Where the entry's local header starts. */
  headerOffset: number
}

export function readDirectory(bytes: Uint8Array, count: number): ZipDirectoryEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const entries: ZipDirectoryEntry[] = []
  let i = 0
  for (let n = 0; n < count; n++) {
    if (i + 46 > bytes.length || view.getUint32(i, true) !== CENTRAL_SIG) {
      throw new NotAZipError('the file is damaged or incomplete.')
    }
    const method = view.getUint16(i + 10, true)
    const nameLength = view.getUint16(i + 28, true)
    const extraLength = view.getUint16(i + 30, true)
    const commentLength = view.getUint16(i + 32, true)
    const name = decoder.decode(bytes.subarray(i + 46, i + 46 + nameLength))
    if (method === METHOD_STORE || method === METHOD_DEFLATE) {
      entries.push({
        name,
        method,
        crc: view.getUint32(i + 16, true),
        compressedSize: view.getUint32(i + 20, true),
        size: view.getUint32(i + 24, true),
        headerOffset: view.getUint32(i + 42, true),
      })
    }
    i += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** Where an entry's data starts, from the first bytes of its local header. */
export function dataStart(localHeaderBytes: Uint8Array, headerOffset: number): number {
  const view = new DataView(
    localHeaderBytes.buffer,
    localHeaderBytes.byteOffset,
    localHeaderBytes.byteLength,
  )
  if (localHeaderBytes.length < LOCAL_HEADER_SIZE || view.getUint32(0, true) !== LOCAL_SIG) {
    throw new NotAZipError('the file is damaged or incomplete.')
  }
  return headerOffset + LOCAL_HEADER_SIZE + view.getUint16(26, true) + view.getUint16(28, true)
}
