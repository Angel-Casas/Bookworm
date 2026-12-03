import { describe, expect, it } from 'vitest'
import { buildConversationMarkdown, type ExportTurn } from '../chatExport'

const book = { title: 'Middlemarch', author: 'George Eliot' }
const at = Date.UTC(2026, 10, 23, 12)

describe('buildConversationMarkdown', () => {
  const turns: ExportTurn[] = [
    { role: 'user', text: 'Who is Dorothea?', references: ['Chapter 1', 'Chapter 2'] },
    {
      role: 'assistant',
      text: 'A young idealist [Chapter 1].\n\n- earnest\n- devout',
      cost: '$0.0018 · gpt-4o-mini',
    },
    { role: 'user', text: '# not a heading' },
    { role: 'assistant', text: 'Half an answer', interrupted: true },
  ]
  const file = buildConversationMarkdown(book, turns, at)

  it('heads the file with the book, the count and the day', () => {
    expect(
      file.startsWith(
        '# Middlemarch\n\n*George Eliot*\n\n2 questions · Saved from Bookworm on November 23, 2026',
      ),
    ).toBe(true)
  })

  it('quotes the reader and keeps the answer’s own markdown and citations', () => {
    expect(file).toContain('### You\n\n> Who is Dorothea?\n\n*Sent with: Chapter 1, Chapter 2*')
    expect(file).toContain(
      '### Bookworm · $0.0018 · gpt-4o-mini\n\nA young idealist [Chapter 1].\n\n- earnest\n- devout',
    )
  })

  it('keeps a question with a "#" a question', () => {
    expect(file).toContain('> \\# not a heading')
    expect(file).not.toMatch(/^# not a heading/m)
  })

  it('says when an answer was cut off, and has no cost line it does not know', () => {
    expect(file).toContain('### Bookworm\n\nHalf an answer\n\n*Cut off before it finished.*')
  })

  it('speaks the reader’s language when given its words', () => {
    const ru = buildConversationMarkdown(book, turns.slice(0, 2), at, 'ru', {
      you: 'Вы',
      assistant: 'Bookworm',
      questions: { one: 'вопрос', other: 'вопросов' },
      savedOn: 'Сохранено {date}',
      sentWith: 'Отправлено с: {labels}',
      interrupted: 'Оборвано.',
    })
    expect(ru).toContain('1 вопрос · Сохранено 23 ноября 2026')
    expect(ru).toContain('### Вы')
  })
})
