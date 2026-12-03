import { describe, expect, it } from 'vitest'
import {
  MAX_SECTION_CHARS,
  buildCastMessages,
  castInOrder,
  castsToRestore,
  catchUpSections,
  chapterForCast,
  emptyCast,
  mergeCast,
  parseCastReply,
  readCast,
} from '../cast'

const ch = (index: number) => ({ index, label: `Chapter ${index}`, position: `ch${index}.xhtml` })

describe('the request', () => {
  it('carries the finished chapter and the list so far — and nothing else of the book', () => {
    const known = mergeCast(
      [],
      [{ name: 'Elizabeth Bennet', aliases: ['Lizzy'], role: 'Second daughter.' }],
      ch(1),
    )
    const [system, user] = buildCastMessages(
      { title: 'P&P', author: 'Austen' },
      'Chapter 2',
      'CHAPTER TEXT',
      known,
      'English',
    )
    expect(system?.content).toContain('ONLY the chapter the reader has just finished')
    expect(system?.content).toContain('Never guess at')
    expect(system?.content).toContain('roles in English')
    expect(user?.content).toContain('- Elizabeth Bennet (also: Lizzy): Second daughter.')
    expect(user?.content).toContain('Chapter 2:\n\nCHAPTER TEXT')
  })

  it('sends a very long chapter as its beginning and end', () => {
    const text = 'a'.repeat(MAX_SECTION_CHARS) + 'MIDDLE' + 'z'.repeat(MAX_SECTION_CHARS)
    const sent = chapterForCast(text)
    expect(sent.length).toBeLessThan(MAX_SECTION_CHARS + 20)
    expect(sent.startsWith('aaa')).toBe(true)
    expect(sent.endsWith('zzz')).toBe(true)
    expect(sent).not.toContain('MIDDLE')
  })
})

describe('reading the reply', () => {
  it('takes a list, even wrapped in a fence or a sentence', () => {
    expect(
      parseCastReply(
        '```json\n[{"name":"Darcy","aliases":["Mr. Darcy","Darcy"],"role":"A proud man."}]\n```',
      ),
    ).toEqual([{ name: 'Darcy', aliases: ['Mr. Darcy'], role: 'A proud man.' }])
  })

  it('drops what is not a person, and trusts no sizes', () => {
    const reply = JSON.stringify([
      { role: 'no name' },
      'junk',
      { name: '  Jane  ', aliases: 'x', role: 'r'.repeat(500) },
    ])
    const people = parseCastReply(reply)
    expect(people).toHaveLength(1)
    expect(people?.[0]?.name).toBe('Jane')
    expect(people?.[0]?.aliases).toEqual([])
    expect(people?.[0]?.role.length).toBeLessThanOrEqual(160)
  })

  it('is null when there is no list in it', () => {
    expect(parseCastReply('I could not find anyone.')).toBeNull()
    expect(parseCastReply('[not json')).toBeNull()
    expect(parseCastReply('[]')).toEqual([])
  })
})

