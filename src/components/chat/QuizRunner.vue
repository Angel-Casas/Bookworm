<script setup lang="ts">
/**
 * A quiz, being played (stores/quiz).
 *
 * One question at a time, in the panel where the conversation was: tap an
 * option, say true or false, type the missing word or an answer of your own.
 * Each answer is marked at once — on the device for everything but an open
 * answer — with why, and, when the quiz was set up to, the line it rests on and
 * a way to turn to it. At the end: the score, the ones worth another look, and
 * the choice to try those again (no new request), keep the quiz with the
 * book's notes (where it can be played again), or set up another.
 *
 * Timed, each question has its seconds: a bar runs down above it, warming as
 * it goes, and pauses while the page is hidden. When it runs out, whatever has
 * been typed is answered; with nothing typed, the question counts as missed.
 *
 * Motion is part of the marking, not decoration: the question slides in, the
 * options arrive one after another, the right answer settles and a wrong pick
 * shakes, the explanation rises in under it, and the score counts up. All of
 * it stands still for a reader who has asked their system for less motion.
 */
import { useQuizNote } from '@/composables/useQuizNote'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuizStore } from '@/stores/quiz'
import { useI18n } from '@/i18n'
import { formatCount } from '@/lib/format'
import { useLanguageStore } from '@/stores/language'
import type { KeptQuiz, Verdict } from '@/lib/quizPlay'
import AssistantTrouble from '@/components/chat/AssistantTrouble.vue'
import WaitLine from '@/components/ui/WaitLine.vue'
import ModelRetry from '@/components/chat/ModelRetry.vue'

const emit = defineEmits<{
  jump: [position: string, quote?: string | null]
  keep: [text: string, quiz: KeptQuiz | null]
  again: []
  inChat: []
  retryWriting: [model?: string]
}>()

const quiz = useQuizStore()
const language = useLanguageStore()
const { t } = useI18n()

const typed = ref('')
const kept = ref(false)
const inputRef = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)
const nextRef = ref<HTMLButtonElement | null>(null)

const question = computed(() => quiz.current)
const answered = computed(() => quiz.currentAnswer)
const showHint = computed(() => quiz.hinted.includes(quiz.index))
const last = computed(() => quiz.index + 1 >= quiz.questions.length)
const number = (value: number) => formatCount(value, language.code)
/** Keys the question's transition: a new question, or a new round of them. */
const questionKey = computed(() => `${quiz.index}:${question.value?.question ?? ''}`)

/** How far through: questions answered, as a share of the quiz. */
const progress = computed(() => {
  const total = quiz.questions.length
  if (total === 0) return 0
  return (quiz.index + (answered.value ? 1 : 0)) / total
})

/** Where the current question's passage is in the book, if it can be turned to. */
const passage = computed(() => {
  const source = question.value?.source
  return source ? (quiz.sources[source] ?? null) : null
})

/* ————————————————————————— the timer ————————————————————————— */

const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const totalMs = computed(() => (quiz.setup?.timer ?? 0) * 1000)
const remaining = ref(0)
const timed = computed(() => totalMs.value > 0)
const timeLeft = computed(() => (totalMs.value > 0 ? remaining.value / totalMs.value : 1))
const urgent = computed(() => timed.value && remaining.value <= 5000)
const secondsLeft = computed(() => Math.ceil(remaining.value / 1000))
let frame = 0
let lastTick = 0

function tick(now: number): void {
  remaining.value = Math.max(0, remaining.value - (now - lastTick))
  lastTick = now
  if (remaining.value <= 0) {
    stopTimer()
    void quiz.timeout(typed.value)
    return
  }
  frame = requestAnimationFrame(tick)
}
function stopTimer(): void {
  if (frame) cancelAnimationFrame(frame)
  frame = 0
}
function startTimer(): void {
  stopTimer()
  if (!timed.value || quiz.phase !== 'playing' || answered.value) return
  remaining.value = totalMs.value
  lastTick = performance.now()
  frame = requestAnimationFrame(tick)
}
/** A hidden page does not run the clock: the time away is not counted. */
function onVisibility(): void {
  if (document.hidden) stopTimer()
  else if (timed.value && quiz.phase === 'playing' && !answered.value && remaining.value > 0) {
    lastTick = performance.now()
    frame = requestAnimationFrame(tick)
  }
}

