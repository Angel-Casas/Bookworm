/** User settings persisted to localStorage (API key never leaves the device). */
import { ref, watch } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { describeFailure, type Failure } from '@/lib/failure'
import { failureWordsIn } from '@/i18n/bundles'
import { translateIn } from '@/i18n'
import { useLanguageStore } from '@/stores/language'
import { listModels, NanoGptError, type NanoModel } from '@/services/nanogpt'
import { DEFAULT_SPINE_MODEL, isSpineModel } from '@/lib/spineArt'
import { DEFAULT_MESSAGE_CAP_USD, normalizeMessageCap } from '@/lib/spendCap'
import { DEFAULT_EXPLAIN_STYLE, normalizeExplainStyle, type ExplainStyle } from '@/lib/prompt'
import { DEFAULT_MODEL_ID } from '@/config'
import {
  failedLastTime,
  modelToSuggest,
  noteOutcome,
  readModelRecord,
  type ModelRecord,
} from '@/lib/modelRecord'
import { looksLikeThinking } from '@/lib/thinking'

const THINKING_KEY = 'bookworm.thinkingModels.v1'
const MODEL_RECORD_KEY = 'bookworm.modelRecord.v1'

function readThinkingSeen(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(THINKING_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

const STORAGE_KEY = 'bookworm.settings.v1'

interface PersistedSettings {
  apiKey: string
  modelId: string
  favoriteModelIds: string[]
  /** The image model that paints spines on the shelf (lib/spineArt). */
  spineModelId: string
  /** Ask before a question estimated above this (USD); null = never ask. */
  messageCapUsd: number | null
  /** How the assistant explains: simply or in detail (lib/prompt). */
  explainStyle: ExplainStyle
  /** Send the reader's annotations with a question (lib/readerNotes). Off
   *  until asked for: they cost tokens on every question. */
  notesToAssistant: boolean
}

function readPersisted(): PersistedSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedSettings>
      return {
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        // An empty choice is a reader who never chose — the state every
        // install before the default existed was saved in.
        modelId:
          typeof parsed.modelId === 'string' && parsed.modelId.length > 0
            ? parsed.modelId
            : DEFAULT_MODEL_ID,
        favoriteModelIds: Array.isArray(parsed.favoriteModelIds)
          ? parsed.favoriteModelIds.filter((id): id is string => typeof id === 'string')
          : [],
        spineModelId: isSpineModel(parsed.spineModelId) ? parsed.spineModelId : DEFAULT_SPINE_MODEL,
        messageCapUsd: normalizeMessageCap(parsed.messageCapUsd),
        explainStyle: normalizeExplainStyle(parsed.explainStyle),
        notesToAssistant: parsed.notesToAssistant === true,
      }
    }
  } catch {
    // Corrupt or unavailable storage: fall through to defaults.
  }
  return {
    apiKey: '',
    modelId: DEFAULT_MODEL_ID,
    favoriteModelIds: [],
    spineModelId: DEFAULT_SPINE_MODEL,
    messageCapUsd: DEFAULT_MESSAGE_CAP_USD,
    explainStyle: DEFAULT_EXPLAIN_STYLE,
    notesToAssistant: false,
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const persisted = readPersisted()
  const apiKey = ref(persisted.apiKey)
  const modelId = ref(persisted.modelId)
  const favoriteModelIds = ref<string[]>(persisted.favoriteModelIds)
  const spineModelId = ref(persisted.spineModelId)
  const messageCapUsd = ref<number | null>(persisted.messageCapUsd)
  const explainStyle = ref<ExplainStyle>(persisted.explainStyle)
  const notesToAssistant = ref(persisted.notesToAssistant)
  const models = ref<NanoModel[]>([])
  const modelsLoading = ref(false)
  /** Why the model list would not load, classified — and always offered as a
   *  retry: the key field is on the same page as the list, so "open settings"
   *  would be pointing at itself. */
  const modelsFailure = ref<Failure | null>(null)

  watch(
    [
      apiKey,
      modelId,
      favoriteModelIds,
      spineModelId,
      messageCapUsd,
      explainStyle,
      notesToAssistant,
    ],
    () => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            apiKey: apiKey.value,
            modelId: modelId.value,
            favoriteModelIds: [...favoriteModelIds.value],
            spineModelId: spineModelId.value,
            messageCapUsd: messageCapUsd.value,
            explainStyle: explainStyle.value,
            notesToAssistant: notesToAssistant.value,
          }),
        )
      } catch {
        // Storage full/unavailable: settings simply won't persist.
      }
    },
    { deep: true },
  )

  async function loadModels(force = false): Promise<void> {
    if (modelsLoading.value || (models.value.length > 0 && !force)) return
    modelsLoading.value = true
    modelsFailure.value = null
    try {
      models.value = await listModels()
    } catch (error) {
      const status = error instanceof NanoGptError ? error.status : null
      const code = useLanguageStore().code
      const described = describeFailure(status, navigator.onLine !== false, failureWordsIn(code))
      modelsFailure.value = {
        ...described,
        action: 'retry',
        actionLabel: translateIn(code, 'failure.offline.action'),
      }
    } finally {
      modelsLoading.value = false
    }
  }

  function selectedModel(): NanoModel | null {
    return models.value.find((model) => model.id === modelId.value) ?? null
  }

  function modelById(id: string): NanoModel | null {
    return models.value.find((model) => model.id === id) ?? null
  }

  /** Set the limit from whatever was typed; an empty field means "never ask". */
  function setMessageCap(value: unknown): void {
    messageCapUsd.value = normalizeMessageCap(value)
  }

  /* ————— models that think before they answer (lib/thinking) ————— */
  const thinkingSeen = ref<string[]>(readThinkingSeen())
  /** By its name, or because it has been seen reasoning before. */
  function isThinking(id: string): boolean {
    return thinkingSeen.value.includes(id) || looksLikeThinking(id, modelById(id)?.name ?? '')
  }
  /** A reply came with reasoning: remember the model, so it gets room next time. */
  function noteThinking(id: string): void {
    if (thinkingSeen.value.includes(id)) return
    thinkingSeen.value = [...thinkingSeen.value, id].slice(-200)
    try {
      localStorage.setItem(THINKING_KEY, JSON.stringify(thinkingSeen.value))
    } catch {
      /* remembered for the visit */
    }
  }

  /* ————— which models manage a quiz or a deck (lib/modelRecord) ————— */
  const modelRecord = ref<ModelRecord>(
    (() => {
      try {
        return readModelRecord(JSON.parse(localStorage.getItem(MODEL_RECORD_KEY) ?? 'null'))
      } catch {
        return {}
      }
    })(),
  )
  /** A quiz or deck came back usable (or in a form it could not be used in). */
  function noteStructured(id: string, ok: boolean): void {
    modelRecord.value = noteOutcome(modelRecord.value, id, ok, Date.now())
    try {
      localStorage.setItem(MODEL_RECORD_KEY, JSON.stringify(modelRecord.value))
    } catch {
      /* remembered for the visit */
    }
  }
  /** This model's last quiz or deck could not be used. */
  function structuredFailed(id: string): boolean {
    return failedLastTime(modelRecord.value, id)
  }
  /** The model to offer in place of `current` for a quiz or a deck, if any. */
  function structuredSuggestion(current: string): string | null {
    return modelToSuggest(modelRecord.value, current, DEFAULT_MODEL_ID)
  }
  /** A model's name as the list gives it, else its id. */
  function modelName(id: string): string {
    return modelById(id)?.name ?? id
  }

  function isFavorite(id: string): boolean {
    return favoriteModelIds.value.includes(id)
  }

  function toggleFavorite(id: string): void {
    favoriteModelIds.value = isFavorite(id)
      ? favoriteModelIds.value.filter((candidate) => candidate !== id)
      : [...favoriteModelIds.value, id]
  }

  return {
    apiKey,
    modelId,
    favoriteModelIds,
    spineModelId,
    messageCapUsd,
    explainStyle,
    notesToAssistant,
    setMessageCap,
    models,
    modelsLoading,
    modelsFailure,
    loadModels,
    selectedModel,
    modelById,
    isFavorite,
    toggleFavorite,
    isThinking,
    noteThinking,
    modelRecord,
    noteStructured,
    structuredFailed,
    structuredSuggestion,
    modelName,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useSettingsStore, import.meta.hot))
