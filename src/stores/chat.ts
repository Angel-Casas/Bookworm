/** Per-book chat state and the send/stream orchestration. */
import { stripThinking } from '@/lib/thinking'
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { failureWordsIn } from '@/i18n/bundles'
import { buildMessages, type BookInfo, type ChatMessage, type Reference } from '@/lib/prompt'
import { getChatConversation, saveChatConversation } from '@/services/db'
import { NanoGptError, streamChat, type ChatUsage } from '@/services/nanogpt'
import { estimateUsage } from '@/lib/tokens'
import { useSettingsStore } from '@/stores/settings'
import { useLanguageStore } from '@/stores/language'
import { DEFAULT_LANGUAGE, languageName } from '@/lib/language'
import { useSpendStore } from '@/stores/spend'
import { trimHistory } from '@/lib/history'

export interface DisplayMessage {
  role: 'user' | 'assistant'
  content: string
  /** Labels of reference blocks that accompanied a user message. */
  referenceLabels?: string[]
  usage?: ChatUsage | null
  /** Cut off by a dropped connection before it finished; kept and marked. */
  interrupted?: boolean
  /**
   * The opening a question came from ("Where was I?"). Its `content` is the
   * instruction the model was given, in English; the transcript shows the
   * button's own words instead, in the reader's language.
   */
  openingId?: string
  /** On a question: the references sent with it that have a place in the
   *  book — what the answer's citations jump to. Stored, so they still work
   *  after a reload or a visit to another book (BUG-09). */
  sources?: Array<{ label: string; position: string }>
  /** On an answer: when it was kept as a note (BUG-11). */
  keptAt?: number
  /** On an answer: what it cost and which model gave it (FEAT-04). */
  cost?: { modelId: string; usd: number | null; estimated?: boolean }
}

export interface SendOptions {
  /** See DisplayMessage.openingId. */
  openingId?: string
  /** How many tokens the earlier conversation may take (lib/history). Without
   *  it the whole conversation is sent. */
  historyBudgetTokens?: number
  /** The reader's annotations, as a <reader-notes> block (lib/readerNotes). */
  readerNotes?: string
  /** What the transcript calls them, beside the book's references. */
  notesLabel?: string
}

