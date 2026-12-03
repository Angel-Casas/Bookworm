<script setup lang="ts">
/**
 * The quizzes finished on this book (lib/quizHistory), newest first: when,
 * where, how it went. Each can be played again — nothing is asked of the
 * model — kept in the notes, for the bookmarks-and-notes menu, or let go.
 */
import { computed, ref } from 'vue'
import { formatCount, formatDate } from '@/lib/format'
import { progressOf, type QuizRecord } from '@/lib/quizHistory'
import { QUIZ_FORMATS } from '@/lib/quiz'
import { useI18n, type MessageKey } from '@/i18n'
import { useAnnotationsStore } from '@/stores/annotations'
import { useLanguageStore } from '@/stores/language'
import IconClose from '@/components/icons/IconClose.vue'

const props = defineProps<{
  bookId: string
  records: readonly QuizRecord[]
}>()

const emit = defineEmits<{
  replay: [record: QuizRecord]
  resume: [record: QuizRecord]
  keep: [record: QuizRecord]
  remove: [record: QuizRecord]
  clear: []
}>()

/** "Remove all", asked once more before it is done. */
const confirming = ref(false)
function clearAll(): void {
  confirming.value = false
  emit('clear')
}

const { t } = useI18n()
const language = useLanguageStore()
const annotations = useAnnotationsStore()

const number = (value: number) => formatCount(value, language.code)

/** Kept, and the note is still there: a note deleted lets it be kept again. */
const keptNotes = computed(
  () => new Set(annotations.annotationsFor(props.bookId).map((note) => note.id)),
)
const isKept = (record: QuizRecord) =>
  record.keptNoteId !== null && keptNotes.value.has(record.keptNoteId)

function kind(record: QuizRecord): string {
  const format = QUIZ_FORMATS.find((entry) => entry.id === record.quiz.setup.format)
  const what = t('quiz.historyQuestions', { count: record.quiz.questions.length })
  return format ? `${what} · ${t(format.labelKey as MessageKey).toLowerCase()}` : what
}

/** Points, with a half where a question was half right — or, for a quiz
 *  left half-way, how far it got. */
function score(record: QuizRecord): string {
  if (!record.finished) {
    const { next } = progressOf(record)
    return t('quiz.historyStopped', { at: number(next + 1), out: number(record.out) })
  }
  return t('quiz.historyScore', { points: number(record.points), out: number(record.out) })
}
</script>

<template>
  <div class="history" data-testid="quiz-history">
    <p v-if="records.length === 0" class="empty" data-testid="quiz-history-empty">
      {{ t('quiz.historyEmpty') }}
    </p>
    <div v-else class="history-head">
      <template v-if="confirming">
        <span class="confirm-words">{{
          t('quiz.historyClearConfirm', { n: number(records.length) })
        }}</span>
        <button type="button" class="act" @click="confirming = false">
          {{ t('quiz.cancel') }}
        </button>
        <button
          type="button"
          class="act danger"
          data-testid="quiz-history-clear-yes"
          @click="clearAll"
        >
          {{ t('quiz.historyClear') }}
        </button>
      </template>
      <button
        v-else
        type="button"
        class="act"
        data-testid="quiz-history-clear"
        @click="confirming = true"
      >
        {{ t('quiz.historyClear') }}
      </button>
    </div>
    <ol v-if="records.length > 0" class="rows">
      <li
        v-for="record in records"
        :key="record.id"
        class="row"
        data-testid="quiz-history-row"
        :data-id="record.id"
      >
        <span
          class="score"
          :class="{
            full: record.finished && record.points === record.out,
            stopped: !record.finished,
          }"
          >{{ score(record) }}</span
        >
        <span class="about">
          <span class="when">
            {{ formatDate(record.playedAt, language.code)
            }}{{ record.place ? ` · ${record.place}` : '' }}
          </span>
          <span class="kind">{{ kind(record) }}</span>
        </span>
        <span class="acts">
          <button
            v-if="!record.finished"
            type="button"
            class="act carry"
            data-testid="quiz-history-resume"
            @click="emit('resume', record)"
          >
            {{ t('quiz.carryOn') }}
          </button>
          <button
            type="button"
            class="act"
            data-testid="quiz-history-replay"
            @click="emit('replay', record)"
          >
            {{ t('quiz.playAgain') }}
          </button>
          <button
            type="button"
            class="act"
            data-testid="quiz-history-keep"
            :disabled="isKept(record)"
            @click="emit('keep', record)"
          >
            {{ isKept(record) ? t('quiz.keptInNotes') : t('quiz.keepInNotes') }}
          </button>
          <button
            type="button"
            class="forget"
            data-testid="quiz-history-remove"
            :aria-label="t('quiz.historyRemove')"
            :title="t('quiz.historyRemove')"
            @click="emit('remove', record)"
          >
            <IconClose aria-hidden="true" />
          </button>
        </span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.history {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.6rem 0.2rem 0.2rem;
}
.empty {
  margin: 1.2rem 0;
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
}
/* A ledger, one ruled row per quiz: the score in the margin, what it was in
   the middle, what can be done with it at the end. */
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.row {
  display: grid;
  grid-template-columns: 6.2rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.4rem 0.9rem;
  padding: 0.55rem 0;
  border-block-end: 1px solid var(--hair-soft);
}
.row:first-child {
  border-block-start: 1px solid var(--hair-soft);
}
.score {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--text-dim);
  white-space: nowrap;
}
.score.full {
  color: var(--gold);
}
.score.stopped {
  font-style: italic;
  font-family: var(--font-serif);
  font-size: 0.85rem;
}
.history-head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}
.confirm-words {
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
  font-size: 0.88rem;
}
.act.danger {
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 50%, transparent);
}
.act.carry {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}
.about {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.when {
  font-family: var(--font-serif);
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kind {
  font-size: 0.8rem;
  color: var(--text-faint);
}
.acts {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.act {
  font-size: 0.6rem;
  padding: 0.35rem 0.6rem;
}
.act:disabled {
  border-color: transparent;
  color: var(--text-faint);
  cursor: default;
}
.forget {
  display: inline-grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border-color: transparent;
  color: var(--text-faint);
}
.forget svg {
  width: 0.8rem;
  height: 0.8rem;
}
@media (max-width: 640px) {
  .row {
    grid-template-columns: 3.8rem minmax(0, 1fr);
  }
  .acts {
    grid-column: 1 / -1;
    justify-content: flex-end;
  }
}
</style>
