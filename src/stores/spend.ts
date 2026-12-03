/** Tracks money spent on the LLM, aggregated from persisted spend records. */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { generateId } from '@/lib/id'
import { computeCostUsd } from '@/lib/cost'
import { addSpendRecord, listSpendRecords, type SpendRecord } from '@/services/db'
import type { ChatUsage } from '@/services/nanogpt'
import { useSettingsStore } from '@/stores/settings'

export interface RecordOptions {
  /** What NanoGPT said it charged. When known it wins over tokens × price. */
  billedUsd?: number | null
  /** The tokens are an estimate: the reply ended before NanoGPT reported usage. */
  estimated?: boolean
}

export const useSpendStore = defineStore('spend', () => {
  const records = ref<SpendRecord[]>([])
  const loaded = ref(false)

  const totalUsd = computed(() =>
    records.value.reduce((sum, record) => sum + (record.costUsd ?? 0), 0),
  )

  /** True when some requests had unknown pricing, so totals are lower bounds. */
  const hasUnpriced = computed(() => records.value.some((record) => record.costUsd === null))

  /** True when some of the total is an estimate (a stopped or cut-off reply). */
  const hasEstimated = computed(() => records.value.some((record) => record.estimated === true))

  function hasEstimatedForBook(bookId: string): boolean {
    return records.value.some((record) => record.bookId === bookId && record.estimated === true)
  }

  function totalForBook(bookId: string): number {
    return records.value
      .filter((record) => record.bookId === bookId)
      .reduce((sum, record) => sum + (record.costUsd ?? 0), 0)
  }

  async function load(): Promise<void> {
    if (loaded.value) return
    records.value = await listSpendRecords()
    loaded.value = true
  }

  /**
   * Record one model reply against a book.
   *
   * The bill NanoGPT reports is used when there is one — it already includes
   * prompt-cache and referral discounts that tokens × list price overstates.
   * Otherwise the cost is worked out from the model's price, which the reader
   * may never have loaded this session (a book opened straight after a
   * reload), so the list is fetched first.
   */
  async function record(
    bookId: string,
    modelId: string,
    usage: ChatUsage,
    options: RecordOptions = {},
  ): Promise<SpendRecord> {
    let costUsd = options.billedUsd ?? null
    if (costUsd === null) {
      const settings = useSettingsStore()
      if (settings.models.length === 0) {
        await settings.loadModels().catch((error: unknown) => {
          console.warn('[bookworm] could not load prices for a spend record', error)
        })
      }
      const model = settings.modelById(modelId)
      const pricing =
        model && model.promptPrice !== null && model.completionPrice !== null
          ? { promptPrice: model.promptPrice, completionPrice: model.completionPrice }
          : null
      costUsd = computeCostUsd(
        { promptTokens: usage.promptTokens, completionTokens: usage.completionTokens },
        pricing,
      )
    }
    const entry: SpendRecord = {
      id: generateId(),
      bookId,
      modelId,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      costUsd,
      at: Date.now(),
      ...(options.estimated === true ? { estimated: true } : {}),
    }
    await addSpendRecord(entry)
    records.value = [...records.value, entry]
    return entry
  }

  /**
   * An image bought for a book (a painted spine): priced per image, not per
   * token, so the cost is whatever the reply said it was — null when it said
   * nothing, which the total then reports as unpriced rather than as free.
   */
  async function recordImage(
    bookId: string,
    modelId: string,
    costUsd: number | null,
  ): Promise<void> {
    const entry: SpendRecord = {
      id: generateId(),
      bookId,
      modelId,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUsd,
      at: Date.now(),
    }
    await addSpendRecord(entry)
    records.value = [...records.value, entry]
  }

  return {
    records,
    loaded,
    totalUsd,
    hasUnpriced,
    hasEstimated,
    hasEstimatedForBook,
    totalForBook,
    load,
    record,
    recordImage,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useSpendStore, import.meta.hot))
