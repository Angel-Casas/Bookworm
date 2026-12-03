import { describe, expect, it } from 'vitest'
import { citationInstruction, claimBefore, parseCitations, type CitationSource } from '../citation'

const sources: CitationSource[] = [
  { label: 'Chapter 1', position: 'epubcfi(/6/2!/4/2/1:0)' },
  { label: 'Chapter 12', position: 'epubcfi(/6/24!/4/2/1:0)' },
  { label: 'Page 112', position: '112' },
]

const kinds = (parts: ReturnType<typeof parseCitations>) => parts.map((p) => `${p.kind}:${p.text}`)

describe('parseCitations', () => {
  it('turns a cited label into a citation carrying its position', () => {
    const parts = parseCitations('She leaves at dawn [Chapter 1].', sources)
    expect(kinds(parts)).toEqual(['text:She leaves at dawn ', 'citation:Chapter 1', 'text:.'])
    expect(parts[1]?.position).toBe('epubcfi(/6/2!/4/2/1:0)')
  })

  it('never matches a longer label as a shorter one', () => {
    const parts = parseCitations('Later [Chapter 12] it returns.', sources)
    expect(parts[1]?.text).toBe('Chapter 12')
    expect(parts[1]?.position).toBe('epubcfi(/6/24!/4/2/1:0)')
  })

  it('splits a multi-label bracket so each is separately pressable', () => {
    const parts = parseCitations('Both [Chapter 1, Page 112] agree.', sources)
    expect(kinds(parts)).toEqual([
      'text:Both ',
      'citation:Chapter 1',
      'citation:Page 112',
      'text: agree.',
    ])
  })

  it('leaves an invented label as plain text — we cannot open a page we never read', () => {
    const parts = parseCitations('As shown [Chapter 9].', sources)
    expect(kinds(parts)).toEqual(['text:As shown [Chapter 9].'])
  })

  it('leaves ordinary brackets alone', () => {
    const parts = parseCitations('an aside [see also] here', sources)
    expect(kinds(parts)).toEqual(['text:an aside [see also] here'])
  })

  it('matches a label regardless of the case the model used', () => {
    expect(parseCitations('yes [chapter 1]', sources)[1]?.text).toBe('Chapter 1')
  })

  it('handles several citations across one answer', () => {
    const parts = parseCitations('First [Chapter 1] then [Page 112] last.', sources)
    expect(parts.filter((p) => p.kind === 'citation')).toHaveLength(2)
  })

  it('is a no-op when nothing was sent to cite', () => {
    expect(kinds(parseCitations('Plain [Chapter 1] answer.', []))).toEqual([
      'text:Plain [Chapter 1] answer.',
    ])
  })

  it('returns nothing for an empty answer', () => {
    expect(parseCitations('', sources)).toEqual([])
  })
})

describe('citationInstruction', () => {
  it('names every available label so the model cites ours, not its own', () => {
    const instruction = citationInstruction(['Chapter 1', 'Page 112'])
    expect(instruction).toContain('[Chapter 1], [Page 112]')
    expect(instruction).toContain('never invent one')
  })

  it('says nothing when there is nothing to cite', () => {
    expect(citationInstruction([])).toBe('')
  })
})

describe('parseCitations, with the words quoted', () => {
  const sources = [
    { label: 'Section 4', position: 'epubcfi(/6/8!)' },
    { label: 'Introduction', position: 'epubcfi(/6/2!)' },
  ]
  it('takes the quoted words and the claim the citation follows', () => {
    const parts = parseCitations(
      'Greece was split. Each city was sovereign and alone [Section 4: "each city was sovereign"]. Next.',
      sources,
    )
    const cite = parts.find((part) => part.kind === 'citation')!
    expect(cite).toMatchObject({
      text: 'Section 4',
      position: 'epubcfi(/6/8!)',
      quote: 'each city was sovereign',
      claim: 'Each city was sovereign and alone',
    })
    expect(parts.map((part) => part.text).join('')).toBe(
      'Greece was split. Each city was sovereign and alone Section 4. Next.',
    )
  })
  it('reads curly quotes and a dash', () => {
    const [, cite] = parseCitations(
      'Words here and more words [Introduction — “the last historian”]',
      sources,
    )
    expect(cite!.quote).toBe('the last historian')
  })
  it('still gives the claim without a quote, and ignores earlier citations in it', () => {
    const parts = parseCitations(
      'First thing [Introduction]. By his time, birth and priestly distinctions had vanished [Section 4].',
      sources,
    )
    const cited = parts.filter((part) => part.kind === 'citation')
    const last = cited[cited.length - 1]!
    expect(last.quote).toBeUndefined()
    expect(last.claim).toBe('By his time, birth and priestly distinctions had vanished')
  })
})

describe('claimBefore', () => {
  it('is nothing when too little came before', () => {
    expect(claimBefore('Yes.')).toBeUndefined()
  })
})
