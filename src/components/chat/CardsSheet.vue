<script setup lang="ts">
/**
 * Flashcards, over the conversation (Angel, 2026-12-03: "its own thing, just
 * like the quiz is its own thing").
 *
 * Two views: the book's own deck — how many, how many due, Review — and a new
 * deck: how many cards, over how much of the book, about what. The model
 * writes them once (lib/cards); the reader looks them over here, unticks any
 * not worth keeping, and keeps the rest. Reviewing happens in its own sheet
 * (ReviewOverlay), from here or from the library.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  CARDS_COUNTS,
  CARDS_NOTE_MAX,
  clampCardsCount,
  composeCardsRequest,
  toggleFocus,
  type CardsSetup,
} from '@/lib/cards'
import { QUIZ_FOCUSES, QUIZ_SCOPES, type QuizFocus } from '@/lib/quiz'
import { useCardsStore } from '@/stores/cards'
import { useFocusTrap } from '@/composables/useFocusTrap'
import { useI18n, type MessageKey } from '@/i18n'
import AssistantTrouble from '@/components/chat/AssistantTrouble.vue'
import WaitLine from '@/components/ui/WaitLine.vue'
import ModelRetry from '@/components/chat/ModelRetry.vue'
import { useSettingsStore } from '@/stores/settings'
import IconClose from '@/components/icons/IconClose.vue'

const { t } = useI18n()

const props = defineProps<{
  setup: CardsSetup
  estimateLabel: string
  estimateOver: boolean
  busy?: boolean
  bookId: string
  /** The model the deck would be asked of: the book's, or the app's. */
  model: string
}>()

const emit = defineEmits<{
  'update:setup': [setup: CardsSetup]
  close: []
  /** With a model for this deck only, in place of the book's. */
  write: [model?: string]
  review: []
}>()

const cards = useCardsStore()
void cards.load()

/*
 * The model this would be asked of failed last time (lib/modelRecord): said
 * before anything is spent, with one tap to use the suggested one instead —
 * for this time only; the book keeps its own model.
 */
const settings = useSettingsStore()
const failedBefore = computed(() => settings.structuredFailed(props.model))
const suggestion = computed(() =>
  failedBefore.value ? settings.structuredSuggestion(props.model) : null,
)
const useInstead = ref(false)

const deck = computed(() => cards.cardsFor(props.bookId))
const due = computed(() => cards.dueFor(props.bookId).length)
/** The deck first when there is one; a new deck when there is not. */
const view = ref<'deck' | 'new'>(deck.value.length > 0 ? 'deck' : 'new')
watch(
  () => cards.loaded,
  (ready) => {
    if (ready && deck.value.length > 0 && cards.phase === 'idle') view.value = 'deck'
  },
)

/** A deck being written or looked over belongs to this book only. */
const mine = computed(() => cards.draftBook === props.bookId)
const writing = computed(() => mine.value && cards.phase === 'writing')
const drafted = computed(() => mine.value && cards.phase === 'drafted')
const unwritten = computed(() => mine.value && cards.phase === 'unwritten')

/** Which drafts are ticked to keep: all of them, to start with. */
const chosen = ref<Set<number>>(new Set())
watch(
  () => cards.drafts,
  (list) => {
    chosen.value = new Set(list.map((_, index) => index))
  },
  { immediate: true },
)
function flip(index: number): void {
  const next = new Set(chosen.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  chosen.value = next
}
const justKept = ref<number | null>(null)
/**
 * The deck's answers are hidden: the reader saw them once, looking the deck
 * over, and a list of answers on every return would give away what the next
 * review is meant to test. Review shows them for as long as the reader wants.
 */
const answersShown = ref(false)
/** A sitting tests what is hidden: the answers go away before it starts, so
 *  coming back from it (or from the book) finds them hidden too. */
function startSitting(): void {
  answersShown.value = false
  emit('review')
}
async function keep(): Promise<void> {
  justKept.value = await cards.keep([...chosen.value].sort((a, b) => a - b))
  view.value = 'deck'
}

const label = (key: string) => t(key as MessageKey)
const request = computed(() => composeCardsRequest(props.setup))

function change(patch: Partial<CardsSetup>): void {
  emit('update:setup', { ...props.setup, ...patch })
}
function flipFocus(id: QuizFocus): void {
  change({ focus: toggleFocus(props.setup.focus, id) })
}
function write(model?: string): void {
  if (props.busy || writing.value) return
  justKept.value = null
  emit('write', model ?? (useInstead.value ? (suggestion.value ?? undefined) : undefined))
}

const sheetRef = ref<HTMLElement | null>(null)
useFocusTrap(sheetRef)
onMounted(() => {
  void nextTick(() => sheetRef.value?.querySelector<HTMLElement>('button, input')?.focus())
})
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  }
}
</script>

