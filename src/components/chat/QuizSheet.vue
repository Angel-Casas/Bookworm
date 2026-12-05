<script setup lang="ts">
/**
 * Setting up a quiz, over the conversation.
 *
 * "Quiz me" is the one opening a reader has opinions about BEFORE it runs —
 * how many, over how much of the book, in what form, about what, and how hard.
 * So it is the one opening that asks first. Every choice is kept as a
 * preference; the reader's own words ("only about Elizabeth") ride along with
 * the request. The instruction actually sent is one tap away, unedited: the
 * quiz comes back as data (lib/quiz), so the words are Bookworm's, but they
 * are not hidden.
 *
 * The sheet covers the assistant rather than opening beside it: for the few
 * seconds this takes, setting up the quiz IS the panel's job.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  clampQuizCount,
  composeQuizRequest,
  QUIZ_COUNT_MAX,
  QUIZ_COUNT_MIN,
  QUIZ_COUNTS,
  QUIZ_DIFFICULTIES,
  QUIZ_FOCUSES,
  QUIZ_FORMATS,
  QUIZ_NOTE_MAX,
  QUIZ_SCOPES,
  QUIZ_TIMERS,
  toggleFocus,
  type QuizFocus,
  type QuizSetup,
} from '@/lib/quiz'
import IconClose from '@/components/icons/IconClose.vue'
import QuizHistory from '@/components/chat/QuizHistory.vue'
import type { QuizRecord } from '@/lib/quizHistory'
import { useFocusTrap } from '@/composables/useFocusTrap'
import { useI18n, type MessageKey } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'

const { t } = useI18n()

const props = defineProps<{
  setup: QuizSetup
  /** Size and price of what this scope will send, from the assistant. */
  estimateLabel: string
  estimateOver: boolean
  busy?: boolean
  bookId: string
  /** The quizzes finished on this book, newest first. */
  history: readonly QuizRecord[]
  /** The model the quiz would be asked of: the book's, or the app's. */
  model: string
}>()

const emit = defineEmits<{
  'update:setup': [setup: QuizSetup]
  close: []
  /** With a model for this quiz only, in place of the book's. */
  start: [model?: string]
  replay: [record: QuizRecord]
  resume: [record: QuizRecord]
  keep: [record: QuizRecord]
  remove: [record: QuizRecord]
  clear: []
}>()

/** A new quiz, or the ones already played on this book. */
const view = ref<'new' | 'history'>('new')

/*
 * Once the reader has set the quiz up and paused, the start button calls once
 * — two soft rings — so the eye finds it at the foot of the sheet (Angel,
 * 2026-12-03). After every pause, not every click: a ring per toggle would
 * nag.
 */
const calling = ref(false)
let callTimer = 0
watch(
  () => JSON.stringify(props.setup),
  () => {
    window.clearTimeout(callTimer)
    calling.value = false
    callTimer = window.setTimeout(() => {
      if (view.value === 'new' && !props.busy) calling.value = true
    }, 700)
  },
)
onBeforeUnmount(() => window.clearTimeout(callTimer))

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

const firstRef = ref<HTMLButtonElement | null>(null)
/** While the quiz is being set up, Tab stays in the sheet. */
const sheetRef = ref<HTMLElement | null>(null)
useFocusTrap(sheetRef)

const spoilers = computed(() => props.setup.scope === 'whole-book')
const request = computed(() => composeQuizRequest(props.setup))
const label = (key: string) => t(key as MessageKey)
const formatHint = computed(
  () => QUIZ_FORMATS.find((entry) => entry.id === props.setup.format)?.hintKey ?? '',
)
/** The quiz in one line, before it is bought. */
const summary = computed(() => {
  const format = QUIZ_FORMATS.find((entry) => entry.id === props.setup.format)
  const level = QUIZ_DIFFICULTIES.find((entry) => entry.id === props.setup.difficulty)
  const line = t('quiz.summary', {
    count: props.setup.count,
    format: format ? label(format.labelKey).toLowerCase() : '',
    level: level ? label(level.labelKey).toLowerCase() : '',
  })
  return props.setup.timer > 0
    ? `${line} · ${t('quiz.summaryTimed', { n: props.setup.timer })}`
    : line
})

onMounted(() => {
  void nextTick(() => firstRef.value?.focus())
})

function change(patch: Partial<QuizSetup>): void {
  emit('update:setup', { ...props.setup, ...patch })
}

function setCount(value: number): void {
  change({ count: clampQuizCount(value) })
}

function onCountInput(event: Event): void {
  setCount(Number((event.target as HTMLInputElement).value))
}