watch(
  () => [questionKey.value, quiz.phase] as const,
  () => {
    typed.value = ''
    startTimer()
    void nextTick(() => inputRef.value?.focus())
  },
  { immediate: true },
)
// An answer stops the clock and hands the keyboard to "Next".
watch(
  () => answered.value?.verdict ?? answered.value?.selfMark ?? null,
  (done) => {
    if (answered.value) stopTimer()
    if (done) void nextTick(() => nextRef.value?.focus())
  },
)

/* ————————————————————————— the score ————————————————————————— */

/** The final score, counted up rather than printed. */
const shownPoints = ref(0)
let countFrame = 0
watch(
  () => quiz.phase,
  (phase) => {
    kept.value = false
    if (phase !== 'done') return
    const target = quiz.result.points
    if (reduceMotion) {
      shownPoints.value = target
      return
    }
    const start = performance.now()
    const duration = 700
    const step = (now: number) => {
      const t01 = Math.min(1, (now - start) / duration)
      // Ease out: quick at first, settling on the number.
      const eased = 1 - Math.pow(1 - t01, 3)
      shownPoints.value = Math.round(target * eased * 2) / 2
      if (t01 < 1) countFrame = requestAnimationFrame(step)
    }
    shownPoints.value = 0
    countFrame = requestAnimationFrame(step)
  },
)

onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onBeforeUnmount(() => {
  stopTimer()
  cancelAnimationFrame(countFrame)
  document.removeEventListener('visibilitychange', onVisibility)
})

/* ————————————————————————— answering ————————————————————————— */

function submitTyped(): void {
  const text = typed.value.trim()
  if (text.length > 0) void quiz.answer(text)
}

function verdictWord(): string {
  if (answered.value?.timedOut) return t('quiz.timeUp')
  const verdict: Verdict | null = answered.value?.verdict ?? null
  if (verdict === 'right') return t('quiz.right')
  if (verdict === 'partly') return t('quiz.partly')
  return t('quiz.wrong')
}

/** "True"/"False" for the reader, "true"/"false" for marking. */
function truthLabel(value: string): string {
  return value === 'true' ? t('quiz.true') : t('quiz.false')
}

function shownAnswer(): string {
  const q = question.value
  if (!q) return ''
  return q.type === 'truefalse' ? truthLabel(q.answer) : q.answer
}

/** The result as a note: the score, then each question with its answer. */
const { noteText } = useQuizNote()
function resultText(): string {
  return noteText(
    quiz.questions,
    quiz.answers.map((answer) => answer?.verdict ?? null),
    quiz.result.points,
    quiz.result.out,
  )
}

function keep(): void {
  if (kept.value) return
  kept.value = true
  emit('keep', resultText(), quiz.keepable())
}
</script>

