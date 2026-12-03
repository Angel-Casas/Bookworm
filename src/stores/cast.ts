/**
 * The cast list (FEAT-07): who is who, kept chapter by chapter, on this
 * device. Off until the reader turns it on for a book; then each chapter
 * they finish is sent — that chapter alone, with the list so far — and the
 * people in it are folded in (lib/cast). Paid like any question: recorded in
 * the book's spend.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import {
  MIN_SECTION_CHARS,
  buildCastMessages,
  emptyCast,
  mergeCast,
  parseCastReply,
  readCast,
  type BookCast,
} from '@/lib/cast'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { englishName } from '@/lib/language'
import { stripThinking } from '@/lib/thinking'
import { estimateUsage } from '@/lib/tokens'
import { failureWordsIn } from '@/i18n/bundles'
import { getBookCast, putBookCast } from '@/services/db'
import { getBookSections } from '@/services/bookText'
import { sectionNamingIn } from '@/i18n/bundles'
import { CHAPTER_DONE } from '@/lib/openings'
import { catchUpSections } from '@/lib/cast'
import type { BookFormat } from '@/lib/types'
import { NanoGptError, streamChat } from '@/services/nanogpt'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'

export interface CastBook {
  id: string
  title: string
  author: string | null
  modelId?: string | null
}

/** What the reader view knows of the book, for finding its chapters. */
export interface CastReading extends CastBook {
  format: BookFormat
  visitedSections?: number[]
}

export interface CastSection {
  index: number
  label: string
  position: string
  text: string
}

/** A copy IndexedDB can take: no Vue proxies inside. */
const plain = (cast: BookCast): BookCast => JSON.parse(JSON.stringify(cast)) as BookCast