export const useChatStore = defineStore('chat', () => {
  /** Conversations keyed by book id, mirrored to IndexedDB. */
  const conversations = ref<Record<string, DisplayMessage[]>>({})
  const loadedBooks = new Set<string>()
  const sending = ref(false)
  /**
   * Why the last attempt did not work, classified — not a string. A rejected
   * key and a dropped connection are different problems with different fixes,
   * and the panel can only offer the right one if it is told which happened.
   */
  const failure = ref<Failure | null>(null)
  /** The last question, kept so it can simply be asked again. */
  let lastAttempt: Parameters<typeof send> | null = null
  /**
   * The in-flight request, so it can be stopped. Every token of an answer the
   * reader has already judged wrong is money spent, and the panel used to
   * offer no way out but waiting.
   */
  let inFlight: AbortController | null = null

  /** Abort the current reply, KEEPING whatever has already arrived. */
  function stop(): void {
    inFlight?.abort()
    inFlight = null
  }

  /** Load a book's persisted conversation once per session. */
  async function ensureLoaded(bookId: string): Promise<void> {
    if (loadedBooks.has(bookId)) return
    loadedBooks.add(bookId)
    const stored = await getChatConversation(bookId).catch(() => undefined)
    if (stored && !(bookId in conversations.value)) {
      conversations.value = { ...conversations.value, [bookId]: stored.messages }
    }
  }

  async function persist(bookId: string): Promise<void> {
    const messages = (conversations.value[bookId] ?? []).map((message) => ({
      role: message.role,
      content: message.content,
      // Copy the array: Vue reactive proxies cannot be structured-cloned into
      // IndexedDB (DataCloneError), and nested arrays stay proxied.
      ...(message.referenceLabels ? { referenceLabels: [...message.referenceLabels] } : {}),
      ...(message.interrupted === true ? { interrupted: true } : {}),
      ...(message.openingId ? { openingId: message.openingId } : {}),
      // Plain copies for the same reason as the labels above.
      ...(message.sources
        ? {
            sources: message.sources.map((source) => ({
              label: source.label,
              position: source.position,
            })),
          }
        : {}),
      ...(message.keptAt != null ? { keptAt: message.keptAt } : {}),
      ...(message.cost
        ? {
            cost: {
              modelId: message.cost.modelId,
              usd: message.cost.usd,
              ...(message.cost.estimated === true ? { estimated: true } : {}),
            },
          }
        : {}),
    }))
    await saveChatConversation({ bookId, messages, updatedAt: Date.now() }).catch(
      (error: unknown) => {
        console.warn('[bookworm] could not save the conversation', error)
      },
    )
  }

  function messagesFor(bookId: string): DisplayMessage[] {
    return conversations.value[bookId] ?? []
  }

  function historyFor(bookId: string): ChatMessage[] {
    return messagesFor(bookId).map((message) => ({
      role: message.role,
      content: message.content,
    }))
  }

  async function send(
    bookId: string,
    book: BookInfo,
    question: string,
    references: Reference[],
    spoilersAllowed: boolean,
    modelOverride: string | null = null,
    options: SendOptions = {},
  ): Promise<void> {
    const settings = useSettingsStore()
    const modelId = (modelOverride ?? settings.modelId).trim()
    const words = failureWordsIn(useLanguageStore().code)
    const unset = setupFailure(settings.apiKey.trim().length > 0, modelId.length > 0, words)
    if (unset) {
      failure.value = unset
      return
    }
    if (sending.value) return

    lastAttempt = [bookId, book, question, references, spoilersAllowed, modelOverride, options]
    sending.value = true
    failure.value = null
    const controller = new AbortController()
    inFlight = controller

    // The latest exchanges that fit, not the whole thread (BUG-07): the panel
    // priced the question with exactly this cut.
    const history =
      options.historyBudgetTokens === undefined
        ? historyFor(bookId)
        : trimHistory(historyFor(bookId), options.historyBudgetTokens).kept
    // The assistant speaks to the reader in the reader's language; English is
    // passed as null because saying it adds nothing (see buildSystemPrompt).
    const language = useLanguageStore()
    const answerIn = language.code === DEFAULT_LANGUAGE ? null : languageName(language.code)
    const outgoing = buildMessages(
      book,
      spoilersAllowed,
      history,
      question,
      references,
      answerIn,
      settings.explainStyle,
      options.readerNotes ?? null,
    )
    const sentTexts = outgoing.map((message) => message.content)

    conversations.value = {
      ...conversations.value,
      [bookId]: [
        ...messagesFor(bookId),
        {
          role: 'user',
          content: question,
          referenceLabels: [
            ...references.map((reference) => reference.label),
            ...(options.readerNotes && options.notesLabel ? [options.notesLabel] : []),
          ],
          sources: references.flatMap((reference) =>
            reference.position ? [{ label: reference.label, position: reference.position }] : [],
          ),
          ...(options.openingId ? { openingId: options.openingId } : {}),
        },
        { role: 'assistant', content: '' },
      ],
    }
    // Everything below writes through the REACTIVE copies of the two new
    // turns. Writing to the plain objects pushed above is invisible to Vue:
    // the answer would sit unrendered until `sending` flipped, and then
    // appear all at once — which is exactly what it used to do.
    const thread = conversations.value[bookId] ?? []
    const asked = thread[thread.length - 2]
    const live = thread[thread.length - 1]
    if (!asked || !live) return

    // Tokens arrive far faster than anyone reads, so they are gathered and
    // painted once per frame rather than re-rendering the answer per token.
    let arriving = ''
    let frame: number | null = null
    let raw = ''
    const paint = (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame)
        frame = null
      }
      if (arriving.length === 0) return
      // Reasoning written into the answer (<think>…</think>) is not shown.
      raw += arriving
      arriving = ''
      live.content = stripThinking(raw)
    }

    /** A spend record must never turn a good answer into a failed one. */
    const recordSpend = async (
      usage: ChatUsage,
      options: { billedUsd?: number | null; estimated?: boolean },
    ): Promise<void> => {
      const entry = await useSpendStore()
        .record(bookId, modelId, usage, options)
        .catch((error: unknown) => {
          console.warn('[bookworm] could not record what this answer cost', error)
          return null
        })
      // The answer carries its own price and maker, for its turn head (FEAT-04).
      live.cost = {
        modelId,
        usd: entry?.costUsd ?? null,
        ...(entry?.estimated === true ? { estimated: true } : {}),
      }
    }

    try {
      const { usage, billedUsd, reasoned } = await streamChat({
        apiKey: settings.apiKey,
        model: modelId,
        thinking: settings.isThinking(modelId),
        messages: outgoing,
        onDelta: (text) => {
          arriving += text
          frame ??= requestAnimationFrame(() => {
            frame = null
            paint()
          })
        },
        signal: controller.signal,
      })
      paint()
      if (reasoned) settings.noteThinking(modelId)
      live.usage = usage
      // An answer that never reported its usage was still billed: count it,
      // and say that the count is an estimate.
      await recordSpend(usage ?? estimateUsage(sentTexts, live.content), {
        billedUsd,
        estimated: usage === null && billedUsd === null,
      })
    } catch (cause) {
      paint()
      const stopped = controller.signal.aborted
      if (live.content.length > 0) {
        // The model had started answering, so NanoGPT has billed this request
        // even though the stream ended before its usage arrived. The words
        // are the reader's — a stopped answer is kept as it is, and one cut
        // off by the connection is kept and marked — and what they cost is
        // counted as an estimate rather than not at all.
        if (!stopped) live.interrupted = true
        await recordSpend(estimateUsage(sentTexts, live.content), { estimated: true })
      } else {
        // Nothing arrived. A stopped reply loses its empty stub; a failed one
        // takes the question with it — left in, it reads as a question the
        // book ignored, and asking again would put it there twice.
        const dropped = stopped ? [live] : [live, asked]
        conversations.value = {
          ...conversations.value,
          [bookId]: messagesFor(bookId).filter((message) => !dropped.includes(message)),
        }
      }
      if (!stopped) {
        const status = cause instanceof NanoGptError ? cause.status : null
        const detail = cause instanceof NanoGptError ? cause.detail : null
        failure.value = describeFailure(status, navigator.onLine !== false, words, detail)
      }
    } finally {
      if (inFlight === controller) inFlight = null
      sending.value = false
      await persist(bookId)
    }
  }

  /**
   * Ask the same question again — the whole of what "Try again" means. An
   * answer the connection cut off is replaced by the new one rather than
   * left above it; its spend record stays, because it was paid for.
   */
  async function retry(): Promise<void> {
    if (!lastAttempt || sending.value) return
    failure.value = null
    const [bookId] = lastAttempt
    const thread = messagesFor(bookId)
    const last = thread[thread.length - 1]
    if (last?.role === 'assistant' && last.interrupted === true) {
      conversations.value = { ...conversations.value, [bookId]: thread.slice(0, -2) }
    }
    await send(...lastAttempt)
  }

  /** Mark an answer as kept, and remember it. Returns false if it already was. */
  async function markKept(bookId: string, index: number): Promise<boolean> {
    const message = conversations.value[bookId]?.[index]
    if (!message || message.role !== 'assistant' || message.keptAt != null) return false
    message.keptAt = Date.now()
    await persist(bookId)
    return true
  }

  async function clearConversation(bookId: string): Promise<void> {
    const { [bookId]: _removed, ...rest } = conversations.value
    conversations.value = rest
    await persist(bookId)
  }

  return {
    conversations,
    sending,
    failure,
    messagesFor,
    ensureLoaded,
    send,
    retry,
    stop,
    markKept,
    clearConversation,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useChatStore, import.meta.hot))