<template>
  <section class="quiz-run" data-testid="quiz-run" :aria-label="t('quiz.title')">
    <Transition name="phase" mode="out-in">
      <!-- Writing: the one request that carries the book. -->
      <div
        v-if="quiz.phase === 'writing'"
        key="writing"
        class="state writing"
        data-testid="quiz-writing"
      >
        <WaitLine
          :label="t('quiz.writing')"
          stoppable
          stop-testid="quiz-stop"
          @stop="quiz.stop()"
        />
      </div>

      <AssistantTrouble
        v-else-if="quiz.failure"
        key="failure"
        :failure="quiz.failure"
        class="trouble"
        :secondary="t('quiz.closeQuiz')"
        @retry="emit('retryWriting')"
        @secondary="quiz.close()"
      />

      <!-- A model that answered in prose: offer the chat quiz instead. -->
      <div
        v-else-if="quiz.phase === 'unwritten'"
        key="unwritten"
        class="state"
        data-testid="quiz-unwritten"
      >
        <p class="state-line" :data-reason="quiz.unwritten">
          {{
            quiz.unwritten === 'cut'
              ? t('quiz.unwrittenCut')
              : quiz.unwritten === 'empty'
                ? t('quiz.unwrittenEmpty')
                : t('quiz.unwritten')
          }}
        </p>
        <!-- In the wrong form: the same model would most likely answer the
             same way, so another is offered first (ModelRetry). Cut off or
             empty: the same model again, with room, is the right retry. -->
        <ModelRetry
          v-if="quiz.unwritten === 'format' && quiz.writtenWith"
          :failed="quiz.writtenWith"
          testid="quiz-try-again"
          @retry="(model) => emit('retryWriting', model)"
        />
        <div class="row">
          <button
            v-if="quiz.unwritten !== 'format' || !quiz.writtenWith"
            type="button"
            class="start"
            data-testid="quiz-try-again"
            @click="emit('retryWriting')"
          >
            {{ t('quiz.tryAgain') }}
          </button>
          <button type="button" class="ghost" data-testid="quiz-in-chat" @click="emit('inChat')">
            {{ t('quiz.askInChat') }}
          </button>
          <button type="button" class="ghost" @click="quiz.close()">
            {{ t('quiz.closeQuiz') }}
          </button>
        </div>
        <details v-if="quiz.unwrittenReply.trim()" class="sent" data-testid="quiz-sent">
          <summary>{{ t('quiz.whatWasSent') }}</summary>
          <pre>{{ quiz.unwrittenReply }}</pre>
        </details>
      </div>

      <div v-else-if="quiz.phase === 'playing' && question" key="playing" class="play">
        <header class="run-head">
          <span class="progress" data-testid="quiz-progress">{{
            t('quiz.progress', { n: number(quiz.index + 1), total: number(quiz.questions.length) })
          }}</span>
          <span class="score" data-testid="quiz-score">{{
            t('quiz.scoreSoFar', { points: number(quiz.result.points) })
          }}</span>
          <span
            v-if="timed && !answered"
            class="clock"
            :class="{ urgent }"
            data-testid="quiz-clock"
            aria-hidden="true"
            >{{ t('quiz.timerSeconds', { n: secondsLeft }) }}</span
          >
          <button type="button" class="linky" data-testid="quiz-quit" @click="quiz.close()">
            {{ t('quiz.closeQuiz') }}
          </button>
        </header>
        <!-- How far through, drawn; and under it, when timed, the time left. -->
        <div class="track" aria-hidden="true">
          <span class="fill" :style="{ transform: `scaleX(${progress})` }"></span>
        </div>
        <div
          v-if="timed"
          class="timer"
          :class="{ urgent, spent: !!answered }"
          role="timer"
          :aria-label="t('quiz.timerTitle')"
          data-testid="quiz-timer"
        >
          <span
            class="timer-fill"
            :style="{ transform: `scaleX(${answered ? 0 : timeLeft})` }"
          ></span>
        </div>

        <Transition name="q-swap" mode="out-in">
          <div :key="questionKey" class="q-block">
            <p class="question" data-testid="quiz-question" :data-type="question.type">
              {{ question.question }}
            </p>

            <!-- Choice and true-or-false: a tap. -->
            <div v-if="question.type === 'choice' || question.type === 'truefalse'" class="options">
              <button
                v-for="(option, i) in question.type === 'choice'
                  ? question.options
                  : ['true', 'false']"
                :key="option"
                type="button"
                class="option"
                :style="{ '--i': i }"
                :class="{
                  picked: answered?.given === option,
                  correct: answered && option === question.answer,
                  missed: answered?.given === option && answered.verdict === 'wrong',
                }"
                :disabled="answered !== null"
                :data-testid="`quiz-option-${i}`"
                @click="quiz.answer(option)"
              >
                {{ question.type === 'truefalse' ? truthLabel(option) : option }}
              </button>
            </div>

            <!-- Gap and open: typed. -->
            <form v-else class="typed" @submit.prevent="submitTyped">
              <input
                v-if="question.type === 'gap'"
                ref="inputRef"
                v-model="typed"
                type="text"
                :placeholder="t('quiz.gapPlaceholder')"
                :disabled="answered !== null"
                data-testid="quiz-typed"
                autocomplete="off"
              />
              <textarea
                v-else
                ref="inputRef"
                v-model="typed"
                rows="3"
                :placeholder="t('quiz.openPlaceholder')"
                :disabled="answered !== null"
                data-testid="quiz-typed"
                @keydown.enter.exact.prevent="submitTyped"
              ></textarea>
              <button
                v-if="answered === null"
                type="submit"
                class="start"
                :disabled="typed.trim().length === 0"
                data-testid="quiz-answer"
              >
                {{ t('quiz.answer') }}
              </button>
            </form>

            <Transition name="reveal">
              <p v-if="!answered && quiz.setup?.hints && question.hint" class="hint-row">
                <button
                  v-if="!showHint"
                  type="button"
                  class="linky"
                  data-testid="quiz-hint"
                  @click="quiz.showHint()"
                >
                  {{ t('quiz.hint') }}
                </button>
                <span v-else class="hint-text" data-testid="quiz-hint-text">{{
                  question.hint
                }}</span>
              </p>
            </Transition>

            <!-- The mark, why, and where it comes from. -->
            <Transition name="reveal">
              <div v-if="answered" class="feedback" aria-live="polite">
                <WaitLine
                  v-if="quiz.marking"
                  data-testid="quiz-marking"
                  :label="t('quiz.marking')"
                />
                <template v-else-if="answered.selfMark">
                  <p class="state-line">{{ t('quiz.selfMarkLead') }}</p>
                  <p class="expected">{{ t('quiz.answerWas', { answer: shownAnswer() }) }}</p>
                  <div class="row">
                    <button
                      type="button"
                      class="ghost"
                      data-testid="quiz-self-right"
                      @click="quiz.selfMark('right')"
                    >
                      {{ t('quiz.selfRight') }}
                    </button>
                    <button
                      type="button"
                      class="ghost"
                      data-testid="quiz-self-wrong"
                      @click="quiz.selfMark('wrong')"
                    >
                      {{ t('quiz.selfWrong') }}
                    </button>
                  </div>
                </template>
                <template v-else>
                  <p
                    class="verdict"
                    :class="answered.verdict ?? 'wrong'"
                    data-testid="quiz-verdict"
                    :data-verdict="answered.verdict"
                    :data-timed-out="answered.timedOut ? 'true' : undefined"
                  >
                    {{ verdictWord() }}
                  </p>
                  <p
                    v-if="answered.verdict !== 'right'"
                    class="expected"
                    data-testid="quiz-expected"
                  >
                    {{ t('quiz.answerWas', { answer: shownAnswer() }) }}
                  </p>
                  <p v-if="answered.feedback" class="why">{{ answered.feedback }}</p>
                  <p v-if="question.explanation" class="why">{{ question.explanation }}</p>
                  <blockquote
                    v-if="quiz.setup?.cite && question.quote"
                    class="quote"
                    data-testid="quiz-quote"
                  >
                    {{ question.quote }}
                  </blockquote>
                </template>
                <div class="feedback-foot">
                  <button
                    v-if="answered.verdict !== null && quiz.setup?.cite && passage"
                    type="button"
                    class="linky"
                    data-testid="quiz-passage"
                    @click="emit('jump', passage, question?.quote)"
                  >
                    {{ t('quiz.passage') }}
                  </button>
                  <button
                    v-if="answered.verdict !== null"
                    ref="nextRef"
                    type="button"
                    class="start next"
                    data-testid="quiz-next"
                    @click="quiz.next()"
                  >
                    {{ last ? t('quiz.finish') : t('quiz.next') }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </div>

      <!-- The end. -->
      <div v-else-if="quiz.phase === 'done'" key="done" class="done" data-testid="quiz-done">
        <p
          class="final"
          data-testid="quiz-final"
          :aria-label="
            t('quiz.doneTitle', {
              points: number(quiz.result.points),
              out: number(quiz.result.out),
            })
          "
        >
          {{ t('quiz.doneTitle', { points: number(shownPoints), out: number(quiz.result.out) }) }}
        </p>
        <p v-if="quiz.missed.length === 0" class="state-line">{{ t('quiz.doneAll') }}</p>
        <template v-else>
          <p class="missed-title">{{ t('quiz.missedTitle') }}</p>
          <ol class="missed" data-testid="quiz-missed">
            <li v-for="(q, i) in quiz.missed" :key="i" :style="{ '--i': i }">
              <span class="missed-q">{{ q.question }}</span>
              <span class="missed-a">{{
                t('quiz.answerWas', {
                  answer: q.type === 'truefalse' ? truthLabel(q.answer) : q.answer,
                })
              }}</span>
              <button
                v-if="q.source && quiz.sources[q.source]"
                type="button"
                class="linky"
                @click="emit('jump', quiz.sources[q.source]!, q.quote)"
              >
                {{ t('quiz.passage') }}
              </button>
            </li>
          </ol>
        </template>
        <div class="row wrap">
          <button
            v-if="quiz.missed.length > 0"
            type="button"
            class="start"
            data-testid="quiz-retry-missed"
            @click="quiz.retryMissed()"
          >
            {{ t('quiz.retryMissed') }}
          </button>
          <button
            type="button"
            class="ghost"
            :disabled="kept"
            data-testid="quiz-keep"
            @click="keep"
          >
            {{ kept ? t('quiz.kept') : t('quiz.keep') }}
          </button>
          <button type="button" class="ghost" data-testid="quiz-again" @click="emit('again')">
            {{ t('quiz.newQuiz') }}
          </button>
          <button type="button" class="ghost" data-testid="quiz-done-close" @click="quiz.close()">
            {{ t('quiz.closeQuiz') }}
          </button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.quiz-run {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 0.6rem 0.2rem 0.4rem;
}
.state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
}
.state-line {
  margin: 0;
  font-style: italic;
  color: var(--text-dim);
}
.run-head {
  display: flex;
  align-items: baseline;
  gap: 0.8rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}