<template>
  <div
    ref="sheetRef"
    class="cards-sheet"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    :aria-label="t('cards.title')"
    data-testid="cards-sheet"
    @keydown="onKeydown"
  >
    <header class="head">
      <strong>{{ t('cards.title') }}</strong>
      <span class="lede">{{ t('cards.lede') }}</span>
      <span class="views" role="tablist">
        <button
          type="button"
          role="tab"
          class="view"
          :aria-selected="view === 'deck'"
          data-testid="cards-view-deck"
          @click="view = 'deck'"
        >
          {{ t('cards.deckTab', { n: deck.length }) }}
        </button>
        <button
          type="button"
          role="tab"
          class="view"
          :aria-selected="view === 'new'"
          data-testid="cards-view-new"
          @click="view = 'new'"
        >
          {{ t('cards.newTab') }}
        </button>
      </span>
      <button
        type="button"
        class="icon-btn"
        data-testid="cards-close"
        :aria-label="t('overlay.close')"
        :title="t('overlay.close')"
        @click="emit('close')"
      >
        <IconClose class="ctl-icon" aria-hidden="true" />
      </button>
    </header>

    <AssistantTrouble v-if="mine && cards.failure" :failure="cards.failure" class="trouble" />

    <!-- ————— being written ————— -->
    <div v-if="writing" class="body" data-testid="cards-writing">
      <WaitLine
        :label="t('cards.writing')"
        stoppable
        stop-testid="cards-stop"
        @stop="cards.stop()"
      />
    </div>

    <!-- ————— written: look them over ————— -->
    <template v-else-if="drafted">
      <p class="status">{{ t('cards.drafted', { n: cards.drafts.length }) }}</p>
      <ol class="body drafts" data-testid="cards-drafts">
        <li
          v-for="(draft, index) in cards.drafts"
          :key="index"
          :class="{ off: !chosen.has(index) }"
        >
          <label>
            <input
              type="checkbox"
              :checked="chosen.has(index)"
              :data-testid="`cards-draft-${index}`"
              @change="flip(index)"
            />
            <span class="card-face">
              <span class="front">{{ draft.front }}</span>
              <span class="back">{{ draft.back }}</span>
            </span>
          </label>
        </li>
      </ol>
      <footer class="foot">
        <span class="summary"></span>
        <button type="button" class="ghost" data-testid="cards-discard" @click="cards.discard()">
          {{ t('cards.discard') }}
        </button>
        <button
          type="button"
          class="start"
          :disabled="chosen.size === 0"
          data-testid="cards-keep"
          @click="keep"
        >
          {{ t('cards.keep', { n: chosen.size }) }}
        </button>
      </footer>
    </template>

    <!-- ————— came back unreadable ————— -->
    <div v-else-if="unwritten" class="body stack" data-testid="cards-unwritten">
      <p class="status first">{{ t('cards.unwritten') }}</p>
      <!-- In the wrong form: another model first (ModelRetry). -->
      <ModelRetry
        v-if="cards.unwritten === 'format' && cards.writtenWith"
        :failed="cards.writtenWith"
        testid="cards-retry"
        @retry="(model) => write(model)"
      />
      <div class="row">
        <button type="button" class="ghost" @click="cards.discard()">
          {{ t('cards.cancel') }}
        </button>
        <button
          v-if="cards.unwritten !== 'format' || !cards.writtenWith"
          type="button"
          class="start"
          data-testid="cards-retry"
          @click="write()"
        >
          {{ t('cards.tryAgain') }}
        </button>
      </div>
    </div>

    <!-- ————— the book's deck ————— -->
    <template v-else-if="view === 'deck'">
      <div class="body" data-testid="cards-deck">
        <p v-if="justKept !== null" class="status kept" role="status">
          {{ t('cards.kept', { n: justKept }) }}
        </p>
        <template v-if="deck.length > 0">
          <div class="deck-head">
            <span class="deck-count" data-testid="cards-deck-count">{{
              t('cards.deckSummary', { n: deck.length, due })
            }}</span>
            <!-- Two things to do with a deck (Angel, 2026-12-03): Start goes
                 through the cards that are due, answers hidden; Review shows
                 every card with its answer, to study them, until hidden again. -->
            <span class="deck-actions">
              <button
                type="button"
                class="ghost"
                :aria-pressed="answersShown"
                data-testid="cards-review"
                @click="answersShown = !answersShown"
              >
                {{ answersShown ? t('cards.hideAnswers') : t('cards.review') }}
              </button>
              <button
                type="button"
                class="start"
                :disabled="due === 0"
                data-testid="cards-start"
                @click="startSitting"
              >
                {{ t('cards.start') }}
              </button>
            </span>
          </div>
          <ul class="deck">
            <li v-for="card in deck" :key="card.id">
              <span class="card-face">
                <span class="front">{{ card.front }}</span>
                <span v-if="answersShown" class="back" data-testid="cards-deck-back">{{
                  card.back
                }}</span>
              </span>
              <button
                type="button"
                class="x-btn"
                :aria-label="t('cards.remove')"
                :title="t('cards.remove')"
                data-testid="cards-remove"
                @click="cards.remove(card.id)"
              >
                <IconClose class="ctl-icon" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </template>
        <p v-else class="status">{{ t('cards.deckEmpty') }}</p>
      </div>
    </template>

    <!-- ————— a new deck ————— -->
    <template v-else>
      <div class="body setup">
        <fieldset class="field">
          <legend>{{ t('cards.howMany') }}</legend>
          <div class="chips">
            <button
              v-for="option in CARDS_COUNTS"
              :key="option"
              type="button"
              class="chip"
              :class="{ on: setup.count === option }"
              :aria-pressed="setup.count === option"
              :data-testid="`cards-count-${option}`"
              @click="change({ count: clampCardsCount(option) })"
            >
              {{ option }}
            </button>
          </div>
        </fieldset>
        <fieldset class="field">
          <legend>{{ t('quiz.overWhat') }}</legend>
          <div class="chips">
            <button
              v-for="option in QUIZ_SCOPES"
              :key="option.id"
              type="button"
              class="chip"
              :class="{ on: setup.scope === option.id }"
              :aria-pressed="setup.scope === option.id"
              :title="label(option.hintKey)"
              :data-testid="`cards-scope-${option.id}`"
              @click="change({ scope: option.id })"
            >
              {{ label(option.labelKey) }}
            </button>
          </div>
          <p v-if="setup.scope === 'whole-book'" class="warn">{{ t('quiz.spoilerWarn') }}</p>
        </fieldset>
        <fieldset class="field">
          <legend>{{ t('quiz.focusTitle') }}</legend>
          <div class="chips" role="group">
            <button
              v-for="option in QUIZ_FOCUSES"
              :key="option.id"
              type="button"
              class="chip"
              :class="{ on: setup.focus.includes(option.id) }"
              :aria-pressed="setup.focus.includes(option.id)"
              :title="label(option.hintKey)"
              :data-testid="`cards-focus-${option.id}`"
              @click="flipFocus(option.id)"
            >
              {{ label(option.labelKey) }}
            </button>
          </div>
        </fieldset>
        <label class="note-row">
          <span class="note-label">{{ t('quiz.noteTitle') }}</span>
          <input
            type="text"
            :value="setup.note"
            :maxlength="CARDS_NOTE_MAX"
            :placeholder="t('cards.notePlaceholder')"
            data-testid="cards-note"
            @change="change({ note: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <details class="request">
          <summary>{{ t('quiz.seeRequest') }}</summary>
          <pre data-testid="cards-request">{{ request }}</pre>
        </details>
      </div>
      <p v-if="failedBefore" class="model-warn" data-testid="cards-model-warn">
        {{ t('structured.failedBefore', { model: settings.modelName(model) }) }}
        <button
          v-if="suggestion"
          type="button"
          class="linky"
          :aria-pressed="useInstead"
          data-testid="cards-use-instead"
          @click="useInstead = !useInstead"
        >
          {{
            useInstead
              ? t('structured.usingInstead', { model: settings.modelName(suggestion) })
              : t('structured.useInstead', { model: settings.modelName(suggestion) })
          }}
        </button>
      </p>
      <footer class="foot">
        <span class="summary"></span>
        <span class="estimate" :class="{ over: estimateOver }" data-testid="cards-estimate">
          {{ estimateOver ? t('chat.wontFit') : '' }}{{ estimateLabel }}
        </span>
        <button type="button" class="ghost" @click="emit('close')">{{ t('cards.cancel') }}</button>
        <button
          type="button"
          class="start"
          :disabled="busy"
          data-testid="cards-write"
          @click="write()"
        >
          {{ t('cards.write') }}
        </button>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.cards-sheet:focus {
  outline: none;
}
.cards-sheet {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  padding: 0.2rem 1rem 0.9rem;
  background: var(--bg-panel);
  container-type: inline-size;
}
.head {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  padding: 0 0 0.5rem;
  border-bottom: 1px solid var(--hair-soft);
}
.head strong {
  font-family: var(--font-display, 'Cinzel', serif);
  letter-spacing: 0.08em;
}
.lede {
  flex: 1;
  min-width: 0;
  color: var(--text-faint);
  font-size: 0.82rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.views {
  display: flex;
  gap: 0.9rem;
  margin-inline-end: 0.4rem;
}
.view {
  white-space: nowrap;
  padding: 0.1rem 0;
  border: 0;
  border-block-end: 1px solid transparent;
  border-radius: 0;
  background: none;
  font-size: 0.6rem;
  color: var(--text-faint);
}
.view[aria-selected='true'] {
  color: var(--gold);
  border-block-end-color: var(--gold);
}
.icon-btn,
.x-btn {
  align-self: center;
  display: grid;
  place-items: center;
  flex: none;
  width: 1.6rem;
  height: 1.6rem;
  padding: 0;
  border-color: transparent;
  border-radius: 50%;
  color: var(--text-faint);
}
.icon-btn:hover,
.x-btn:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
.ctl-icon {
  width: 12px;
  height: 12px;
  display: block;
}
.trouble {
  margin-top: 0.6rem;
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.8rem 0.2rem 0.2rem;
}
.body.stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
}
.row {
  display: flex;
  gap: 0.6rem;
}
.status {
  margin: 0.6rem 0 0;
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
}
.status.first {
  margin: 0;
}
.status.kept {
  margin: 0 0 0.6rem;
  color: var(--gold);
}
.setup {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 0.9rem 1.8rem;
}
.setup .note-row,
.setup .request {
  grid-column: 1 / -1;
}
@container (max-width: 52rem) {
  .setup {
    grid-template-columns: minmax(0, 1fr);
  }
}
.field {
  border: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.field legend,
.note-label {
  padding: 0;
  margin-bottom: 0.4rem;
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.chips {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}
.chip {
  padding: 0.45em 0.8em;
  font-size: 0.56rem;
  color: var(--text-dim);
  border-color: var(--hair-soft);
}
.chip:hover:not(:disabled) {
  color: var(--gold);
}
.chip.on {
  color: var(--gold);
  border-color: var(--gold);
  background: rgba(209, 146, 30, 0.09);
  box-shadow:
    inset 0 0 0 2px var(--bg-panel),
    inset 0 0 0 3px var(--gold-deep);
}
.warn {
  margin: 0.4rem 0 0;
  color: var(--gold-mid);
  font-size: 0.8rem;
}
.note-row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.note-label {
  flex: none;
  margin: 0;
}
.note-row input {
  flex: 1;
  min-width: 0;
}
.request {
  font-size: 0.76rem;
  color: var(--text-faint);
}
.request summary {
  cursor: pointer;
}
.request pre {
  margin: 0.4rem 0 0;
  max-height: 9rem;
  overflow: auto;
  white-space: pre-wrap;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--text-dim);
}

/* A card in a list: question over answer, like the two sides of one slip. */
.drafts,
.deck {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.drafts li,
.deck li {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--bg-raise);
}
.drafts li.off {
  opacity: 0.45;
}
.drafts label {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  width: 100%;
  cursor: pointer;
}
.drafts input {
  margin-top: 0.3rem;
  accent-color: var(--gold);
}
.card-face {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.front {
  color: var(--text);
}
.back {
  font-size: 0.88rem;
  color: var(--text-faint);
}
.deck-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.7rem;
}
.deck-actions {
  display: flex;
  gap: 0.5rem;
}
.deck-count {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--text-dim);
}

.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--hair-soft);
}
.summary {
  margin-right: auto;
}
.estimate {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--text-faint);
  white-space: nowrap;
}
.estimate.over {
  color: var(--danger);
}
.foot button {
  white-space: nowrap;
}
.ghost {
  border-color: transparent;
  color: var(--text-faint);
}
.ghost:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
.start {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}
.start:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
}
.model-warn {
  flex-basis: 100%;
  margin: 0 0 0.2rem;
  color: var(--gold-mid);
  font-size: 0.82rem;
}
.model-warn .linky {
  margin-inline-start: 0.4rem;
  padding: 0;
  border: none;
  background: none;
  color: var(--gold);
  text-decoration: underline;
  text-transform: none;
  letter-spacing: normal;
  font-family: inherit;
  font-size: inherit;
}
.model-warn .linky[aria-pressed='true'] {
  text-decoration: none;
}
</style>
