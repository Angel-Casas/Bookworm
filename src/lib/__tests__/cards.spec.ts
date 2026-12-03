import { describe, expect, it } from 'vitest'
import {
  clampCardsCount,
  composeCardsRequest,
  DEFAULT_CARDS_SETUP,
  dueCards,
  keepCard,
  normalizeCardsSetup,
  parseCards,
  readCard,
  type Flashcard,
} from '@/lib/cards'
import { review } from '@/lib/srs'

const NOW = new Date(2026, 11, 3, 12).getTime()

describe('cards setup', () => {
  it('keeps counts in range', () => {
    expect(clampCardsCount(0)).toBe(1)
    expect(clampCardsCount(99)).toBe(30)
    expect(clampCardsCount(Number.NaN)).toBe(DEFAULT_CARDS_SETUP.count)
  })
  it('reads a stored setup, taking only what is valid', () => {
    expect(
      normalizeCardsSetup({ count: 7, scope: 'nowhere', focus: ['words', 'bogus'], note: 7 }),
    ).toEqual({
      count: 7,
      scope: 'section',
      focus: ['words'],
      note: '',
    })
    expect(normalizeCardsSetup(null)).toEqual(DEFAULT_CARDS_SETUP)
  })
})

describe('composeCardsRequest', () => {
  it('asks for the count, the focus, short answers and JSON', () => {
    const request = composeCardsRequest({
      count: 5,
      scope: 'section',
      focus: ['words'],
      note: 'only "Elizabeth"',
    })
    expect(request).toContain('Write 5 flashcards')
    expect(request).toContain('vocabulary')
    expect(request).toContain('never a paragraph')
    expect(request).toContain('nothing from later in the book')
    expect(request).toContain(`The reader adds: "only 'Elizabeth'"`)
    expect(request).toContain('{"cards":[{"front"')
  })
  it('allows the whole book when the whole book is the scope', () => {
    expect(composeCardsRequest({ ...DEFAULT_CARDS_SETUP, scope: 'whole-book' })).not.toContain(
      'later in the book',
    )
  })
})

describe('parseCards', () => {
  it('reads a deck after any reasoning, dropping bad cards and repeats', () => {
    const reply = `Let me think. {"draft":1}
{"cards":[
  {"front":"Who keeps the lantern?","back":"Mara","source":"Chapter 1","quote":"Mara kept it."},
  {"front":"","back":"nothing"},
  {"front":"who keeps the lantern?","back":"again"},
  {"question":"Where is the tower?","answer":"On the point"}
]}`
    expect(parseCards(reply, 10)).toEqual([
      {
        front: 'Who keeps the lantern?',
        back: 'Mara',
        source: 'Chapter 1',
        quote: 'Mara kept it.',
      },
      { front: 'Where is the tower?', back: 'On the point', source: null, quote: null },
    ])
  })
  it('reads a bare list, and stops at the count asked for', () => {
    const reply = JSON.stringify([1, 2, 3].map((n) => ({ front: `Q${n}`, back: `A${n}` })))
    expect(parseCards(reply, 2)?.map((card) => card.front)).toEqual(['Q1', 'Q2'])
  })
  it('is null when there is no deck', () => {
    expect(parseCards('Sorry, I cannot.', 5)).toBeNull()
    expect(parseCards('{"cards":[]}', 5)).toBeNull()
  })
})

describe('kept cards', () => {
  const card = keepCard(
    { front: 'Q', back: 'A', source: null, quote: 'q' },
    'c1',
    'b1',
    'cfi',
    'Chapter I',
    NOW,
  )
  it('are due at once', () => {
    expect(dueCards([card], NOW)).toEqual([card])
  })
  it('read back from storage, and a damaged one is refused', () => {
    expect(readCard(JSON.parse(JSON.stringify(card)), NOW)).toEqual(card)
    expect(readCard({ id: 'x', bookId: 'b', front: '', back: 'A' }, NOW)).toBeNull()
    expect(readCard('card', NOW)).toBeNull()
  })
  it('due: soonest first, one book or all', () => {
    const later: Flashcard = {
      ...card,
      id: 'c2',
      bookId: 'b2',
      schedule: { ...card.schedule, due: NOW - 10 },
    }
    const notYet: Flashcard = { ...card, id: 'c3', schedule: review(card.schedule, 'good', NOW) }
    expect(dueCards([card, later, notYet], NOW).map((c) => c.id)).toEqual(['c2', 'c1'])
    expect(dueCards([card, later, notYet], NOW, 'b1').map((c) => c.id)).toEqual(['c1'])
  })
})
