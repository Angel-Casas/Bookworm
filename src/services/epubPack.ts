/**
 * Zip a book's files (lib/epubBuild) into an EPUB. The `mimetype` entry comes
 * first and uncompressed — the one part of an EPUB that is a zip-level rule
 * rather than an XML one. A fixed date keeps the same book the same bytes.
 */
import { strToU8, zipSync, type Zippable } from 'fflate'

const FIXED = new Date(2026, 0, 1)

export function packEpub(files: Record<string, string>): Blob {
  const zippable: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0, mtime: FIXED }],
  }
  for (const [path, text] of Object.entries(files))
    zippable[path] = [strToU8(text), { mtime: FIXED }]
  const zipped = zipSync(zippable, { level: 6, mtime: FIXED })
  return new Blob([zipped as unknown as BlobPart], { type: 'application/epub+zip' })
}
