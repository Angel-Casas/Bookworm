/**
 * Every quiz a reader finishes, kept with the book (Angel, 2026-12-02: "are
 * they lost once it's done?"). Pure.
 *
 * A finished quiz is recorded whole — its questions, where each one's passage
 * is, how it was set up — with the score and how each question went, so it
 * can be looked back on and played again without asking the model for
 * anything. Keeping one in the notes (for the bookmarks and notes menu) is a
 * separate choice, and the record remembers which note holds it.
 *
 * A round is recorded from its first question and kept up to date answer by
 * answer, so a quiz left half-way is there too — and can be carried on from
 * where it stopped (Angel, 2026-12-03). "Try the ones I missed" is the same
 * quiz again, not a new one, and is not recorded.
 */
import { readKeptQuiz, type KeptQuiz, type Verdict } from './quizPlay'

export interface QuizRecord {
  id: string
  bookId: string
  /** When it was finished. */
  playedAt: number
  quiz: KeptQuiz
  points: number
  out: number
  /** How each question went, in the quiz's order; null for one left unmarked. */
  marks: (Verdict | null)[]
  modelId: string
  /** What was answered, in the quiz's order — enough to carry on from. */
  answers: (StoredAnswer | null)[]
  /** Played to the end. A record left half-way can be carried on. */
  finished: boolean
  /** Where the reader was when it was set ("Chapter I"), if known. */
  place: string | null
  /** The note it was kept in, when the reader kept it. */
  keptNoteId: string | null
}

export interface StoredAnswer {
  given: string
  verdict: Verdict | null
  feedback: string | null
}

/** A book's history stops growing here; the oldest unkept go first. */
export const HISTORY_MAX = 60

const VERDICTS: readonly Verdict[] = ['right', 'partly', 'wrong']

/** Read a record back from storage or a backup, trusting nothing in it. */
export function readQuizRecord(value: unknown): QuizRecord | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.bookId !== 'string') return null
  const quiz = readKeptQuiz(raw.quiz)
  if (!quiz) return null
  const out =
    typeof raw.out === 'number' && raw.out > 0 ? Math.round(raw.out) : quiz.questions.length
  const points = typeof raw.points === 'number' ? Math.min(out, Math.max(0, raw.points)) : 0
  const marks = Array.isArray(raw.marks)
    ? raw.marks.map((mark) => (VERDICTS.includes(mark as Verdict) ? (mark as Verdict) : null))
    : []
  const given = Array.isArray(raw.answers) ? raw.answers : []
  const answers = quiz.questions.map((_, i): StoredAnswer | null => {
    const entry = given[i] as Record<string, unknown> | null | undefined
    if (!entry || typeof entry !== 'object') {
      // A record from before answers were kept: its marks are all there is.
      return marks[i] ? { given: '', verdict: marks[i]!, feedback: null } : null
    }
    return {
      given: typeof entry.given === 'string' ? entry.given.slice(0, 2000) : '',
      verdict: VERDICTS.includes(entry.verdict as Verdict) ? (entry.verdict as Verdict) : null,
      feedback: typeof entry.feedback === 'string' ? entry.feedback.slice(0, 2000) : null,
    }
  })
  return {
    id: raw.id,
    bookId: raw.bookId,
    playedAt: typeof raw.playedAt === 'number' ? raw.playedAt : 0,
    quiz,
    points,
    out,
    marks: quiz.questions.map((_, i) => marks[i] ?? null),
    modelId: typeof raw.modelId === 'string' ? raw.modelId : '',
    answers,
    // Records from before unfinished ones were kept were all finished.
    finished: raw.finished !== false,
    place: typeof raw.place === 'string' && raw.place.length > 0 ? raw.place.slice(0, 200) : null,
    keptNoteId: typeof raw.keptNoteId === 'string' ? raw.keptNoteId : null,
  }
}

/** How many questions were answered, and where to carry on from. */
export function progressOf(record: QuizRecord): { answered: number; next: number } {
  const answered = record.answers.filter((answer) => answer !== null).length
  const next = record.answers.findIndex((answer) => answer === null)
  return { answered, next: next === -1 ? record.answers.length : next }
}

export function newestFirst(records: readonly QuizRecord[]): QuizRecord[] {
  return [...records].sort((a, b) => b.playedAt - a.playedAt)
}

/**
 * The records to let go of so a book keeps at most `max`: the oldest first,
 * never one the reader kept in the notes.
 */
export function overflow(records: readonly QuizRecord[], max = HISTORY_MAX): string[] {
  const unkept = newestFirst(records).filter((record) => record.keptNoteId === null)
  const room = Math.max(0, max - (records.length - unkept.length))
  return unkept.slice(room).map((record) => record.id)
}

/** From a backup, the records this device does not have yet. */
export function recordsToRestore(
  backup: readonly QuizRecord[],
  here: readonly QuizRecord[],
): QuizRecord[] {
  const known = new Set(here.map((record) => record.id))
  return backup.filter((record) => !known.has(record.id))
}

export interface NoteWords {
  head: (points: string, out: string) => string
  answerWas: (answer: string) => string
  truth: (value: string) => string
  number: (value: number) => string
}

/** The note a kept quiz is written into: the score, then each question. */
export function quizNoteText(
  questions: KeptQuiz['questions'],
  marks: readonly (Verdict | null)[],
  points: number,
  out: number,
  words: NoteWords,
): string {
  const lines = [words.head(words.number(points), words.number(out)), '']
  questions.forEach((question, i) => {
    const mark = marks[i] === 'right' ? '✓' : marks[i] === 'partly' ? '½' : '✗'
    const answer = question.type === 'truefalse' ? words.truth(question.answer) : question.answer
    lines.push(`${mark} ${question.question}`, `   ${words.answerWas(answer)}`)
  })
  return lines.join('\n')
}
