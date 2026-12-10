/**
 * Export/import the whole library as a ZIP file (side effects live here).
 *
 * Neither direction holds the library in memory (BUG-18): the export is a
 * Blob assembled from the books' own Blobs with small headers between them
 * (lib/zip), and a restore slices each book straight out of the chosen file.
 * A restore is planned before it is applied (BUG-17, lib/restorePlan): the
 * reader sees what it will do, and nothing newer on this device is replaced.
 */
import { castsToRestore } from '@/lib/cast'
import { recordsToRestore } from '@/lib/quizHistory'
import { cardsToRestore } from '@/lib/cards'
import { inkToRestore } from '@/lib/ink'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { buildManifest, validateManifest, type BackupManifest } from '@/lib/backup'
import { planRestore, type RestorePlan } from '@/lib/restorePlan'
import type { BookMeta } from '@/lib/types'
import { uniqueTopics } from '@/lib/topics'
import {
  crc32,
  dataStart,
  END_SEARCH_SIZE,
  layoutZip,
  LOCAL_HEADER_SIZE,
  METHOD_DEFLATE,
  METHOD_STORE,
  NotAZipError,
  readDirectory,
  readEndRecord,
  type ZipDirectoryEntry,
  type ZipEntryInfo,
} from '@/lib/zip'
import {
  addAnnotation,
  addSpendRecord,
  getBookFile,
  getShelfOrder,
  getSpine,
  listAnnotations,
  listBooks,
  listBookCasts,
  listQuizRecords,
  listCards,
  putCards,
  listInk,
  putInkPages,
  putQuizRecord,
  listChatConversations,
  listReadingStats,
  listSpendRecords,
  listSpines,
  putBookCast,
  putReadingStats,
  saveBook,
  saveChatConversation,
  saveShelfOrder,
  saveSpine,
  updateBookMeta,
} from '@/services/db'

const MIME_BY_FORMAT = { pdf: 'application/pdf', epub: 'application/epub+zip' } as const

async function bytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer())
}

/** CRC-32 of a Blob, read in the browser's own chunks — never whole. */
async function blobCrc(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader()
  let crc = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return crc
    crc = crc32(value, crc)
  }
}

interface Pending {
  info: ZipEntryInfo
  data: Blob | Uint8Array
}

/** Small text entries: deflated, as before. */
function textEntry(name: string, text: string): Pending {
  const raw = strToU8(text)
  const packed = deflateSync(raw)
  return {
    info: {
      name,
      method: METHOD_DEFLATE,
      crc: crc32(raw),
      compressedSize: packed.length,
      size: raw.length,
    },
    data: packed,
  }
}

/** Books, covers and spines: already compressed formats, stored as they are. */
async function blobEntry(name: string, blob: Blob): Promise<Pending> {
  return {
    info: {
      name,
      method: METHOD_STORE,
      crc: await blobCrc(blob),
      compressedSize: blob.size,
      size: blob.size,
    },
    data: blob,
  }
}

export async function exportLibrary(): Promise<Blob> {
  const [books, annotations, chats, spend, stats, shelves, spines, casts, quizzes, cards, ink] =
    await Promise.all([
      listBooks(),
      listAnnotations(),
      listChatConversations(),
      listSpendRecords(),
      listReadingStats(),
      getShelfOrder(),
      listSpines(),
      listBookCasts(),
      listQuizRecords(),
      listCards(),
      listInk(),
    ])
  const exportedAt = Date.now()
  const manifest = buildManifest(
    books,
    annotations,
    chats,
    spend,
    stats,
    exportedAt,
    shelves,
    casts,
    quizzes,
    cards,
    ink,
  )

  // The manifest first: older versions of the app read the archive that way too.
  const pending: Pending[] = [textEntry('manifest.json', JSON.stringify(manifest, null, 2))]
  for (const book of books) {
    const file = await getBookFile(book.id)
    if (!file) continue
    pending.push(await blobEntry(`files/${book.id}`, file))
    if (book.coverBlob) pending.push(await blobEntry(`covers/${book.id}`, book.coverBlob))
  }
  // Painted spines were paid for, so they travel too. Beside the manifest, not
  // in it: a backup without them is still a valid backup, old or new.
  for (const spine of spines) {
    pending.push(await blobEntry(`spines/${spine.bookId}`, spine.blob))
    pending.push(
      textEntry(
        `spines/${spine.bookId}.json`,
        JSON.stringify({
          modelId: spine.modelId,
          at: spine.at,
          type: spine.blob.type,
          setAside: spine.setAside === true,
        }),
      ),
    )
  }

  let next = 0
  const parts = layoutZip(
    pending.map((entry) => entry.info),
    new Date(exportedAt),
  ).map((part) => part ?? pending[next++]!.data)
  return new Blob(parts as BlobPart[], { type: 'application/zip' })
}

