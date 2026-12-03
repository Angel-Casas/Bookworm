/**
 * Every quiz a reader plays, per book (lib/quizHistory), on this device.
 * Recorded by the quiz store from a round's first question and kept up to
 * date answer by answer; listed in the quiz sheet, where each can be carried
 * on, played again, kept in the notes, or let go — one by one or all at once.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { newestFirst, overflow, readQuizRecord, type QuizRecord } from '@/lib/quizHistory'
import { deleteQuizRecord, listQuizRecordsForBook, putQuizRecord } from '@/services/db'

export const useQuizHistoryStore = defineStore('quizHistory', () => {
  const byBook = ref<Record<string, QuizRecord[]>>({})

  function recordsFor(bookId: string): QuizRecord[] {
    return byBook.value[bookId] ?? []
  }

  function set(bookId: string, records: QuizRecord[]): void {
    byBook.value = { ...byBook.value, [bookId]: newestFirst(records) }
  }

  async function load(bookId: string): Promise<void> {
    const stored = await listQuizRecordsForBook(bookId).catch(() => [])
    set(
      bookId,
      stored.map(readQuizRecord).filter((record): record is QuizRecord => record !== null),
    )
  }

  /** Record a round, or bring a recorded one up to date. */
  async function save(record: QuizRecord): Promise<void> {
    // A plain copy: what is recorded comes out of reactive state, and
    // IndexedDB cannot store a proxy.
    const plain = JSON.parse(JSON.stringify(record)) as QuizRecord
    await putQuizRecord(plain)
    const others = recordsFor(record.bookId).filter((entry) => entry.id !== plain.id)
    if (others.length < recordsFor(record.bookId).length) {
      set(record.bookId, [plain, ...others])
      return
    }
    const all = [plain, ...others]
    const drop = new Set(overflow(all))
    for (const id of drop) await deleteQuizRecord(id).catch(() => undefined)
    set(
      record.bookId,
      all.filter((entry) => !drop.has(entry.id)),
    )
  }

  async function remove(bookId: string, id: string): Promise<void> {
    await deleteQuizRecord(id)
    set(
      bookId,
      recordsFor(bookId).filter((entry) => entry.id !== id),
    )
  }

  /** Let every quiz of a book go (kept notes stay in the notes). */
  async function clear(bookId: string): Promise<void> {
    for (const record of recordsFor(bookId)) await deleteQuizRecord(record.id)
    set(bookId, [])
  }

  /** The reader kept this quiz in the notes. */
  async function markKept(bookId: string, id: string, noteId: string): Promise<void> {
    const record = recordsFor(bookId).find((entry) => entry.id === id)
    if (!record) return
    const kept = { ...record, keptNoteId: noteId }
    await putQuizRecord(JSON.parse(JSON.stringify(kept)) as QuizRecord)
    set(
      bookId,
      recordsFor(bookId).map((entry) => (entry.id === id ? kept : entry)),
    )
  }

  return { byBook, recordsFor, load, save, remove, clear, markKept }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useQuizHistoryStore, import.meta.hot))
