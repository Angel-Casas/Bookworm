/**
 * Pure backup-manifest construction and validation. Structural types are
 * defined here (not imported from services) to keep this module dependency-free.
 */
import { mergeDays } from './readingStats'
import { readCast, type BookCast } from './cast'
import { readQuizRecord, type QuizRecord } from './quizHistory'
import { readCard, type Flashcard } from './cards'
import { readInkPage, type InkPage } from './ink'
import type { Annotation, BookMeta } from './types'

export const BACKUP_VERSION = 1 as const

export type BackupBook = Omit<BookMeta, 'coverBlob'> & { hasCover: boolean }

export interface BackupChat {
  bookId: string
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
    referenceLabels?: string[]
    interrupted?: boolean
    openingId?: string
    sources?: Array<{ label: string; position: string }>
    keptAt?: number
    cost?: { modelId: string; usd: number | null; estimated?: boolean }
  }>
  updatedAt: number
}

export interface BackupSpend {
  id: string
  bookId: string
  modelId: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUsd: number | null
  at: number
  estimated?: boolean
}

export interface BackupStats {
  bookId: string
  readingSeconds: number
  pageTurns: number
  firstReadAt: number | null
  lastReadAt: number | null
  byDay?: Record<string, number>
}

export interface BackupManifest {
  version: typeof BACKUP_VERSION
  exportedAt: number
  books: BackupBook[]
  annotations: Annotation[]
  chats: BackupChat[]
  spend: BackupSpend[]
  stats: BackupStats[]
  /** The reader's shelf list, in order. Absent from backups made before
   *  topics existed; each book's own `topics` travel with the book. */
  shelves?: string[]
  /** Each book's cast list (FEAT-07). Absent from older backups. */
  cast?: BookCast[]
  /** Every quiz finished (lib/quizHistory). Absent from older backups. */
  quizzes?: QuizRecord[]
  /** Flashcards kept, with their schedules (lib/cards). Absent from older backups. */
  cards?: Flashcard[]
  /** Handwriting, a page at a time (lib/ink). Absent from older backups. */
  ink?: InkPage[]
}

export function buildManifest(
  books: BookMeta[],
  annotations: Annotation[],
  chats: BackupChat[],
  spend: BackupSpend[],
  stats: BackupStats[],
  exportedAt: number,
  shelves: string[] = [],
  cast: BookCast[] = [],
  quizzes: QuizRecord[] = [],
  cards: Flashcard[] = [],
  ink: InkPage[] = [],
): BackupManifest {
  return {
    version: BACKUP_VERSION,
    exportedAt,
    books: books.map((book) => {
      const { coverBlob, ...rest } = book
      return { ...rest, hasCover: coverBlob !== null }
    }),
    annotations,
    chats,
    spend,
    stats,
    ...(cast.length > 0 ? { cast } : {}),
    ...(quizzes.length > 0 ? { quizzes } : {}),
    ...(cards.length > 0 ? { cards } : {}),
    ...(ink.length > 0 ? { ink } : {}),
    shelves,
  }
}

export class InvalidBackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidBackupError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Validate untrusted manifest data from an imported file. */
export function validateManifest(data: unknown): BackupManifest {
  if (!isRecord(data)) throw new InvalidBackupError('Backup manifest is not an object.')
  if (data.version !== BACKUP_VERSION) {
    throw new InvalidBackupError(`Unsupported backup version: ${String(data.version)}.`)
  }
  if (!Array.isArray(data.books)) throw new InvalidBackupError('Backup has no book list.')
  for (const book of data.books) {
    if (!isRecord(book) || typeof book.id !== 'string' || typeof book.title !== 'string') {
      throw new InvalidBackupError('Backup contains an invalid book entry.')
    }
    if (book.format !== 'pdf' && book.format !== 'epub') {
      throw new InvalidBackupError(`Unknown book format: ${String(book.format)}.`)
    }
  }
  const annotations = Array.isArray(data.annotations) ? data.annotations : []
  const chats = Array.isArray(data.chats) ? data.chats : []
  const spend = Array.isArray(data.spend) ? data.spend : []
  const stats = Array.isArray(data.stats) ? data.stats : []
  const cast = (Array.isArray(data.cast) ? data.cast : [])
    .map(readCast)
    .filter((c): c is BookCast => c !== null)
  const quizzes = (Array.isArray(data.quizzes) ? data.quizzes : [])
    .map(readQuizRecord)
    .filter((q): q is QuizRecord => q !== null)
  // A card's schedule that does not read back starts over, due at once (0).
  const cards = (Array.isArray(data.cards) ? data.cards : [])
    .map((card) => readCard(card, 0))
    .filter((c): c is Flashcard => c !== null)
  const ink = (Array.isArray(data.ink) ? data.ink : [])
    .map(readInkPage)
    .filter((page): page is InkPage => page !== null)
  const shelves = Array.isArray(data.shelves) ? data.shelves : []
  return {
    version: BACKUP_VERSION,
    exportedAt: typeof data.exportedAt === 'number' ? data.exportedAt : 0,
    books: data.books as BackupBook[],
    annotations: annotations.filter(
      (entry): entry is Annotation =>
        isRecord(entry) && typeof entry.id === 'string' && typeof entry.bookId === 'string',
    ),
    chats: chats.filter(
      (entry): entry is BackupChat =>
        isRecord(entry) && typeof entry.bookId === 'string' && Array.isArray(entry.messages),
    ),
    spend: spend.filter(
      (entry): entry is BackupSpend =>
        isRecord(entry) && typeof entry.id === 'string' && typeof entry.bookId === 'string',
    ),
    stats: stats
      .filter(
        (entry): entry is BackupStats =>
          isRecord(entry) &&
          typeof entry.bookId === 'string' &&
          typeof entry.readingSeconds === 'number',
      )
      // The days are kept only if they are days: a damaged map is dropped
      // rather than restored into the stats screen.
      .map(({ byDay, ...entry }) => {
        const days = isRecord(byDay) ? mergeDays([{ byDay: byDay as Record<string, number> }]) : {}
        return Object.keys(days).length > 0 ? { ...entry, byDay: days } : entry
      }),
    ...(cast.length > 0 ? { cast } : {}),
    ...(quizzes.length > 0 ? { quizzes } : {}),
    ...(cards.length > 0 ? { cards } : {}),
    ...(ink.length > 0 ? { ink } : {}),
    shelves: shelves.filter((name): name is string => typeof name === 'string'),
  }
}