/** A backup file, opened: its manifest read, everything else left in the file. */
export interface OpenedBackup {
  manifest: BackupManifest
  has(name: string): boolean
  blob(name: string, type: string): Promise<Blob | null>
  text(name: string): Promise<string | null>
}

export async function openBackup(file: Blob): Promise<OpenedBackup> {
  const tailStart = Math.max(0, file.size - END_SEARCH_SIZE)
  const directory = readEndRecord(await bytes(file.slice(tailStart)), tailStart, file.size)
  const entries = new Map<string, ZipDirectoryEntry>()
  const listing = await bytes(file.slice(directory.offset, directory.offset + directory.size))
  for (const entry of readDirectory(listing, directory.count)) entries.set(entry.name, entry)

  async function raw(entry: ZipDirectoryEntry): Promise<Blob> {
    const head = await bytes(file.slice(entry.headerOffset, entry.headerOffset + LOCAL_HEADER_SIZE))
    const start = dataStart(head, entry.headerOffset)
    return file.slice(start, start + entry.compressedSize)
  }

  async function blob(name: string, type: string): Promise<Blob | null> {
    const entry = entries.get(name)
    if (!entry) return null
    const data = await raw(entry)
    if (entry.method === METHOD_STORE) return data.slice(0, data.size, type)
    return new Blob([inflateSync(await bytes(data)) as BlobPart], { type })
  }

  async function text(name: string): Promise<string | null> {
    const entry = entries.get(name)
    if (!entry) return null
    const data = await bytes(await raw(entry))
    return strFromU8(entry.method === METHOD_DEFLATE ? inflateSync(data) : data)
  }

  const manifestText = await text('manifest.json')
  if (manifestText === null) throw new NotAZipError('manifest.json is missing.')
  let parsed: unknown
  try {
    parsed = JSON.parse(manifestText)
  } catch {
    throw new NotAZipError('its manifest is damaged.')
  }
  const manifest = validateManifest(parsed)
  // A book listed without its file cannot be restored; leave it out of the plan.
  manifest.books = manifest.books.filter((book) => entries.has(`files/${book.id}`))
  return { manifest, has: (name) => entries.has(name), blob, text }
}

/** Opens a backup and decides what restoring it would do — changing nothing yet. */
export async function prepareRestore(
  file: Blob,
): Promise<{ backup: OpenedBackup; plan: RestorePlan }> {
  const backup = await openBackup(file)
  const [books, annotations, chats, stats, spend] = await Promise.all([
    listBooks(),
    listAnnotations(),
    listChatConversations(),
    listReadingStats(),
    listSpendRecords(),
  ])
  const plan = planRestore(backup.manifest, {
    books,
    annotationIds: annotations.map((a) => a.id),
    chats,
    stats,
    spendIds: spend.map((s) => s.id),
  })
  return { backup, plan }
}

export interface ImportSummary {
  books: number
  annotations: number
  chats: number
  spend: number
}

async function restoreSpine(backup: OpenedBackup, bookId: string): Promise<void> {
  if (await getSpine(bookId)) return
  const infoText = await backup.text(`spines/${bookId}.json`)
  if (infoText === null || !backup.has(`spines/${bookId}`)) return
  const info = JSON.parse(infoText) as {
    modelId?: string
    at?: number
    type?: string
    setAside?: boolean
  }
  const blob = await backup.blob(`spines/${bookId}`, info.type ?? 'image/webp')
  if (!blob) return
  await saveSpine({
    bookId,
    blob,
    modelId: String(info.modelId ?? ''),
    at: Number(info.at ?? Date.now()),
    setAside: info.setAside === true,
  })
}