.run-head .linky {
  margin-left: auto;
}
.score {
  color: var(--gold);
}
.question {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.2rem;
  line-height: 1.4;
  color: var(--text);
}
.options {
  display: grid;
  gap: 0.35rem;
}
.option {
  text-align: start;
  text-transform: none;
  letter-spacing: normal;
  font-family: var(--font-serif);
  font-size: 1.02rem;
  padding: 0.42rem 0.8rem;
  background: var(--bg-raise);
  border: 1px solid var(--hair);
  border-radius: 3px;
  color: var(--text);
  cursor: pointer;
}
.option:hover:not(:disabled),
.option:focus-visible {
  border-color: var(--gold);
}
.option:disabled {
  cursor: default;
  opacity: 1;
  color: var(--text-faint);
}
.option.correct,
.option.missed {
  color: var(--text);
}
.option.correct {
  border-color: #6fae6b;
  background: rgba(111, 174, 107, 0.12);
}
.option.missed {
  border-color: #e08a7a;
  background: rgba(224, 138, 122, 0.1);
}
.typed {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
}
.typed input,
.typed textarea {
  flex: 1;
  min-width: 0;
  font-family: var(--font-serif);
  font-size: 1.02rem;
  text-transform: none;
}
.hint-row {
  margin: 0;
}
.hint-text {
  font-style: italic;
  color: var(--text-dim);
}
.feedback {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.45rem;
  padding-top: 0.4rem;
  border-top: 1px solid var(--hair-soft);
}
.verdict {
  margin: 0;
  font-family: var(--font-display);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 0.85rem;
}
.verdict.right {
  color: #8cc788;
}
.verdict.partly {
  color: var(--gold);
}
.verdict.wrong {
  color: #e08a7a;
}
.expected,
.why {
  margin: 0;
  color: var(--text-dim);
}
.expected {
  color: var(--text);
}
/* The line from the book, set as an extract: the book's own words in italic,
   set in a little, inside quotation marks in gold that hang into that
   indent so the words themselves stay in line. No rule, no box — type alone
   marks it as quoted, the way a printed page would. */