export const useCastStore = defineStore('cast', () => {
  const byBook = ref<Record<string, BookCast>>({})
  /** The section being read for people, per book; null when none. */
  const working = ref<Record<string, number | null>>({})
  /** Why the last chapter could not be added, per book. */
  const failure = ref<Record<string, Failure | null>>({})
  /** One chapter at a time per book, in the order they were finished. */
  const queues = new Map<string, Promise<void>>()
  /** Chapters sent once this visit, kept or not: a failed one is not sent
   *  again by turning pages back and forth — only by the reader's "try again". */
  const tried = new Set<string>()

  function sectionsOf(book: CastReading, blob: Blob): Promise<CastSection[]> {
    return getBookSections(
      book.id,
      book.format,
      blob,
      sectionNamingIn(useLanguageStore().code, book.title),
    )
  }

  /**
   * Where the reader has read to. When it is the end of a chapter — and the
   * list is on for this book — that chapter's people are added. EPUB only: a
   * PDF's sections are its pages, and a request per page is not a cast list.
   */
  async function noteReadThrough(
    book: CastReading,
    blob: Blob,
    place: { sectionIndex: number; chars: number },
  ): Promise<void> {
    if (book.format !== 'epub') return
    const cast = await load(book.id)
    if (!cast.enabled || cast.sections.includes(place.sectionIndex)) return
    const key = `${book.id}:${place.sectionIndex}`
    if (tried.has(key)) return
    const section = (await sectionsOf(book, blob).catch(() => [])).find(
      (candidate) => candidate.index === place.sectionIndex,
    )
    if (!section || tried.has(key)) return
    if (section.text.length > 0 && place.chars / section.text.length < CHAPTER_DONE) return
    tried.add(key)
    await noteChapter(book, section)
  }

  /** The chapters read before the list was on (or that failed), not yet in it. */
  async function behind(book: CastReading, blob: Blob, current: number): Promise<CastSection[]> {
    const cast = await load(book.id)
    const sections = await sectionsOf(book, blob).catch(() => [])
    const wanted = new Set(
      catchUpSections(sections, book.visitedSections ?? [], current, cast.sections),
    )
    return sections.filter((section) => wanted.has(section.index))
  }

  /** The book's chapters with words in them — for the price of one, roughly. */
  async function chaptersOf(book: CastReading, blob: Blob): Promise<CastSection[]> {
    return (await sectionsOf(book, blob).catch(() => [])).filter(
      (section) => section.text.length >= MIN_SECTION_CHARS,
    )
  }

  function castFor(bookId: string): BookCast {
    return byBook.value[bookId] ?? emptyCast(bookId)
  }

  async function load(bookId: string): Promise<BookCast> {
    if (!byBook.value[bookId]) {
      const stored = readCast(await getBookCast(bookId).catch(() => undefined))
      byBook.value = { ...byBook.value, [bookId]: stored ?? emptyCast(bookId) }
    }
    return castFor(bookId)
  }

  async function save(cast: BookCast): Promise<void> {
    byBook.value = { ...byBook.value, [cast.bookId]: cast }
    await putBookCast(plain(cast)).catch((error: unknown) => {
      console.warn('[bookworm] could not keep the cast list', error)
    })
  }

  async function setEnabled(bookId: string, enabled: boolean): Promise<void> {
    const cast = await load(bookId)
    await save({ ...cast, enabled, updatedAt: Date.now() })
  }

  /** A chapter the reader has finished: add its people, once. */
  function noteChapter(book: CastBook, section: CastSection): Promise<void> {
    const previous = queues.get(book.id) ?? Promise.resolve()
    const next = previous.then(() => addChapter(book, section)).catch(() => undefined)
    queues.set(book.id, next)
    return next
  }

  async function addChapter(book: CastBook, section: CastSection): Promise<void> {
    const cast = await load(book.id)
    if (!cast.enabled || cast.sections.includes(section.index)) return
    // A title page or a dedication: nobody to find, nothing to pay for.
    if (section.text.trim().length < MIN_SECTION_CHARS) {
      await save({ ...cast, sections: [...cast.sections, section.index], updatedAt: Date.now() })
      return
    }
    const settings = useSettingsStore()
    const language = useLanguageStore()
    const words = failureWordsIn(language.code)
    const modelId = (book.modelId ?? settings.modelId).trim()
    const unset = setupFailure(settings.apiKey.trim().length > 0, modelId.length > 0, words)
    if (unset) {
      failure.value = { ...failure.value, [book.id]: unset }
      return
    }

    const messages = buildCastMessages(
      book,
      section.label,
      section.text,
      cast.entries,
      englishName(language.code),
    )
    working.value = { ...working.value, [book.id]: section.index }
    failure.value = { ...failure.value, [book.id]: null }
    let reply = ''
    try {
      const { usage, billedUsd, reasoned } = await streamChat({
        apiKey: settings.apiKey,
        model: modelId,
        thinking: settings.isThinking(modelId),
        messages,
        maxTokens: 3000,
        onDelta: (text) => {
          reply += text
        },
      })
      await useSpendStore()
        .record(
          book.id,
          modelId,
          usage ??
            estimateUsage(
              messages.map((m) => m.content),
              reply,
            ),
          {
            billedUsd,
            estimated: usage === null && billedUsd === null,
          },
        )
        .catch(() => undefined)
      if (reasoned) settings.noteThinking(modelId)
      const people = parseCastReply(stripThinking(reply))
      if (people === null) {
        // Paid for and unreadable: say so, and leave the chapter to be tried again.
        failure.value = { ...failure.value, [book.id]: describeFailure(500, true, words) }
        return
      }
      const latest = await load(book.id)
      await save({
        ...latest,
        entries: mergeCast(latest.entries, people, section),
        sections: [...new Set([...latest.sections, section.index])],
        updatedAt: Date.now(),
      })
    } catch (cause) {
      const status = cause instanceof NanoGptError ? cause.status : null
      failure.value = {
        ...failure.value,
        [book.id]: describeFailure(
          status,
          navigator.onLine !== false,
          words,
          cause instanceof NanoGptError ? cause.detail : null,
        ),
      }
    } finally {
      working.value = { ...working.value, [book.id]: null }
    }
  }

  /** The chapters read before it was turned on, in reading order. */
  async function catchUp(book: CastBook, sections: readonly CastSection[]): Promise<void> {
    failure.value = { ...failure.value, [book.id]: null }
    for (const section of [...sections].sort((a, b) => a.index - b.index)) {
      tried.add(`${book.id}:${section.index}`)
      await noteChapter(book, section)
      if (failure.value[book.id]) return
    }
  }

  return {
    byBook,
    working,
    failure,
    castFor,
    load,
    setEnabled,
    noteChapter,
    noteReadThrough,
    behind,
    chaptersOf,
    catchUp,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useCastStore, import.meta.hot))