function flipFocus(id: QuizFocus): void {
  change({ focus: toggleFocus(props.setup.focus, id) })
}

function start(): void {
  if (props.busy || view.value !== 'new') return
  emit('start', useInstead.value ? (suggestion.value ?? undefined) : undefined)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    start()
  }
}
</script>

<template>
  <div
    ref="sheetRef"
    class="quiz-sheet"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    :aria-label="t('quiz.setup')"
    data-testid="quiz-sheet"
    @keydown="onKeydown"
  >
    <header class="quiz-head">
      <strong>{{ t('quiz.title') }}</strong>
      <span class="lede">{{ view === 'new' ? t('quiz.lede') : '' }}</span>
      <!-- Two views of one sheet: setting up a new quiz, and the ones played. -->
      <span class="views" role="tablist">
        <button
          type="button"
          role="tab"
          class="view"
          :aria-selected="view === 'new'"
          data-testid="quiz-view-new"
          @click="view = 'new'"
        >
          {{ t('quiz.newTab') }}
        </button>
        <button
          type="button"
          role="tab"
          class="view"
          :aria-selected="view === 'history'"
          data-testid="quiz-view-history"
          @click="view = 'history'"
        >
          {{ t('quiz.historyTab', { n: history.length }) }}
        </button>
      </span>
      <button
        type="button"
        class="icon-btn"
        data-testid="quiz-close"
        :aria-label="t('quiz.close')"
        :title="t('overlay.close')"
        @click="emit('close')"
      >
        <IconClose class="ctl-icon" aria-hidden="true" />
      </button>
    </header>

    <QuizHistory
      v-if="view === 'history'"
      :book-id="bookId"
      :records="history"
      @replay="emit('replay', $event)"
      @resume="emit('resume', $event)"
      @keep="emit('keep', $event)"
      @remove="emit('remove', $event)"
      @clear="emit('clear')"
    />
    <div v-else class="quiz-body">
      <div class="col">
        <fieldset class="field">
          <legend>{{ t('quiz.howMany') }}</legend>
          <div class="chips">
            <button
              v-for="(option, index) in QUIZ_COUNTS"
              :key="option"
              :ref="
                (el) => {
                  if (index === 0) firstRef = el as HTMLButtonElement
                }
              "
              type="button"
              class="chip"
              :class="{ on: setup.count === option }"
              :aria-pressed="setup.count === option"
              :data-testid="`quiz-count-${option}`"
              @click="setCount(option)"
            >
              {{ option }}
            </button>
            <label class="count-other">
              <span class="sr-only">{{ t('quiz.count') }}</span>
              <input
                type="number"
                :min="QUIZ_COUNT_MIN"
                :max="QUIZ_COUNT_MAX"
                :value="setup.count"
                data-testid="quiz-count-input"
                @input="onCountInput"
              />
            </label>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>{{ t('quiz.formatTitle') }}</legend>
          <div class="chips">
            <button
              v-for="option in QUIZ_FORMATS"
              :key="option.id"
              type="button"
              class="chip"
              :class="{ on: setup.format === option.id }"
              :aria-pressed="setup.format === option.id"
              :title="label(option.hintKey)"
              :data-testid="`quiz-format-${option.id}`"
              @click="change({ format: option.id })"
            >
              {{ label(option.labelKey) }}
            </button>
          </div>
          <p class="hint">{{ label(formatHint) }}</p>
        </fieldset>

        <fieldset class="field">
          <legend>{{ t('quiz.levelTitle') }}</legend>
          <div class="chips">
            <button
              v-for="option in QUIZ_DIFFICULTIES"
              :key="option.id"
              type="button"
              class="chip"
              :class="{ on: setup.difficulty === option.id }"
              :aria-pressed="setup.difficulty === option.id"
              :title="label(option.hintKey)"
              :data-testid="`quiz-level-${option.id}`"
              @click="change({ difficulty: option.id })"
            >
              {{ label(option.labelKey) }}
            </button>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>{{ t('quiz.timerTitle') }}</legend>
          <div class="chips">
            <button
              v-for="seconds in QUIZ_TIMERS"
              :key="seconds"
              type="button"
              class="chip"
              :class="{ on: setup.timer === seconds }"
              :aria-pressed="setup.timer === seconds"
              :title="t('quiz.timerHint')"
              :data-testid="`quiz-timer-${seconds}`"
              @click="change({ timer: seconds })"
            >
              {{ seconds === 0 ? t('quiz.timerOff') : t('quiz.timerSeconds', { n: seconds }) }}
            </button>
          </div>
          <p v-if="setup.timer > 0" class="hint">{{ t('quiz.timerHint') }}</p>
        </fieldset>
      </div>

      <div class="col">
        <fieldset class="field">
          <legend>{{ t('quiz.overWhat') }}</legend>
          <div class="chips stacked">
            <button
              v-for="option in QUIZ_SCOPES"
              :key="option.id"
              type="button"
              class="chip wide"
              :class="{ on: setup.scope === option.id }"
              :aria-pressed="setup.scope === option.id"
              :data-testid="`quiz-scope-${option.id}`"
              @click="change({ scope: option.id })"
            >
              <span class="chip-label">{{ label(option.labelKey) }}</span>
              <span class="chip-hint">{{ label(option.hintKey) }}</span>
            </button>
          </div>
          <!-- Scope owns the spoiler decision here too — there is no second box. -->
          <p v-if="spoilers" class="warn" data-testid="quiz-spoiler">
            {{ t('quiz.spoilerWarn') }}
          </p>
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
              :data-testid="`quiz-focus-${option.id}`"
              @click="flipFocus(option.id)"
            >
              {{ label(option.labelKey) }}
            </button>
          </div>
        </fieldset>

        <fieldset class="field">
          <legend>{{ t('quiz.optionsTitle') }}</legend>
          <label class="switch">
            <input
              type="checkbox"
              :checked="setup.hints"
              data-testid="quiz-hints"
              @change="change({ hints: ($event.target as HTMLInputElement).checked })"
            />
            <span>
              <span class="switch-label">{{ t('quiz.hints') }}</span>
              <span class="switch-hint">{{ t('quiz.hintsHint') }}</span>
            </span>
          </label>
          <label class="switch">
            <input
              type="checkbox"
              :checked="setup.cite"
              data-testid="quiz-cite"
              @change="change({ cite: ($event.target as HTMLInputElement).checked })"
            />
            <span>
              <span class="switch-label">{{ t('quiz.cite') }}</span>
              <span class="switch-hint">{{ t('quiz.citeHint') }}</span>
            </span>
          </label>
        </fieldset>
      </div>

      <div class="note-field">
        <label class="note-row">
          <span class="note-label">{{ t('quiz.noteTitle') }}</span>
          <input
            type="text"
            :value="setup.note"
            :maxlength="QUIZ_NOTE_MAX"
            :placeholder="t('quiz.notePlaceholder')"
            data-testid="quiz-note"
            @change="change({ note: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <details class="request">
          <summary data-testid="quiz-request-toggle">{{ t('quiz.seeRequest') }}</summary>
          <pre data-testid="quiz-request">{{ request }}</pre>
        </details>
      </div>
    </div>

    <footer v-if="view === 'new'" class="quiz-foot">
      <p v-if="failedBefore" class="model-warn" data-testid="quiz-model-warn">
        {{ t('structured.failedBefore', { model: settings.modelName(model) }) }}
        <button
          v-if="suggestion"
          type="button"
          class="linky"
          :aria-pressed="useInstead"
          data-testid="quiz-use-instead"
          @click="useInstead = !useInstead"
        >
          {{
            useInstead
              ? t('structured.usingInstead', { model: settings.modelName(suggestion) })
              : t('structured.useInstead', { model: settings.modelName(suggestion) })
          }}
        </button>
      </p>

      <span class="summary" data-testid="quiz-summary">{{ summary }}</span>
      <span
        class="estimate"
        :class="{ over: estimateOver }"
        data-testid="quiz-estimate"
        :title="estimateOver ? t('chat.overBudget') : t('quiz.estimate')"
      >
        {{ estimateOver ? t('chat.wontFit') : '' }}{{ estimateLabel }}
      </span>
      <button type="button" class="ghost" data-testid="quiz-cancel" @click="emit('close')">
        {{ t('quiz.cancel') }}
      </button>
      <button
        type="button"
        class="start"
        :class="{ calling }"
        :disabled="busy"
        data-testid="quiz-start"
        @click="start"
        @animationend="calling = false"
      >
        {{ t('quiz.start') }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
/* Focused only as a last resort (useFocusTrap) — a ring round the whole
   dialog would point at nothing. */
.quiz-sheet:focus {
  outline: none;
}
.quiz-sheet {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  /* inset:0 lands on the panel's PADDING box, so the sheet carries the
     panel's own padding to keep its edges off the border. */
  padding: 0.2rem 1rem 0.9rem;
  background: var(--bg-panel);
  /* The sheet answers to its OWN width, not the window's: detached to the
     side it is a narrow column inside a wide screen, and a viewport media
     query would give it three columns in a space that fits one. */
  container-type: inline-size;
}

.quiz-head {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  padding: 0 0 0.5rem;
  border-bottom: 1px solid var(--hair-soft);
}
/* A phone: the lede squeezed the title into a column of single words, four
   lines of a short sheet spent on a heading. The title says it alone. */
@media (max-width: 599px) {
  .quiz-head .lede {
    display: none;
  }
  .quiz-head .views {
    margin-inline-start: auto;
  }
}
.quiz-head strong {
  font-family: var(--font-display, 'Cinzel', serif);
  letter-spacing: 0.08em;
}
/* The two views: words that underline when chosen, like a contents page. */
.views {
  display: flex;
  gap: 0.9rem;
  margin-inline-end: 0.4rem;
}
.view {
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
.lede {
  flex: 1;
  color: var(--text-faint);
  font-size: 0.82rem;
}
.icon-btn {
  align-self: center;
  display: grid;
  place-items: center;
  width: 1.6rem;
  height: 1.6rem;
  padding: 0;
  border-color: transparent;
  border-radius: 50%;
  color: var(--text-faint);
}
.icon-btn:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
.ctl-icon {
  width: 12px;
  height: 12px;
  display: block;
}

/* Three columns, because the drawer is WIDE and SHORT: stacking the groups
   would push the prompt — the thing the reader came to check — below the
   fold. The prompt takes the last column and its full height. */
.quiz-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.8rem 0.2rem 0.2rem;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 0.6rem 1.8rem;
}
.col {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  min-width: 0;
}
.field {
  border: none;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.field legend {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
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
.chips.stacked {
  flex-direction: column;
  align-items: stretch;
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
/* Hovering a button already turns it gold app-wide, so CHOSEN needs to differ
   by more than colour or the pointer looks like the answer. */
.chip.on {
  color: var(--gold);
  border-color: var(--gold);
  background: rgba(209, 146, 30, 0.09);
  /* Chosen: a second rule just inside the first, like a bookplate's — more
     than colour, and no stripe down one side. */
  box-shadow:
    inset 0 0 0 2px var(--bg-panel),
    inset 0 0 0 3px var(--gold-deep);
}
.chip.wide {
  display: flex;
  justify-content: flex-start;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.15rem 0.55rem;
  text-align: start;
  min-width: 0;
}
.chip-hint {
  font-family: var(--font-body, 'EB Garamond', Georgia, serif);
  font-size: 0.8rem;
  text-transform: none;
  letter-spacing: normal;
  color: var(--text-faint);
}
.count-other input {
  width: 3.4rem;
  padding: 0.3em 0.4em;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  text-align: center;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.switch {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  margin-bottom: 0.45rem;
  cursor: pointer;
  max-width: 22rem;
}
.switch input {
  margin-top: 0.25rem;
  accent-color: var(--gold);
}
.switch-label,
.switch-hint {
  display: block;
}
.switch-label {
  font-size: 0.88rem;
  color: var(--text);
}
.switch-hint {
  font-size: 0.78rem;
  color: var(--text-faint);
}

.hint {
  margin: 0.3rem 0 0;
  color: var(--text-faint);
  font-size: 0.76rem;
}
.linky {
  border: none;
  padding: 0;
  background: none;
  color: var(--gold);
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.16em;
}
.linky:hover {
  border: none;
  text-decoration: underline;
}
.warn {
  margin: 0.4rem 0 0;
  color: var(--gold-mid);
  font-size: 0.8rem;
  max-width: 22rem;
}

.quiz-foot {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--hair-soft);
}
.estimate {
  flex: 0 1 auto;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  color: var(--text-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.estimate.over {
  color: var(--danger);
}
.ghost {
  border-color: transparent;
  color: var(--text-faint);
}
.ghost:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
/* The one thing to do at the foot of the sheet: filled, like every other
   "go" in the app. */
.start {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}
.start:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
}
.start.calling {
  animation: start-call 0.9s ease-out 2;
}
@keyframes start-call {
  from {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--gold) 60%, transparent);
  }
  to {
    box-shadow: 0 0 0 11px color-mix(in srgb, var(--gold) 0%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .start.calling {
    animation: none;
  }
}

/* Detached to the side, or on a phone, there is only ever one column. */
@container (max-width: 52rem) {
  .quiz-body {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.9rem;
  }
}

.note-field {
  grid-column: 1 / -1;
}
.note-row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.note-label {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.note-row input {
  flex: 1;
  min-width: 0;
}
.request {
  margin-top: 0.4rem;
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
.summary {
  margin-right: auto;
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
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
.quiz-foot {
  flex-wrap: wrap;
}
</style>
