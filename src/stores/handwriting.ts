/**
 * Reading an ink card into words (ADR-056): one request to a model that reads
 * images, recorded in the book's spend like any other. Nothing is saved here —
 * the words go back to the annotation sheet, for the reader to check and keep.
 */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { buildHandwritingMessages, cleanTranscription, pickVisionModel } from '@/lib/handwriting'
import type { InkStroke } from '@/lib/ink'
import { estimateUsage } from '@/lib/tokens'
import { failureWordsIn } from '@/i18n/bundles'
import { sketchPng } from '@/services/inkImage'
import { NanoGptError, streamChat, type ChatUsage } from '@/services/nanogpt'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'

export const useHandwritingStore = defineStore('handwriting', () => {
  const pending = ref(false)
  const failure = ref<Failure | null>(null)
  /** The book's own model, when it has one: tried first. */
  const bookModelId = ref<string | null>(null)
  let inFlight: AbortController | null = null

  /** Who would read it: the reader's choice if it sees, else the cheapest that does. */
  const model = computed(() => {
    const settings = useSettingsStore()
    return pickVisionModel(settings.models, [
      bookModelId.value,
      settings.modelId,
      ...settings.favoriteModelIds,
    ])
  })

  function cancel(): void {
    inFlight?.abort()
    inFlight = null
    pending.value = false
  }

  /** The card's words, or null (and a `failure` to say why). */
  async function read(bookId: string, strokes: readonly InkStroke[]): Promise<string | null> {
    const settings = useSettingsStore()
    const chosen = model.value
    failure.value = null
    if (!chosen || strokes.length === 0 || pending.value) return null
    const words = failureWordsIn(useLanguageStore().code)
    const unset = setupFailure(settings.apiKey.trim().length > 0, true, words)
    if (unset) {
      failure.value = unset
      return null
    }
    pending.value = true
    const controller = new AbortController()
    inFlight = controller
    let raw = ''
    const record = async (
      usage: ChatUsage,
      options: { billedUsd?: number | null; estimated?: boolean },
    ): Promise<void> => {
      await useSpendStore()
        .record(bookId, chosen.id, usage, options)
        .catch((error: unknown) => {
          console.warn('[bookworm] could not record what reading the handwriting cost', error)
        })
    }
    const { messages, texts } = buildHandwritingMessages(await sketchPng(strokes))
    try {
      const { usage, billedUsd } = await streamChat({
        apiKey: settings.apiKey,
        model: chosen.id,
        thinking: settings.isThinking(chosen.id),
        messages,
        maxTokens: 1200,
        onDelta: (text) => {
          raw += text
        },
        signal: controller.signal,
      })
      await record(usage ?? estimateUsage(texts, raw), {
        billedUsd,
        estimated: usage === null && billedUsd === null,
      })
      if (controller.signal.aborted) return null
      return cleanTranscription(raw)
    } catch (cause) {
      if (raw.length > 0) await record(estimateUsage(texts, raw), { estimated: true })
      if (controller.signal.aborted) return null
      const status = cause instanceof NanoGptError ? cause.status : null
      const detail = cause instanceof NanoGptError ? cause.detail : null
      failure.value = describeFailure(status, navigator.onLine !== false, words, detail)
      return null
    } finally {
      if (inFlight === controller) inFlight = null
      pending.value = false
    }
  }

  return { pending, failure, bookModelId, model, read, cancel }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useHandwritingStore, import.meta.hot))