describe('folding chapters together', () => {
  const one = mergeCast(
    [],
    [
      { name: 'Elizabeth Bennet', aliases: ['Lizzy'], role: 'Second daughter.' },
      { name: 'Mr. Bingley', aliases: [], role: 'A wealthy newcomer.' },
    ],
    ch(1),
  )

  it('meets people in the chapter they first appear', () => {
    expect(one.map((e) => [e.name, e.firstSection, e.firstLabel])).toEqual([
      ['Elizabeth Bennet', 1, 'Chapter 1'],
      ['Mr. Bingley', 1, 'Chapter 1'],
    ])
  })

  it('knows them again by name or alias, and keeps who they are now', () => {
    const two = mergeCast(
      one,
      [
        { name: 'Lizzy', aliases: ['Miss Eliza'], role: 'Wary of Mr. Darcy.' },
        { name: 'Bingley', aliases: [], role: '' },
        { name: 'Mr. Darcy', aliases: [], role: 'Bingley’s proud friend.' },
      ],
      ch(3),
    )
    expect(two).toHaveLength(3)
    const liz = two.find((e) => e.name === 'Elizabeth Bennet')!
    expect(liz.aliases).toEqual(['Lizzy', 'Miss Eliza'])
    expect(liz.role).toBe('Wary of Mr. Darcy.')
    expect(liz.lastSection).toBe(3)
    expect(two.find((e) => e.name === 'Mr. Bingley')?.role).toBe('A wealthy newcomer.')
    expect(two.find((e) => e.name === 'Mr. Darcy')?.firstSection).toBe(3)
  })

  it('does not let an earlier chapter, caught up later, overwrite who they are now', () => {
    const later = mergeCast(
      one,
      [{ name: 'Elizabeth Bennet', aliases: [], role: 'Engaged.' }],
      ch(9),
    )
    const caughtUp = mergeCast(
      later,
      [{ name: 'Elizabeth Bennet', aliases: [], role: 'A child.' }],
      ch(0),
    )
    const liz = caughtUp.find((e) => e.name === 'Elizabeth Bennet')!
    expect(liz.role).toBe('Engaged.')
    expect(liz.firstSection).toBe(0)
  })

  it('lists them in order of appearance, and narrows to a search', () => {
    const two = mergeCast(one, [{ name: 'Mr. Darcy', aliases: [], role: 'Proud.' }], ch(3))
    expect(castInOrder(two).map((e) => e.name)).toEqual([
      'Elizabeth Bennet',
      'Mr. Bingley',
      'Mr. Darcy',
    ])
    expect(castInOrder(two, 'lizzy').map((e) => e.name)).toEqual(['Elizabeth Bennet'])
    expect(castInOrder(two, 'proud').map((e) => e.name)).toEqual(['Mr. Darcy'])
  })
})

describe('catching up, backing up', () => {
  it('offers the chapters read before it was on, with words in them', () => {
    const sections = [0, 1, 2, 3, 4].map((index) => ({
      index,
      text: index === 0 ? 'Title page' : 'x'.repeat(700),
    }))
    expect(catchUpSections(sections, [0, 1, 2, 4], 4, [2])).toEqual([1])
  })

  it('restores the list that covers more chapters', () => {
    const a = { ...emptyCast('a'), sections: [1, 2, 3] }
    const b = { ...emptyCast('b'), sections: [1] }
    expect(
      castsToRestore(
        [a, b],
        [
          { ...emptyCast('a'), sections: [1] },
          { ...emptyCast('b'), sections: [1, 2] },
        ],
      ),
    ).toEqual(['a'])
    expect(castsToRestore([b], [])).toEqual(['b'])
  })

  it('reads a stored list warily', () => {
    expect(readCast(null)).toBeNull()
    const cast = readCast({
      bookId: 'x',
      enabled: true,
      sections: [1, 1, -2, 'a'],
      entries: [{ name: 'A', firstSection: 1 }, { name: '' }],
    })
    expect(cast?.sections).toEqual([1])
    expect(cast?.entries).toHaveLength(1)
    expect(cast?.entries[0]?.lastSection).toBe(1)
  })
})

describe('parseCastReply, reading the whole list', () => {
  it('takes the list of people, not the empty list of aliases at its end', () => {
    const reply = JSON.stringify([
      { name: 'The Worm', aliases: ['Wormy'], role: 'A small reader.' },
      { name: 'Mrs. Margin', aliases: [], role: 'Keeps the edges.' },
    ])
    expect(parseCastReply(reply)?.map((person) => person.name)).toEqual(['The Worm', 'Mrs. Margin'])
  })
  it('takes the list after reasoning and a fence', () => {
    const reply =
      'Thinking about [who] appears…\n```json\n[{"name":"Tobias","aliases":[],"role":"Keeper."}]\n```'
    expect(parseCastReply(reply)?.map((person) => person.name)).toEqual(['Tobias'])
  })
})
