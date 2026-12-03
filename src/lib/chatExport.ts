/**
 * A conversation about a book, as a markdown file (FEAT-03).
 *
 * The assistant's answers are already markdown; the reader's questions are
 * quoted, so a question with a "#" in it stays a question. Each answer keeps
 * the citations it gave ("[Chapter 4]") and, when known, what it cost and
 * which model gave it — the same line its turn head shows.
 *
 * Pure. The component prepares each turn's visible text (an opening shows its
 * button's words, not the instruction the model got) and hands it in.
 */
import { formatCount, plural, type Locale } from '@/lib/format'
import { blockquote } from '@/lib/marksExport'

export interface ConversationWords {
  you: string
  assistant: string
  /** e.g. { one: 'question', other: 'questions' } */
  questions: { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>
  /** "Saved from Bookworm on {date}" */
  savedOn: string
  /** "Sent with: {labels}" — the passages that went with a question. */
  sentWith: string
  /** Shown under an answer a dropped connection cut short. */
  interrupted: string
}

export const ENGLISH_CONVERSATION: ConversationWords = {
  you: 'You',
  assistant: 'Bookworm',
  questions: { one: 'question', other: 'questions' },
  savedOn: 'Saved from Bookworm on {date}',
  sentWith: 'Sent with: {labels}',
  interrupted: 'Cut off before it finished.',
}

export interface ExportTurn {
  role: 'user' | 'assistant'
  /** What the reader saw in the transcript. */
  text: string
  /** On a question: the labels of the passages sent with it. */
  references?: readonly string[]
  /** On an answer: "$0.0018 · gpt-4o-mini". */
  cost?: string
  interrupted?: boolean
}

export interface ConversationBook {
  title: string
  author: string | null
}

function dateIn(locale: Locale, at: number): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(at))
  } catch {
    return new Date(at).toISOString().slice(0, 10)
  }
}

export function buildConversationMarkdown(
  book: ConversationBook,
  turns: readonly ExportTurn[],
  exportedAt: number,
  locale: Locale = 'en',
  words: ConversationWords = ENGLISH_CONVERSATION,
): string {
  const lines: string[] = [`# ${book.title}`, '']
  if (book.author) lines.push(`*${book.author}*`, '')
  const asked = turns.filter((turn) => turn.role === 'user').length
  const count = `${formatCount(asked, locale)} ${plural(asked, locale, words.questions)}`
  lines.push(
    `${count} · ${words.savedOn.replace('{date}', dateIn(locale, exportedAt))}`,
    '',
    '---',
    '',
  )

  for (const turn of turns) {
    const text = turn.text.replace(/\r\n?/gu, '\n').trim()
    if (turn.role === 'user') {
      lines.push(`### ${words.you}`, '')
      if (text.length > 0) lines.push(blockquote(text), '')
      if (turn.references && turn.references.length > 0) {
        lines.push(`*${words.sentWith.replace('{labels}', turn.references.join(', '))}*`, '')
      }
    } else {
      lines.push(turn.cost ? `### ${words.assistant} · ${turn.cost}` : `### ${words.assistant}`, '')
      if (text.length > 0) lines.push(text, '')
      if (turn.interrupted === true) lines.push(`*${words.interrupted}*`, '')
    }
  }
  return lines.join('\n')
}
