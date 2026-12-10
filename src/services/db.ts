/**
 * IndexedDB persistence layer (side effects live here).
 * Two stores: `books` (small metadata for fast shelf rendering) and
 * `files` (large blobs, loaded only when a book is opened). See ADR-006.
 */
import type { Flashcard } from '@/lib/cards'
import type { InkPage } from '@/lib/ink'
import type { QuizRecord } from '@/lib/quizHistory'
import type { BookCast } from '@/lib/cast'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Annotation, BookMeta } from '@/lib/types'

export interface StoredChatMessage {
  role: 'user' | 'assistant'
  content: string
  referenceLabels?: string[]
  /** An answer cut off by a dropped connection. Kept: it was paid for. */
  interrupted?: boolean
  /** The opening a question came from; the transcript shows its label. */
  openingId?: string
  /** On a question: where each reference it sent came from, so the answer's
   *  citations still jump there after a reload (BUG-09). */
  sources?: Array<{ label: string; position: string }>
  /** On an answer: when it was kept as a note, so it is not kept twice (BUG-11). */
  keptAt?: number
  /** On an answer: what it cost and which model gave it (FEAT-04). */
  cost?: { modelId: string; usd: number | null; estimated?: boolean }
}

export interface ChatConversation {
  bookId: string
  messages: StoredChatMessage[]
  updatedAt: number
}

export interface ReadingStats {
  bookId: string
  readingSeconds: number
  pageTurns: number
  firstReadAt: number | null
  lastReadAt: number | null
  /** Seconds read per local day, "2026-11-23" → 1260 (FEAT-09). Absent on
   *  records from before it; they simply have no days. */
  byDay?: Record<string, number>
}

/**
 * A book's synthetic pagination, cached so reopening is instant. EPUBs have no
 * pages of their own: epub.js derives them by walking every section's text,
 * which costs seconds on a long book and would otherwise be paid on every open.
 * Kept out of `books` so the shelf listing stays small.
 */
export interface BookLocations {
  bookId: string
  /** epub.js `locations.save()` output. */
  json: string
  /** Characters per synthetic page, so a changed setting invalidates the cache. */
  chars: number
}

export interface SpendRecord {
  id: string
  bookId: string
  modelId: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  /** USD; null when the model's pricing was unknown at request time. */
  costUsd: number | null
  at: number
  /**
   * The tokens were estimated, not reported: the reply was stopped or cut off
   * before NanoGPT sent its usage. Absent on every ordinary record.
   */
  estimated?: boolean
}

/**
 * The reader's own list of shelves (topics), in the order they arranged them.
 * One record: shelves that hold no book yet exist only here, so this is user
 * data like any other and lives with it. See lib/topics.
 */
/**
 * A book's painted spine (see lib/spineArt): the artwork only, shrunk to the
 * size the shelf draws it at. Its own store, not a field on the book, so the
 * shelf listing stays small and a spine can be dropped without touching the
 * book.
 */
export interface SpineRecord {
  bookId: string
  blob: Blob
  modelId: string
  at: number
  /**
   * Set aside: the reader chose the spine made from the cover instead. Kept,
   * because it was paid for — choosing it again must cost nothing.
   */
  setAside?: boolean
}

export interface ShelfOrder {
  id: 'order'
  names: string[]
}

interface BookwormSchema extends DBSchema {
  books: { key: string; value: BookMeta }
  files: { key: string; value: { bookId: string; blob: Blob } }
  spend: { key: string; value: SpendRecord; indexes: { 'by-book': string } }
  chats: { key: string; value: ChatConversation }
  annotations: { key: string; value: Annotation; indexes: { 'by-book': string } }
  stats: { key: string; value: ReadingStats }
  locations: { key: string; value: BookLocations }
  shelves: { key: string; value: ShelfOrder }
  spines: { key: string; value: SpineRecord }
  /** Who is who in a book, kept chapter by chapter (FEAT-07). */
  cast: { key: string; value: BookCast }
  /** Every quiz finished, per book (lib/quizHistory). */
  quizzes: { key: string; value: QuizRecord; indexes: { 'by-book': string } }
  /** Flashcards kept, per book, each on its schedule (lib/cards, lib/srs). */
  cards: { key: string; value: Flashcard; indexes: { 'by-book': string } }
  /** Handwriting, one record per page drawn on (lib/ink, ADR-054). */
  ink: { key: string; value: InkPage; indexes: { 'by-book': string } }
}

