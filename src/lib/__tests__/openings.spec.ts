import { describe, expect, it } from 'vitest'
import {
  ALL_OPENINGS,
  AWAY_DAYS,
  awayPhrase,
  chooseOpenings,
  daysBetween,
  offerReturnRecap,
  isWordSelection,
  openingById,
  type OpeningContext,
} from '../openings'

const base: OpeningContext = {
  progress: 0.4,
  sectionProgress: 0.3,
  selection: null,
  hasText: true,
  finished: false,
  daysAway: 0,
}
const ids = (context: Partial<OpeningContext>) =>
  chooseOpenings({ ...base, ...context }).map((opening) => opening.id)

describe('chooseOpenings', () => {
  it('offers nothing for a book with no text to read', () => {
    expect(ids({ hasText: false, selection: 'word' })).toEqual([])
  })

  it('sets the scene in the opening pages', () => {
    expect(ids({ progress: 0.01 })).toEqual(['scene', 'who', 'context', 'words', 'quiz', 'cards'])
  })

  it('catches the reader up in the middle', () => {
    expect(ids({ progress: 0.4 })).toEqual(['recap', 'summary', 'who', 'context', 'quiz', 'cards'])
  })

  it('looks at open threads late in the book, without predicting', () => {
    expect(ids({ progress: 0.8 })[0]).toBe('threads')
  })

  it('offers the chapter-end set at the end of a chapter', () => {
    expect(ids({ sectionProgress: 0.97 })).toEqual([
      'summary',
      'notice',
      'ponder',
      'words',
      'quiz',
      'cards',
    ])
  })

  it('offers the whole book only once it is finished', () => {
    expect(ids({ finished: true })).toEqual(['overall', 'who', 'ponder', 'notice', 'quiz', 'cards'])
    for (const progress of [0, 0.4, 0.99]) {
      const scopes = chooseOpenings({ ...base, progress }).map((opening) => opening.scope)
      expect(scopes).not.toContain('whole-book')
    }
  })

  it('leads with "Where was I?" after a week away', () => {
    expect(ids({ daysAway: AWAY_DAYS, progress: 0.3 })[0]).toBe('recap')
    expect(ids({ daysAway: AWAY_DAYS - 1, progress: 0.3 })[0]).toBe('recap') // the middle starts there anyway
    expect(ids({ daysAway: AWAY_DAYS, progress: 0.8 })).toEqual([
      'recap',
      'threads',
      'who',
      'timeline',
      'quiz',
      'cards',
    ])
    expect(ids({ daysAway: 30, progress: 0.01 })[0]).toBe('scene') // nothing to be reminded of yet
  })

  it('puts a selection first: a word is asked about as a word', () => {
    expect(ids({ selection: 'ague' }).slice(0, 2)).toEqual(['meaning', 'explain'])
    expect(ids({ selection: 'It was a dark and stormy night' }).slice(0, 2)).toEqual([
      'explain',
      'plain',
    ])
  })

  it('never offers more than six, and keeps the quiz and the flashcards', () => {
    const chosen = ids({ selection: 'a long passage here', daysAway: 9, progress: 0.8 })
    expect(chosen.length).toBe(6)
    expect(chosen.slice(-2)).toEqual(['quiz', 'cards'])
  })

  it('offers fewer on a narrow screen, most useful first, the quiz and cards still kept', () => {
    const chosen = chooseOpenings({ ...base, progress: 0.01 }, 4).map((opening) => opening.id)
    expect(chosen).toEqual(['scene', 'who', 'quiz', 'cards'])
  })

  it('never repeats a button', () => {
    const chosen = ids({ daysAway: 9, progress: 0.5 })
    expect(new Set(chosen).size).toBe(chosen.length)
  })
})

describe('isWordSelection', () => {
  it('tells a word from a passage', () => {
    expect(isWordSelection('  sublime ')).toBe(true)
    expect(isWordSelection('sublime and terrible')).toBe(false)
    expect(isWordSelection('物の哀れ')).toBe(true)
    expect(isWordSelection('')).toBe(false)
  })
})

describe('the catalogue', () => {
  it('has a unique id, a label key and an English question for each opening', () => {
    const seen = new Set<string>()
    for (const opening of ALL_OPENINGS) {
      expect(seen.has(opening.id)).toBe(false)
      seen.add(opening.id)
      expect(opening.labelKey).toBe(`opening.${opening.id}`)
      expect(opening.question.length).toBeGreaterThan(40)
    }
  })

  it('finds the opening a stored turn came from', () => {
    expect(openingById('threads')?.scope).toBe('book-so-far')
    expect(openingById('nope')).toBeUndefined()
  })
})

describe('the return card (FEAT-01)', () => {
  const base = { daysAway: 9, progress: 0.4, finished: false, hasText: true }

  it('greets a reader back after a week, partway in', () => {
    expect(offerReturnRecap(base)).toBe(true)
  })

  it('stays away on a first visit, a short break, the opening pages, a finished book, a scan', () => {
    expect(offerReturnRecap({ ...base, daysAway: null })).toBe(false)
    expect(offerReturnRecap({ ...base, daysAway: 6.9 })).toBe(false)
    expect(offerReturnRecap({ ...base, progress: 0.01 })).toBe(false)
    expect(offerReturnRecap({ ...base, finished: true })).toBe(false)
    expect(offerReturnRecap({ ...base, hasText: false })).toBe(false)
  })

  it('agrees with the assistant, which leads with the recap at the same moment', () => {
    // Late in the book a reader who never left is offered open threads first.
    const context = { ...base, progress: 0.9, sectionProgress: null, selection: null }
    expect(chooseOpenings(context)[0]?.id).toBe('recap')
    expect(chooseOpenings({ ...context, daysAway: 2 })[0]?.id).toBe('threads')
  })

  it('counts days between visits', () => {
    expect(daysBetween(null, 5)).toBeNull()
    expect(daysBetween(0, 3 * 86_400_000)).toBe(3)
  })

  it('says how long in days, then weeks, then months', () => {
    expect(awayPhrase(9.6, 'en')).toBe('9 days ago')
    expect(awayPhrase(21, 'en')).toBe('3 weeks ago')
    expect(awayPhrase(95, 'en')).toBe('3 months ago')
    expect(awayPhrase(9, 'de')).toBe('vor 9 Tagen')
  })
})
