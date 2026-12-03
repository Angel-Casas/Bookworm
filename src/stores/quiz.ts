/**
 * A quiz being played: written once by the model, then answered and marked
 * here (lib/quiz, lib/quizPlay).
 *
 * The book text goes out with the request that writes the quiz, and never
 * again. Choice, true-or-false and gap questions are marked on the device. An
 * open answer is read by a small request carrying only the question, the
 * expected answer and the reader's; if that request fails, the reader is shown
 * the expected answer and marks themselves — a quiz should never stall on a
 * network blip.
 */
import { stripThinking, whyUnreadable, type UnreadableReason } from '@/lib/thinking'
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import {
  buildSystemPrompt,
  buildUserMessage,
  type BookInfo,
  type ChatMessage,
  type Reference,
} from '@/lib/prompt'
import { composeQuizRequest, quizReplyTokens, type QuizSetup } from '@/lib/quiz'
import {
  composeMarkingRequest,
  markAnswer,
  parseQuiz,
  parseVerdict,
  score as scoreOf,
  type KeptQuiz,
  type QuizQuestion,
  type Verdict,
} from '@/lib/quizPlay'
import { describeFailure, setupFailure, type Failure } from '@/lib/failure'
import { estimateUsage } from '@/lib/tokens'
import { DEFAULT_LANGUAGE, languageName } from '@/lib/language'
import { failureWordsIn } from '@/i18n/bundles'
import { NanoGptError, streamChat, type ChatUsage } from '@/services/nanogpt'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import type { QuizRecord } from '@/lib/quizHistory'
import { generateId } from '@/lib/id'

export type QuizPhase = 'idle' | 'writing' | 'playing' | 'done' | 'unwritten'

export interface QuizAnswer {
  given: string
  /** Null while an open answer is being read, or when it could not be. */
  verdict: Verdict | null
  feedback: string | null
  /** The open answer could not be marked: the reader marks it themselves. */
  selfMark: boolean
  /** The timer ran out before an answer was given. */
  timedOut?: boolean
}

