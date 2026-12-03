/**
 * Flashcards: a deck written once by the model, looked over, kept, and from
 * then on reviewed on their schedule with nothing more asked of it
 * (lib/cards, lib/srs).
 *
 * All of the reader's cards are held here at once: they are a few hundred
 * short strings at most, and the library's "due" count needs every book's.
 */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { stripThinking, whyUnreadable, type UnreadableReason } from '@/lib/thinking'
import {
  buildSystemPrompt,
  buildUserMessage,
  type BookInfo,
  type ChatMessage,
  type Reference,
} from '@/lib/prompt'
import {
  cardsReplyTokens,
  composeCardsRequest,
  dueCards,
  keepCard,
  parseCards,
  readCard,
  type CardDraft,
  type CardsSetup,
  type Flashcard,
} from '@/lib/cards'
import { review, type Grade } from '@/lib/srs'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { estimateUsage } from '@/lib/tokens'
import { DEFAULT_LANGUAGE, languageName } from '@/lib/language'
import { generateId } from '@/lib/id'
import { failureWordsIn } from '@/i18n/bundles'
import { NanoGptError, streamChat, type ChatUsage } from '@/services/nanogpt'
import { deleteCard, listCards, putCards } from '@/services/db'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'
import { useLibraryStore } from '@/stores/library'

export type DeckPhase = 'idle' | 'writing' | 'drafted' | 'unwritten'