const DB_NAME = 'bookworm'
const DB_VERSION = 11

let dbPromise: Promise<IDBPDatabase<BookwormSchema>> | null = null

/**
 * What the connection has to tell the page (BUG-16). Bookworm can be open in
 * several tabs — or as an installed app and a tab — and IndexedDB lets only
 * one version of the database be open at a time:
 *
 *   'blocked'     this page needs a newer database, and another Bookworm,
 *                 older, still holds the current one open. Nothing can load
 *                 until it lets go — it used to hang at "Loading" for good.
 *   'unblocked'   it let go; the upgrade went through.
 *   'superseded'  a newer Bookworm in another tab needs the database. This
 *                 page has closed its connection so that one is not blocked;
 *                 from here nothing it does would be saved, so it must reload.
 *
 * A connection the browser ends on its own ('terminated' — Safari does this
 * to pages in the background) is forgotten, and the next call opens a new one.
 */
export type DatabaseEvent = 'blocked' | 'unblocked' | 'superseded'

export class DatabaseSupersededError extends Error {
  constructor() {
    super('A newer Bookworm is using the library in another tab. Reload this one.')
    this.name = 'DatabaseSupersededError'
  }
}

const listeners = new Set<(event: DatabaseEvent) => void>()
let superseded = false

export function onDatabaseEvent(listener: (event: DatabaseEvent) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function emit(event: DatabaseEvent): void {
  for (const listener of listeners) listener(event)
}

/** Opens one connection, listening for the other tabs (see DatabaseEvent). */
async function open(version?: number): Promise<IDBPDatabase<BookwormSchema>> {
  let waited = false
  const connection = await openDB<BookwormSchema>(DB_NAME, version, {
    upgrade: applySchema,
    blocked: () => {
      waited = true
      emit('blocked')
    },
    // A newer Bookworm elsewhere wants to upgrade: let go at once, or it waits forever.
    blocking: (_current, _wanted, event) => {
      superseded = true
      dbPromise = null
      ;(event.target as IDBDatabase).close()
      emit('superseded')
    },
    terminated: () => {
      dbPromise = null
    },
  })
  if (waited) emit('unblocked')
  return connection
}

function applySchema(db: IDBPDatabase<BookwormSchema>): void {
  if (!db.objectStoreNames.contains('books')) {
    db.createObjectStore('books', { keyPath: 'id' })
  }
  if (!db.objectStoreNames.contains('files')) {
    db.createObjectStore('files', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('spend')) {
    const spendStore = db.createObjectStore('spend', { keyPath: 'id' })
    spendStore.createIndex('by-book', 'bookId')
  }
  if (!db.objectStoreNames.contains('chats')) {
    db.createObjectStore('chats', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('annotations')) {
    const annotationStore = db.createObjectStore('annotations', { keyPath: 'id' })
    annotationStore.createIndex('by-book', 'bookId')
  }
  if (!db.objectStoreNames.contains('locations')) {
    db.createObjectStore('locations', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('stats')) {
    db.createObjectStore('stats', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('shelves')) {
    db.createObjectStore('shelves', { keyPath: 'id' })
  }
  if (!db.objectStoreNames.contains('spines')) {
    db.createObjectStore('spines', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('cast')) {
    db.createObjectStore('cast', { keyPath: 'bookId' })
  }
  if (!db.objectStoreNames.contains('quizzes')) {
    const quizStore = db.createObjectStore('quizzes', { keyPath: 'id' })
    quizStore.createIndex('by-book', 'bookId')
  }
  if (!db.objectStoreNames.contains('cards')) {
    const cardStore = db.createObjectStore('cards', { keyPath: 'id' })
    cardStore.createIndex('by-book', 'bookId')
  }
  if (!db.objectStoreNames.contains('ink')) {
    const inkStore = db.createObjectStore('ink', { keyPath: 'id' })
    inkStore.createIndex('by-book', 'bookId')
  }
}

const REQUIRED_STORES = [
  'books',
  'files',
  'spend',
  'chats',
  'annotations',
  'stats',
  'locations',
  'shelves',
  'spines',
  'cast',
  'quizzes',
  'cards',
  'ink',
] as const

function isVersionError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'VersionError'
}

/**
 * Open the database, tolerating a pre-existing 'bookworm' DB at a higher
 * version. Dev servers share the localhost origin, so another project (or an
 * older prototype) may have left such a DB behind. In that case we adopt the
 * existing version and, if our stores are missing, create them via a bump.
 */
async function openBookwormDB(): Promise<IDBPDatabase<BookwormSchema>> {
  const complete = (db: IDBPDatabase<BookwormSchema>): boolean =>
    REQUIRED_STORES.every((name) => db.objectStoreNames.contains(name))
  let db: IDBPDatabase<BookwormSchema>
  try {
    db = await open(DB_VERSION)
  } catch (error) {
    if (!isVersionError(error)) throw error
    db = await open()
  }
  // A foreign DB at exactly our version (or above) opens with no upgrade, so
  // nothing created our stores: bump once, and the upgrade adds what is
  // missing (smoke Suite B; it caught this when v9 became ours).
  if (complete(db)) return db
  const nextVersion = db.version + 1
  db.close()
  return open(nextVersion)
}

function getDB(): Promise<IDBPDatabase<BookwormSchema>> {
  if (superseded) return Promise.reject(new DatabaseSupersededError())
  dbPromise ??= openBookwormDB().catch((error: unknown) => {
    dbPromise = null
    throw error
  })
  return dbPromise
}

export async function listBooks(): Promise<BookMeta[]> {
  const db = await getDB()
  return db.getAll('books')
}

export async function saveBook(meta: BookMeta, blob: Blob): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['books', 'files'], 'readwrite')
  await Promise.all([
    tx.objectStore('books').put(meta),
    tx.objectStore('files').put({ bookId: meta.id, blob }),
    tx.done,
  ])
}

export async function updateBookMeta(meta: BookMeta): Promise<void> {
  const db = await getDB()
  await db.put('books', meta)
}

export async function getBookMeta(id: string): Promise<BookMeta | undefined> {
  const db = await getDB()
  return db.get('books', id)
}

export async function getBookFile(id: string): Promise<Blob | undefined> {
  const db = await getDB()
  const record = await db.get('files', id)
  return record?.blob
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(
    [
      'books',
      'files',
      'chats',
      'annotations',
      'stats',
      'locations',
      'spines',
      'cast',
      'quizzes',
      'cards',
      'ink',
    ],
    'readwrite',
  )
  const annotationIndex = tx.objectStore('annotations').index('by-book')
  const annotationIds = await annotationIndex.getAllKeys(id)
  const quizIds = await tx.objectStore('quizzes').index('by-book').getAllKeys(id)
  const cardIds = await tx.objectStore('cards').index('by-book').getAllKeys(id)
  const inkIds = await tx.objectStore('ink').index('by-book').getAllKeys(id)
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('files').delete(id),
    tx.objectStore('chats').delete(id),
    tx.objectStore('stats').delete(id),
    tx.objectStore('locations').delete(id),
    tx.objectStore('spines').delete(id),
    tx.objectStore('cast').delete(id),
    ...annotationIds.map((key) => tx.objectStore('annotations').delete(key)),
    ...quizIds.map((key) => tx.objectStore('quizzes').delete(key)),
    ...cardIds.map((key) => tx.objectStore('cards').delete(key)),
    ...inkIds.map((key) => tx.objectStore('ink').delete(key)),
    tx.done,
  ])
  // Spend records are intentionally kept (ADR-012).
}

/** Cached pagination for a book, if it was generated under the same setting. */
export async function getBookLocations(bookId: string, chars: number): Promise<string | undefined> {
  const db = await getDB()
  const record = await db.get('locations', bookId)
  return record?.chars === chars ? record.json : undefined
}

export async function saveBookLocations(record: BookLocations): Promise<void> {
  const db = await getDB()
  await db.put('locations', record)
}

export async function addSpendRecord(record: SpendRecord): Promise<void> {
  const db = await getDB()
  await db.put('spend', record)
}

export async function listSpendRecords(): Promise<SpendRecord[]> {
  const db = await getDB()
  return db.getAll('spend')
}

export async function listSpendForBook(bookId: string): Promise<SpendRecord[]> {
  const db = await getDB()
  return db.getAllFromIndex('spend', 'by-book', bookId)
}

export async function getChatConversation(bookId: string): Promise<ChatConversation | undefined> {
  const db = await getDB()
  return db.get('chats', bookId)
}

export async function saveChatConversation(conversation: ChatConversation): Promise<void> {
  const db = await getDB()
  await db.put('chats', conversation)
}

export async function listChatConversations(): Promise<ChatConversation[]> {
  const db = await getDB()
  return db.getAll('chats')
}

export async function addAnnotation(annotation: Annotation): Promise<void> {
  const db = await getDB()
  await db.put('annotations', annotation)
}

export async function listAnnotationsForBook(bookId: string): Promise<Annotation[]> {
  const db = await getDB()
  return db.getAllFromIndex('annotations', 'by-book', bookId)
}

export async function listAnnotations(): Promise<Annotation[]> {
  const db = await getDB()
  return db.getAll('annotations')
}

export async function deleteAnnotation(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('annotations', id)
}

export async function getReadingStats(bookId: string): Promise<ReadingStats | undefined> {
  const db = await getDB()
  return db.get('stats', bookId)
}

export async function putReadingStats(stats: ReadingStats): Promise<void> {
  const db = await getDB()
  await db.put('stats', stats)
}

export async function listReadingStats(): Promise<ReadingStats[]> {
  const db = await getDB()
  return db.getAll('stats')
}

export async function getBookCast(bookId: string): Promise<BookCast | undefined> {
  const db = await getDB()
  return db.get('cast', bookId)
}

export async function putBookCast(cast: BookCast): Promise<void> {
  const db = await getDB()
  await db.put('cast', cast)
}

export async function listBookCasts(): Promise<BookCast[]> {
  const db = await getDB()
  return db.getAll('cast')
}

export async function getShelfOrder(): Promise<string[]> {
  const db = await getDB()
  const record = await db.get('shelves', 'order')
  return record?.names ?? []
}

export async function saveShelfOrder(names: string[]): Promise<void> {
  const db = await getDB()
  await db.put('shelves', { id: 'order', names })
}

export async function listSpines(): Promise<SpineRecord[]> {
  const db = await getDB()
  return db.getAll('spines')
}

export async function getSpine(bookId: string): Promise<SpineRecord | undefined> {
  const db = await getDB()
  return db.get('spines', bookId)
}

export async function saveSpine(record: SpineRecord): Promise<void> {
  const db = await getDB()
  await db.put('spines', record)
}

export async function deleteSpine(bookId: string): Promise<void> {
  const db = await getDB()
  await db.delete('spines', bookId)
}

export async function listQuizRecordsForBook(bookId: string): Promise<QuizRecord[]> {
  const db = await getDB()
  return db.getAllFromIndex('quizzes', 'by-book', bookId)
}

export async function listQuizRecords(): Promise<QuizRecord[]> {
  const db = await getDB()
  return db.getAll('quizzes')
}

export async function putQuizRecord(record: QuizRecord): Promise<void> {
  const db = await getDB()
  await db.put('quizzes', record)
}

export async function deleteQuizRecord(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('quizzes', id)
}

export async function listCards(): Promise<Flashcard[]> {
  const db = await getDB()
  return db.getAll('cards')
}

export async function putCards(cards: readonly Flashcard[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('cards', 'readwrite')
  await Promise.all([...cards.map((card) => tx.store.put(card)), tx.done])
}

export async function deleteCard(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('cards', id)
}

/* ————— handwriting (lib/ink) ————— */

export async function listInk(): Promise<InkPage[]> {
  const db = await getDB()
  return db.getAll('ink')
}

export async function listInkForBook(bookId: string): Promise<InkPage[]> {
  const db = await getDB()
  return db.getAllFromIndex('ink', 'by-book', bookId)
}

/** A page with nothing left on it is not kept. */
export async function putInkPage(page: InkPage): Promise<void> {
  const db = await getDB()
  if (page.strokes.length === 0) await db.delete('ink', page.id)
  else await db.put('ink', page)
}

export async function putInkPages(pages: readonly InkPage[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('ink', 'readwrite')
  await Promise.all([...pages.map((page) => tx.store.put(page)), tx.done])
}