.quote {
  position: relative;
  margin: 0.15rem 0 0;
  margin-inline-start: 0.75em;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 1.06em;
  line-height: 1.5;
  color: var(--text);
  text-wrap: pretty;
  quotes: '“' '”' '‘' '’';
}
.quote:lang(fr) {
  quotes: '« ' ' »';
}
.quote:lang(de) {
  quotes: '„' '“';
}
.quote::before,
.quote::after {
  font-style: normal;
  color: var(--gold);
}
.quote::before {
  content: open-quote;
  position: absolute;
  inset-inline-end: 100%;
  padding-inline-end: 0.06em;
}
.quote::after {
  content: close-quote;
}
.feedback-foot {
  align-self: stretch;
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.next {
  margin-inline-start: auto;
}
.done {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.final {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.6rem;
  color: var(--gold);
}
.missed-title {
  margin: 0.4rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.missed {
  margin: 0;
  padding-left: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.missed li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
}
.missed-a {
  color: var(--text-dim);
  font-size: 0.9rem;
}
.row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.row.wrap {
  flex-wrap: wrap;
}
.linky {
  align-self: flex-start;
  text-transform: none;
  letter-spacing: normal;
  font-family: var(--font-serif);
  background: none;
  border: 0;
  padding: 0;
  font-size: 0.85rem;
  color: var(--gold);
  text-decoration: underline;
  text-decoration-color: var(--gold-deep);
  text-underline-offset: 0.2em;
  cursor: pointer;
}
.ghost {
  background: none;
  border: 1px solid var(--hair);
  border-radius: 2px;
  padding: 0.45rem 0.8rem;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
}
.ghost:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--gold-deep);
}
.start {
  background: var(--gold);
  color: var(--gold-ink);
  border: 1px solid var(--gold);
  border-radius: 2px;
  padding: 0.45rem 0.9rem;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;
}
.start:disabled {
  opacity: 0.5;
  cursor: default;
}

/* ———————————————————————— the play area ———————————————————————— */
.play,
.q-block {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
.play {
  gap: 0.6rem;
}
.clock {
  font-variant-numeric: tabular-nums;
  color: var(--text-faint);
  transition: color 0.3s ease;
}
.clock.urgent {
  color: #e08a7a;
}
/* How far through: a gold line that fills as questions are answered. */
.track {
  height: 2px;
  border-radius: 1px;
  background: var(--hair-soft);
  overflow: hidden;
}
.track .fill {
  display: block;
  height: 100%;
  background: var(--gold);
  transform-origin: left center;
  transition: transform 0.5s var(--ease-wipe);
}
/* Time left: runs down every frame, warms as it goes, pulses at the end. */
.timer {
  height: 3px;
  border-radius: 2px;
  background: var(--hair-soft);
  overflow: hidden;
  transition: opacity 0.3s ease;
}
.timer-fill {
  display: block;
  height: 100%;
  background: var(--gold-mid);
  transform-origin: left center;
  transition: background-color 0.4s ease;
}
.timer.urgent .timer-fill {
  background: #e08a7a;
  animation: urgent-pulse 0.8s ease-in-out infinite;
}
.timer.spent {
  opacity: 0.35;
}
[dir='rtl'] .track .fill,
[dir='rtl'] .timer-fill {
  transform-origin: right center;
}

/* ———————————————————————— motion ———————————————————————— */
/* Between phases: writing → playing → the score. */
.phase-enter-active,
.phase-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.28s var(--ease-wipe);
}
.phase-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.phase-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
/* The next question slides in from the reading direction. */
.q-swap-enter-active {
  transition:
    opacity 0.26s ease,
    transform 0.32s var(--ease-wipe);
}
.q-swap-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.18s ease-in;
}
.q-swap-enter-from {
  opacity: 0;
  transform: translateX(18px);
}
.q-swap-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}
[dir='rtl'] .q-swap-enter-from {
  transform: translateX(-18px);
}
[dir='rtl'] .q-swap-leave-to {
  transform: translateX(12px);
}
/* Options arrive one after another. */
.option {
  animation: option-in 0.34s var(--ease-wipe) both;
  animation-delay: calc(var(--i, 0) * 45ms + 60ms);
  transition:
    border-color 0.25s ease,
    background-color 0.25s ease,
    color 0.25s ease,
    box-shadow 0.35s ease;
}
/* The right answer settles into place; a wrong pick shakes its head. */
.option.correct {
  animation: settle 0.5s var(--ease-wipe) both;
  box-shadow:
    0 0 0 1px rgba(111, 174, 107, 0.25),
    0 0 18px rgba(111, 174, 107, 0.12);
}
.option.missed {
  animation: shake 0.34s ease both;
}
/* The mark and the why rise in under the question. */
.reveal-enter-active {
  transition:
    opacity 0.28s ease,
    transform 0.32s var(--ease-wipe);
}
.reveal-leave-active {
  transition: opacity 0.15s ease;
}
.reveal-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.reveal-leave-to {
  opacity: 0;
}
.verdict {
  animation: verdict-in 0.45s var(--ease-wipe) both;
}
.final {
  font-variant-numeric: tabular-nums;
  animation: final-in 0.5s var(--ease-wipe) both;
}
.missed li {
  animation: option-in 0.34s var(--ease-wipe) both;
  animation-delay: calc(var(--i, 0) * 60ms + 300ms);
}
@keyframes option-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}
@keyframes settle {
  40% {
    transform: scale(1.015);
  }
}
@keyframes shake {
  20% {
    transform: translateX(-4px);
  }
  40% {
    transform: translateX(4px);
  }
  60% {
    transform: translateX(-2px);
  }
  80% {
    transform: translateX(2px);
  }
}
@keyframes verdict-in {
  from {
    opacity: 0;
    letter-spacing: 0.3em;
  }
}
@keyframes final-in {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
}
@keyframes urgent-pulse {
  50% {
    opacity: 0.55;
  }
}
/* Less motion, asked for: everything still arrives, nothing moves to get there. */
@media (prefers-reduced-motion: reduce) {
  .option,
  .option.correct,
  .option.missed,
  .verdict,
  .final,
  .missed li,
  .timer.urgent .timer-fill {
    animation: none;
  }
  .q-swap-enter-active,
  .q-swap-leave-active,
  .phase-enter-active,
  .phase-leave-active,
  .reveal-enter-active {
    transition: opacity 0.12s linear;
  }
  .q-swap-enter-from,
  .q-swap-leave-to,
  .phase-enter-from,
  .phase-leave-to,
  .reveal-enter-from {
    transform: none;
  }
  .track .fill {
    transition: none;
  }
}
.sent {
  margin-block-start: 1rem;
  font-size: 0.85rem;
}
.sent summary {
  cursor: pointer;
}
.sent pre {
  max-block-size: 18rem;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  padding: 0.6rem;
  border: 1px solid var(--line, currentColor);
}
</style>
