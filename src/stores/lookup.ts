/**
 * One word, one small answer.
 *
 * This is the assistant, but not the conversation: a gloss carries no history,
 * lands in no transcript, and is gone when the reader closes it. What it does
 * share with the chat is the money — a lookup is a model call like any other,
 * so it is recorded in the same ledger and shows up in the book's spend.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { failureWordsIn } from '@/i18n/bundles'
import { buildLookupMessages, sentenceAround } from '@/lib/lookup'
import { DEFAULT_LANGUAGE, englishName, languageName } from '@/lib/language'
import type { BookInfo, ChatMessage } from '@/lib/prompt'
import { buildTranslateMessages } from '@/lib/translate'
import { stripThinking } from '@/lib/thinking'

import { NanoGptError, streamChat, type ChatUsage } from '@/services/nanogpt'
import { estimateUsage } from '@/lib/tokens'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'

export const useLookupStore = defineStore('lookup', () => {
  /** The word being glossed, or the passage being translated; null when the
   *  card is closed. */
  const term = ref<string | null>(null)
  /** A gloss of a word, or a passage put into the reader's language (FEAT-11). */
  const mode = ref<'gloss' | 'translate'>('gloss')
  /** The sentence it was taken from, shown so the reader can see the context
   *  the answer was given. */
  const sentence = ref('')
  const answer = ref('')
  const pending = ref(false)
  /** Why the gloss did not arrive, classified — same vocabulary the chat
   *  uses, so a rejected key reads the same in both places. */
  const failure = ref<Failure | null>(null)
  /** The last lookup, so it can simply be asked again. */
  let lastAttempt: (() => Promise<void>) | null = null

  /**
   * Glosses already paid for this session, keyed by book, word and sentence.
   * Tapping the same word twice on the same page is a common thing to do —
   * charging for it twice is not.
   */
  const cache = new Map<string, string>()
  let inFlight: AbortController | null = null

  function close(): void {
    inFlight?.abort()
    inFlight = null
    term.value = null
    mode.value = 'gloss'
    sentence.value = ''
    answer.value = ''
    failure.value = null
    pending.value = false
  }

  /**
   * Look `word` up, using `context` — the block of text it was selected in —
   * to find the sentence it belongs to.
   */
  async function look(
    bookId: string,
    book: BookInfo,
    word: string,
    context: string,
    modelOverride: string | null = null,
  ): Promise<void> {
    inFlight?.abort()
    mode.value = 'gloss'
    term.value = word
    sentence.value = sentenceAround(context, word)
    lastAttempt = () => look(bookId, book, word, context, modelOverride)
    // A gloss is about the word HERE, on a page the reader has reached — there
    // is nothing to be gained by letting it range over the rest of the book,
    // and a spoiler in a margin note is the worst place for one.
    const language = useLanguageStore()
    const answerIn = language.code === DEFAULT_LANGUAGE ? null : languageName(language.code)
    await run(
      bookId,
      modelOverride,
      `${bookId}::${word.toLowerCase()}::${sentence.value}`,
      buildLookupMessages(book, word, sentence.value, false, answerIn),
    )
  }

  /** Put a passage into the reader's language (FEAT-11). */
  async function translate(
    bookId: string,
    book: BookInfo,
    passage: string,
    modelOverride: string | null = null,
  ): Promise<void> {
    inFlight?.abort()
    const language = useLanguageStore()
    mode.value = 'translate'
    term.value = passage
    sentence.value = ''
    lastAttempt = () => translate(bookId, book, passage, modelOverride)
    await run(
      bookId,
      modelOverride,
      `${bookId}::translate::${language.code}::${passage}`,
      buildTranslateMessages(book, passage, englishName(language.code)),
    )
  }

  /** One small request, streamed into `answer`, paid for once, recorded. */
  async function run(
    bookId: string,
    modelOverride: string | null,
    key: string,
    messages: ChatMessage[],
  ): Promise<void> {
    const settings = useSettingsStore()
    const modelId = (modelOverride ?? settings.modelId).trim()
    answer.value = ''
    failure.value = null

    const words = failureWordsIn(useLanguageStore().code)
    const unset = setupFailure(settings.apiKey.trim().length > 0, modelId.length > 0, words)
    if (unset) {
      failure.value = unset
      return
    }

    const remembered = cache.get(key)
    if (remembered !== undefined) {
      answer.value = remembered
      return
    }

    const sentTexts = messages.map((message) => message.content)
    const recordSpend = async (
      usage: ChatUsage,
      options: { billedUsd?: number | null; estimated?: boolean },
    ): Promise<void> => {
      await useSpendStore()
        .record(bookId, modelId, usage, options)
        .catch((error: unknown) => {
          console.warn('[bookworm] could not record what this lookup cost', error)
        })
    }

    pending.value = true
    const controller = new AbortController()
    inFlight = controller
    try {
      let raw = ''
      const { usage, billedUsd, reasoned } = await streamChat({
        apiKey: settings.apiKey,
        model: modelId,
        thinking: settings.isThinking(modelId),
        messages,
        onDelta: (text) => {
          // An answer that arrived after the card was closed belongs to nobody.
          if (controller.signal.aborted) return
          raw += text
          answer.value = stripThinking(raw)
        },
        signal: controller.signal,
      })
      if (reasoned) settings.noteThinking(modelId)
      if (controller.signal.aborted) return
      if (answer.value.trim().length > 0) cache.set(key, answer.value)
      await recordSpend(usage ?? estimateUsage(sentTexts, answer.value), {
        billedUsd,
        estimated: usage === null && billedUsd === null,
      })
    } catch (cause) {
      // Closed or cut off after it had started: still billed.
      if (answer.value.length > 0) {
        await recordSpend(estimateUsage(sentTexts, answer.value), { estimated: true })
      }
      if (controller.signal.aborted) return
      const status = cause instanceof NanoGptError ? cause.status : null
      const detail = cause instanceof NanoGptError ? cause.detail : null
      failure.value = describeFailure(status, navigator.onLine !== false, words, detail)
    } finally {
      if (inFlight === controller) inFlight = null
      pending.value = false
    }
  }

  /** Ask for the same gloss again. */
  async function retry(): Promise<void> {
    if (!lastAttempt || pending.value) return
    await lastAttempt()
  }

  return { term, mode, sentence, answer, pending, failure, look, translate, retry, close }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useLookupStore, import.meta.hot))
