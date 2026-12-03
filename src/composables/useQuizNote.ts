/**
 * The words a kept quiz's note is written in (lib/quizHistory.quizNoteText),
 * in the reader's language — shared by the end of a quiz and the history.
 */
import { formatCount } from '@/lib/format'
import { quizNoteText, type NoteWords } from '@/lib/quizHistory'
import type { KeptQuiz, Verdict } from '@/lib/quizPlay'
import { useI18n } from '@/i18n'
import { useLanguageStore } from '@/stores/language'

export function useQuizNote(): {
  noteText: (
    questions: KeptQuiz['questions'],
    marks: readonly (Verdict | null)[],
    points: number,
    out: number,
  ) => string
} {
  const { t } = useI18n()
  const language = useLanguageStore()
  const words: NoteWords = {
    head: (points, out) => t('quiz.noteHead', { points, out }),
    answerWas: (answer) => t('quiz.answerWas', { answer }),
    truth: (value) => (value === 'true' ? t('quiz.true') : t('quiz.false')),
    number: (value) => formatCount(value, language.code),
  }
  return {
    noteText: (questions, marks, points, out) => quizNoteText(questions, marks, points, out, words),
  }
}