export const useCardsStore = defineStore('cards', () => {
  const cards = ref<Flashcard[]>([])
  const loaded = ref(false)
  /** "Now", moved on each minute, so what is due comes due on screen. */
  const now = ref(Date.now())
  let clock = 0

  const phase = ref<DeckPhase>('idle')
  const drafts = ref<CardDraft[]>([])
  const failure = ref<Failure | null>(null)
  const unwritten = ref<UnreadableReason>('format')
  /** The book the deck being written is for, and where the reader was. */
  const draftBook = ref<string | null>(null)
  /** The model the last deck was asked of — for offering a different one. */
  const writtenWith = ref('')
  let draftPlace: string | null = null
  /** Reference label → where it is in the book, for each card's passage. */
  let sources: Record<string, string> = {}
  let controller: AbortController | null = null

  async function load(): Promise<void> {
    if (!clock) {
      clock = window.setInterval(() => {
        now.value = Date.now()
      }, 60_000)
    }
    if (loaded.value) return
    const at = Date.now()
    cards.value = (await listCards())
      .map((card) => readCard(card, at))
      .filter((card): card is Flashcard => card !== null)
    loaded.value = true
  }

  const cardsFor = (bookId: string): Flashcard[] =>
    cards.value.filter((card) => card.bookId === bookId)
  /**
   * A book taken off the shelf takes its cards with it, but its removal can
   * be undone for a few seconds before the database is touched — so cards
   * count only for books on the shelf, when the shelf is known.
   */
  const library = useLibraryStore()
  const shelved = computed(() =>
    library.books.length > 0 ? new Set(library.books.map((book) => book.id)) : null,
  )
  const dueFor = (bookId: string | null): Flashcard[] =>
    dueCards(cards.value, now.value, bookId).filter(
      (card) => shelved.value === null || shelved.value.has(card.bookId),
    )
  const dueCount = computed(() => dueFor(null).length)

  function answerIn(): string | null {
    const code = useLanguageStore().code
    return code === DEFAULT_LANGUAGE ? null : languageName(code)
  }

  async function record(
    bookId: string,
    modelId: string,
    usage: ChatUsage | null,
    billedUsd: number | null,
    sent: string[],
    reply: string,
  ): Promise<void> {
    await useSpendStore()
      .record(bookId, modelId, usage ?? estimateUsage(sent, reply), {
        billedUsd,
        estimated: usage === null && billedUsd === null,
      })
      .catch((error: unknown) => console.warn('[bookworm] could not record a deck cost', error))
  }

  /** Ask the model for a deck: the one request that carries the book. */
  async function write(
    forBook: string,
    book: BookInfo,
    setup: CardsSetup,
    references: Reference[],
    modelOverride: string | null,
    where: string | null,
  ): Promise<void> {
    const settings = useSettingsStore()
    const modelId = (modelOverride ?? settings.modelId).trim()
    failure.value = null
    const words = failureWordsIn(useLanguageStore().code)
    const unset = setupFailure(settings.apiKey.trim().length > 0, modelId.length > 0, words)
    if (unset) {
      failure.value = unset
      return
    }
    draftBook.value = forBook
    draftPlace = where
    sources = Object.fromEntries(
      references.flatMap((reference) =>
        reference.position ? [[reference.label, reference.position]] : [],
      ),
    )
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: buildSystemPrompt(
          book,
          setup.scope === 'whole-book',
          references.map((reference) => reference.label),
          answerIn(),
          settings.explainStyle,
        ),
      },
      { role: 'user', content: buildUserMessage(composeCardsRequest(setup), references) },
    ]
    phase.value = 'writing'
    drafts.value = []
    controller = new AbortController()
    let reply = ''
    try {
      const { usage, billedUsd, finishReason, reasoned } = await streamChat({
        apiKey: settings.apiKey,
        model: modelId,
        thinking: settings.isThinking(modelId),
        messages,
        onDelta: (text) => {
          reply += text
        },
        signal: controller.signal,
        maxTokens: cardsReplyTokens(setup.count),
      })
      if (reasoned) settings.noteThinking(modelId)
      await record(
        forBook,
        modelId,
        usage,
        billedUsd,
        messages.map((m) => m.content),
        reply,
      )
      const list = parseCards(stripThinking(reply), setup.count)
      writtenWith.value = modelId
      if (list) {
        settings.noteStructured(modelId, true)
        drafts.value = list
        phase.value = 'drafted'
      } else {
        unwritten.value = whyUnreadable(reply, finishReason)
        // Only a reply in the wrong form counts against the model (lib/modelRecord).
        if (unwritten.value === 'format') settings.noteStructured(modelId, false)
        phase.value = 'unwritten'
      }
    } catch (cause) {
      if (reply.length > 0) {
        await record(
          forBook,
          modelId,
          null,
          null,
          messages.map((m) => m.content),
          reply,
        )
      }
      phase.value = 'idle'
      if (!controller?.signal.aborted) {
        failure.value = describeFailure(
          cause instanceof NanoGptError ? cause.status : null,
          navigator.onLine !== false,
          words,
          cause instanceof NanoGptError ? cause.detail : null,
        )
      }
    } finally {
      controller = null
    }
  }

  /** Keep the drafts the reader left ticked; they are due at once. */
  async function keep(chosen: readonly number[]): Promise<number> {
    const bookId = draftBook.value
    if (!bookId) return 0
    const at = Date.now()
    const kept = chosen
      .map((index) => drafts.value[index])
      .filter((draft): draft is CardDraft => draft !== undefined)
      .map((draft) =>
        keepCard(
          draft,
          generateId(),
          bookId,
          draft.source ? (sources[draft.source] ?? null) : null,
          draft.source ?? draftPlace,
          at,
        ),
      )
    if (kept.length > 0) {
      await putCards(kept)
      cards.value = [...cards.value, ...kept]
    }
    // Kept cards are due "now" — the clock must have reached it, or a deck
    // just kept would wait up to a minute to count as due.
    now.value = Math.max(Date.now(), at)
    discard()
    return kept.length
  }

  function discard(): void {
    phase.value = 'idle'
    drafts.value = []
    failure.value = null
  }

  function stop(): void {
    controller?.abort()
  }

  /** The reader's answer to a card: its next date. */
  async function grade(id: string, answer: Grade): Promise<void> {
    const at = Date.now()
    const card = cards.value.find((entry) => entry.id === id)
    if (!card) return
    const next: Flashcard = { ...card, schedule: review(card.schedule, answer, at) }
    cards.value = cards.value.map((entry) => (entry.id === id ? next : entry))
    now.value = at
    await putCards([next])
  }

  async function remove(id: string): Promise<void> {
    cards.value = cards.value.filter((card) => card.id !== id)
    await deleteCard(id)
  }

  return {
    cards,
    loaded,
    now,
    phase,
    drafts,
    failure,
    unwritten,
    draftBook,
    writtenWith,
    load,
    cardsFor,
    dueFor,
    dueCount,
    write,
    keep,
    discard,
    stop,
    grade,
    remove,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useCardsStore, import.meta.hot))