/** Carries out a plan from `prepareRestore`: adds what is new, replaces only what is older here. */
export async function applyRestore(
  backup: OpenedBackup,
  plan: RestorePlan,
): Promise<ImportSummary> {
  const { manifest } = backup
  const byId = <T extends { id: string }>(list: T[], ids: string[]): T[] => {
    const wanted = new Set(ids)
    return list.filter((item) => wanted.has(item.id))
  }

  const localBooks = new Map((await listBooks()).map((book) => [book.id, book]))
  const adding = new Set(plan.books.add)
  for (const backupBook of byId(manifest.books, [...plan.books.add, ...plan.books.replace])) {
    const { hasCover, ...meta } = backupBook
    const cover = hasCover ? await backup.blob(`covers/${backupBook.id}`, 'image/jpeg') : null
    if (adding.has(backupBook.id)) {
      const file = await backup.blob(`files/${backupBook.id}`, MIME_BY_FORMAT[backupBook.format])
      if (!file) continue
      await saveBook({ ...meta, coverBlob: cover } as BookMeta, file)
    } else {
      // The same book, read further elsewhere: its record moves on; the file
      // is the same file, so it is not written again.
      const here = localBooks.get(backupBook.id)
      await updateBookMeta({ ...meta, coverBlob: cover ?? here?.coverBlob ?? null } as BookMeta)
    }
  }
  for (const book of manifest.books) await restoreSpine(backup, book.id)

  for (const annotation of byId(manifest.annotations, plan.annotations.add)) {
    await addAnnotation(annotation)
  }
  const chatIds = new Set([...plan.chats.add, ...plan.chats.replace])
  for (const chat of manifest.chats) if (chatIds.has(chat.bookId)) await saveChatConversation(chat)
  const statIds = new Set(plan.stats.take)
  for (const entry of manifest.stats) if (statIds.has(entry.bookId)) await putReadingStats(entry)
  for (const record of byId(manifest.spend, plan.spend.add)) await addSpendRecord(record)
  // Cast lists: the one that covers more chapters wins (FEAT-07).
  const backupCasts = manifest.cast ?? []
  if (backupCasts.length > 0) {
    const take = new Set(castsToRestore(backupCasts, await listBookCasts()))
    for (const cast of backupCasts) if (take.has(cast.bookId)) await putBookCast(cast)
  }
  // Quiz history: added to, never replaced — each finished quiz is its own.
  const shelved = new Set((await listBooks()).map((book) => book.id))
  for (const record of recordsToRestore(manifest.quizzes ?? [], await listQuizRecords())) {
    if (shelved.has(record.bookId)) await putQuizRecord(record)
  }
  // Flashcards: added to, never replaced — a card here has the newer schedule.
  const restoredCards = cardsToRestore(manifest.cards ?? [], await listCards()).filter((card) =>
    shelved.has(card.bookId),
  )
  if (restoredCards.length > 0) await putCards(restoredCards)
  // Handwriting: page by page, the one drawn on last wins (lib/ink).
  const restoredInk = inkToRestore(manifest.ink ?? [], await listInk()).filter((page) =>
    shelved.has(page.bookId),
  )
  if (restoredInk.length > 0) await putInkPages(restoredInk)
  // Shelves are merged, not replaced: a backup restored onto a shelf that has
  // its own topics keeps both, the reader's current ones first.
  if (manifest.shelves && manifest.shelves.length > 0) {
    await saveShelfOrder(uniqueTopics([...(await getShelfOrder()), ...manifest.shelves]))
  }

  return {
    books: plan.books.add.length + plan.books.replace.length,
    annotations: plan.annotations.add.length,
    chats: chatIds.size,
    spend: plan.spend.add.length,
  }
}

/** Opens and restores in one step, keeping whatever is newer here. For tests and tools. */
export async function importLibrary(file: Blob): Promise<ImportSummary> {
  const { backup, plan } = await prepareRestore(file)
  return applyRestore(backup, plan)
}
