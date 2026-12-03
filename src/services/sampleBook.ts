/**
 * The book the tour is given to point at.
 *
 * A tour of an empty shelf explains furniture and not a house: no card, no
 * cover, no progress rail, no "Continue reading", and nothing to open when the
 * time comes to show the reader itself. So the tour brings a book with it —
 * three short chapters, written for this and belonging to Bookworm, built into
 * a real EPUB here in the browser and imported down the same path as anything
 * a reader drags in. It is a book like any other once it lands: it can be read,
 * marked, asked about, and removed.
 *
 * The text comes from the message catalogue, so the sample book is in the
 * reader's own language. A first book that arrives in a language you do not
 * read is a poor welcome.
 */
import { epubFiles, xml } from '@/lib/epubBuild'
import { packEpub } from '@/services/epubPack'
import { importBookFile } from '@/services/bookImport'
import type { ImportedBook } from '@/lib/types'

/** The chapters, as catalogue keys: a title and the paragraphs under it. */
const CHAPTERS: readonly { title: string; paragraphs: readonly string[] }[] = [
  {
    title: 'sample.ch1.title',
    paragraphs: ['sample.ch1.p1', 'sample.ch1.p2', 'sample.ch1.p3'],
  },
  {
    title: 'sample.ch2.title',
    paragraphs: ['sample.ch2.p1', 'sample.ch2.p2', 'sample.ch2.p3'],
  },
  {
    title: 'sample.ch3.title',
    paragraphs: ['sample.ch3.p1', 'sample.ch3.p2'],
  },
] as const

/** Every key the sample book needs, so the caller can hand them all in at
 *  once and this file stays free of any language of its own. */
export const SAMPLE_KEYS: readonly string[] = [
  'sample.title',
  'sample.author',
  ...CHAPTERS.flatMap((chapter) => [chapter.title, ...chapter.paragraphs]),
]

export interface SampleBookText {
  /** Catalogue key to text, for every key in SAMPLE_KEYS. */
  words: Record<string, string>
  /** The reader's language, for the EPUB's own metadata and page direction. */
  language: string
  dir: 'ltr' | 'rtl'
}

/**
 * Build the EPUB. The identifier is seeded from the language so re-running
 * the tour in the same language does not make a book the reader's shelf
 * treats as different.
 */
export function buildSampleEpub(text: SampleBookText): Blob {
  const say = (key: string): string => text.words[key] ?? key
  return packEpub(
    epubFiles({
      title: say('sample.title'),
      author: say('sample.author'),
      language: text.language,
      dir: text.dir,
      identifier: `urn:bookworm:sample:${text.language}`,
      chapters: CHAPTERS.map((chapter) => ({
        title: say(chapter.title),
        body: chapter.paragraphs.map((key) => `<p>${xml(say(key))}</p>`).join('\n'),
      })),
    }),
  )
}

/** A file name a reader would recognise on their own disk. */
export function sampleFileName(title: string): string {
  const stem = title
    .normalize('NFC')
    .replace(/[\p{P}\p{S}\p{C}]/gu, ' ')
    .replace(/\s+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .toLowerCase()
    .slice(0, 50)
  return `${stem.length > 0 ? stem : 'bookworm-sample'}.epub`
}

/** Build it and put it through the ordinary import, so the sample book is a
 *  book — same metadata, same cover hunt, same everything. */
export async function importSampleBook(text: SampleBookText): Promise<ImportedBook> {
  const blob = buildSampleEpub(text)
  const name = sampleFileName(text.words['sample.title'] ?? 'sample')
  return importBookFile(new File([blob], name, { type: 'application/epub+zip' }))
}