export const useQuizStore = defineStore('quiz', () => {
  const phase = ref<QuizPhase>('idle')
  const questions = ref<QuizQuestion[]>([])
  const answers = ref<(QuizAnswer | null)[]>([])
  const index = ref(0)
  const hinted = ref<number[]>([])
  const marking = ref(false)
  const failure = ref<Failure | null>(null)
  /** Why the last quiz could not be played: it ran out of room, came back
   *  empty, or was not in a form Bookworm reads (lib/thinking). */
  const unwritten = ref<UnreadableReason>('format')
  /** What the model sent when it was not a quiz, for the reader to see why. */
  const unwrittenReply = ref('')
  const setup = ref<QuizSetup | null>(null)
  /** Where each reference label is in the book, for "show me the passage". */
  const sources = ref<Record<string, string>>({})
  let bookId = ''
  let modelId = ''
  let controller: AbortController | null = null
  let lastFinish: string | null = null
  /** The quiz as written — "try the ones I missed" plays a part of it, but
   *  what is kept is the whole. */
  let original: QuizQuestion[] = []
  /** This round plays the whole quiz (not just the ones missed): it goes in
   *  the history when it ends. */
  let wholeRound = false
  /** Where the reader was when the quiz was set, for the history. */
  let place: string | null = null
  /** The history record of this round (from its first question), for
   *  bringing it up to date and for keeping it. */
  const historyId = ref<string | null>(null)
  /** The model the last quiz was asked of — for offering a different one. */
  const writtenWith = ref('')
  let startedAt = 0

  const current = computed(() => questions.value[index.value] ?? null)
  const currentAnswer = computed(() => answers.value[index.value] ?? null)
  const result = computed(() => scoreOf(answers.value.map((answer) => answer?.verdict ?? null)))
  const missed = computed(() =>
    questions.value.filter((_, i) => answers.value[i]?.verdict !== 'right'),
  )

  function answerIn(): string | null {
    const code = useLanguageStore().code
    return code === DEFAULT_LANGUAGE ? null : languageName(code)
  }

  async function record(
    usage: ChatUsage | null,
    billedUsd: number | null,
    sent: string[],
    reply: string,
  ) {
    await useSpendStore()
      .record(bookId, modelId, usage ?? estimateUsage(sent, reply), {
        billedUsd,
        estimated: usage === null && billedUsd === null,
      })
      .catch((error: unknown) => console.warn('[bookworm] could not record a quiz cost', error))
  }

  function fail(cause: unknown): void {
    const status = cause instanceof NanoGptError ? cause.status : null
    failure.value = describeFailure(
      status,
      navigator.onLine !== false,
      failureWordsIn(useLanguageStore().code),
      cause instanceof NanoGptError ? cause.detail : null,
    )
  }

  function begin(
    list: QuizQuestion[],
    whole = true,
    carryOn: { id: string; answers: (QuizAnswer | null)[]; playedAt: number } | null = null,
  ): void {
    wholeRound = whole
    historyId.value = carryOn?.id ?? (whole ? generateId() : null)
    startedAt = carryOn?.playedAt ?? Date.now()
    questions.value = list
    answers.value = carryOn ? list.map((_, i) => carryOn.answers[i] ?? null) : list.map(() => null)
    hinted.value = []
    const open = answers.value.findIndex((answer) => answer === null)
    index.value = open === -1 ? Math.max(0, list.length - 1) : open
    phase.value = 'playing'
    if (whole) void remember()
  }

  /** Ask the model to write the quiz: the one request that carries the book. */
  async function start(
    forBook: string,
    book: BookInfo,
    chosen: QuizSetup,
    references: Reference[],
    modelOverride: string | null,
    where: string | null = null,
  ): Promise<void> {
    const settings = useSettingsStore()
    bookId = forBook
    place = where
    modelId = (modelOverride ?? settings.modelId).trim()
    setup.value = chosen
    failure.value = null
    const unset = setupFailure(
      settings.apiKey.trim().length > 0,
      modelId.length > 0,
      failureWordsIn(useLanguageStore().code),
    )
    if (unset) {
      failure.value = unset
      return
    }
    sources.value = Object.fromEntries(
      references.flatMap((reference) =>
        reference.position ? [[reference.label, reference.position]] : [],
      ),
    )
    const labels = references.map((reference) => reference.label)
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: buildSystemPrompt(
          book,
          chosen.scope === 'whole-book',
          labels,
          answerIn(),
          settings.explainStyle,
        ),
      },
      { role: 'user', content: buildUserMessage(composeQuizRequest(chosen), references) },
    ]
    phase.value = 'writing'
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
        maxTokens: quizReplyTokens(chosen.count),
      })
      // Seen thinking: next time it gets room to (a quiz that ran out of room
      // is worth trying again for exactly this reason).
      if (reasoned) settings.noteThinking(modelId)
      lastFinish = finishReason
      await record(
        usage,
        billedUsd,
        messages.map((m) => m.content),
        reply,
      )
      const list = parseQuiz(stripThinking(reply), chosen.count)
      writtenWith.value = modelId
      if (list) {
        settings.noteStructured(modelId, true)
        original = list
        begin(list)
      } else {
        unwritten.value = whyUnreadable(reply, lastFinish)
        // Only a reply in the wrong form counts against the model
        // (lib/modelRecord): cut off or empty is the request's trouble.
        if (unwritten.value === 'format') settings.noteStructured(modelId, false)
        unwrittenReply.value = reply.slice(0, 20000)
        phase.value = 'unwritten'
      }
    } catch (cause) {
      if (reply.length > 0) {
        await record(
          null,
          null,
          messages.map((m) => m.content),
          reply,
        )
      }
      if (controller?.signal.aborted) {
        phase.value = 'idle'
      } else {
        fail(cause)
        phase.value = 'idle'
      }
    } finally {
      controller = null
    }
  }

  /** Answer the current question. */
  async function answer(given: string): Promise<void> {
    const question = current.value
    if (!question || currentAnswer.value || marking.value) return
    const at = index.value
    const local = markAnswer(question, given)
    if (local !== null) {
      answers.value[at] = { given, verdict: local, feedback: null, selfMark: false }
      void remember()
      return
    }
    marking.value = true
    answers.value[at] = { given, verdict: null, feedback: null, selfMark: false }
    const settings = useSettingsStore()
    const request = composeMarkingRequest(question, given, answerIn())
    const messages: ChatMessage[] = [
      { role: 'system', content: request.system },
      { role: 'user', content: request.user },
    ]
    let reply = ''
    try {
      const { usage, billedUsd, reasoned } = await streamChat({
        apiKey: settings.apiKey,
        model: modelId,
        thinking: settings.isThinking(modelId),
        messages,
        onDelta: (text) => {
          reply += text
        },
        maxTokens: 1000,
      })
      if (reasoned) settings.noteThinking(modelId)
      await record(
        usage,
        billedUsd,
        messages.map((m) => m.content),
        reply,
      )
      const verdict = parseVerdict(stripThinking(reply))
      answers.value[at] = verdict
        ? { given, verdict: verdict.verdict, feedback: verdict.feedback || null, selfMark: false }
        : { given, verdict: null, feedback: null, selfMark: true }
    } catch {
      answers.value[at] = { given, verdict: null, feedback: null, selfMark: true }
    } finally {
      marking.value = false
      void remember()
    }
  }

  /**
   * The timer ran out. Whatever was typed is answered as it stands; with
   * nothing typed, the question counts as missed.
   */
  async function timeout(typed = ''): Promise<void> {
    if (!current.value || currentAnswer.value || marking.value) return
    if (typed.trim().length > 0) {
      await answer(typed.trim())
      return
    }
    answers.value[index.value] = {
      given: '',
      verdict: 'wrong',
      feedback: null,
      selfMark: false,
      timedOut: true,
    }
    void remember()
  }

  /** This quiz, whole, for keeping with the notes and playing again. */
  function keepable(): KeptQuiz | null {
    if (!setup.value || original.length === 0) return null
    return { setup: setup.value, questions: original, sources: sources.value }
  }

  /** Play a kept quiz again: nothing is asked of the model to set it up. */
  function replay(
    forBook: string,
    kept: KeptQuiz,
    modelOverride: string | null,
    where: string | null = null,
  ): void {
    close()
    bookId = forBook
    place = where
    modelId = (modelOverride ?? useSettingsStore().modelId).trim()
    setup.value = kept.setup
    sources.value = { ...kept.sources }
    original = [...kept.questions]
    begin([...kept.questions])
  }

  /** The reader marks an open answer the model could not. */
  function selfMark(verdict: Verdict): void {
    const at = index.value
    const given = answers.value[at]
    if (!given?.selfMark) return
    answers.value[at] = { ...given, verdict, selfMark: false }
    void remember()
  }

  function showHint(): void {
    if (!hinted.value.includes(index.value)) hinted.value = [...hinted.value, index.value]
  }

  function next(): void {
    if (index.value + 1 < questions.value.length) index.value += 1
    else {
      phase.value = 'done'
      void remember()
    }
  }

  /**
   * This round, as it stands, into the book's quiz history: from its first
   * question, and again after every answer — so a quiz left half-way (closed,
   * or the tab gone) is there to carry on.
   */
  async function remember(): Promise<void> {
    const id = historyId.value
    if (!wholeRound || !id || !setup.value || original.length === 0 || !bookId) return
    const history = useQuizHistoryStore()
    const kept = history.recordsFor(bookId).find((entry) => entry.id === id)?.keptNoteId ?? null
    const given = answers.value.map((answer) =>
      answer ? { given: answer.given, verdict: answer.verdict, feedback: answer.feedback } : null,
    )
    await history
      .save({
        id,
        bookId,
        playedAt: startedAt,
        quiz: { setup: setup.value, questions: original, sources: sources.value },
        points: result.value.points,
        out: result.value.out,
        marks: given.map((answer) => answer?.verdict ?? null),
        answers: given,
        finished: phase.value === 'done',
        modelId,
        place,
        keptNoteId: kept,
      })
      .catch((error: unknown) => console.warn('[bookworm] could not record the quiz', error))
  }

  /** Carry on a quiz left half-way, from its first unanswered question. */
  function resume(forBook: string, record: QuizRecord, modelOverride: string | null): void {
    close()
    bookId = forBook
    place = record.place
    modelId = (modelOverride ?? useSettingsStore().modelId).trim()
    setup.value = record.quiz.setup
    sources.value = { ...record.quiz.sources }
    original = [...record.quiz.questions]
    begin([...record.quiz.questions], true, {
      id: record.id,
      playedAt: record.playedAt,
      answers: record.answers.map((answer) =>
        answer ? { ...answer, selfMark: answer.verdict === null && answer.given.length > 0 } : null,
      ),
    })
  }

  /** Play again the questions not answered right — no new request. */
  function retryMissed(): void {
    if (missed.value.length > 0) begin([...missed.value], false)
  }

  function stop(): void {
    controller?.abort()
  }

  function close(): void {
    stop()
    phase.value = 'idle'
    questions.value = []
    answers.value = []
    failure.value = null
  }

  return {
    phase,
    unwritten,
    unwrittenReply,
    historyId,
    writtenWith,
    questions,
    answers,
    index,
    hinted,
    marking,
    failure,
    setup,
    sources,
    current,
    currentAnswer,
    result,
    missed,
    start,
    answer,
    selfMark,
    timeout,
    keepable,
    replay,
    resume,
    showHint,
    next,
    retryMissed,
    stop,
    close,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useQuizStore, import.meta.hot))
