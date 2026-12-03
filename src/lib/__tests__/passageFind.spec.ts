import { describe, expect, it } from 'vitest'
import { findClaim, findQuote, fold } from '../passageFind'

const PAGE =
  'It was through the municipal regime that Greek society was constituted. ' +
  'Thus fragmentation reigned over this land where nature itself, even before man, had already drawn so many divisions, and which the mountains and the sea had so thoroughly segmented. ' +
  'Each aggregation of men formed a state; each city was sovereign.'
const SENTENCE =
  'Thus fragmentation reigned over this land where nature itself, even before man, had already drawn so many divisions, and which the mountains and the sea had so thoroughly segmented.'
const found = (quote: string): string | null => {
  const span = findQuote(PAGE, quote)
  return span ? PAGE.slice(span.start, span.end) : null
}

describe('fold', () => {
  it('keeps letters and digits, one space between words, and maps back', () => {
    const f = fold('Café — “Déjà” vu,  2x!')
    expect(f.text).toBe('cafe deja vu 2x')
    expect(f.map).toHaveLength(f.text.length)
    expect(f.map[f.text.indexOf('deja')]).toBe('Café — “'.length)
  })
})

describe('findQuote', () => {
  it('finds a quote exactly as it is in the book', () => {
    expect(found(SENTENCE)).toBe(SENTENCE.slice(0, -1))
  })
  it('forgives quotes, dashes, case and spacing', () => {
    expect(
      found('thus FRAGMENTATION reigned over this land — where nature itself even before man'),
    ).toBe('Thus fragmentation reigned over this land where nature itself, even before man')
  })
  it('finds a quote with a word changed in the middle by its ends', () => {
    const changed = SENTENCE.replace('so many divisions', 'a great many divisions')
    expect(found(changed)).toBe(SENTENCE.slice(0, -1))
  })
  it('finds a quote that runs on past the page by its start', () => {
    const span = findQuote(PAGE, `${SENTENCE} And then something the page does not have at all.`)
    expect(span && PAGE.slice(span.start, span.start + 30)).toBe('Thus fragmentation reigned ove')
  })
  it('finds a quote that begins before the page by its end', () => {
    const span = findQuote(
      PAGE,
      'Words from the previous page that are not here, then each city was sovereign.',
    )
    expect(span && PAGE.slice(span.start, span.end).endsWith('each city was sovereign')).toBe(true)
  })
  it('is null for a quote that is not there, or too short to trust', () => {
    expect(findQuote(PAGE, 'The ferryman crossed the river at dawn every single day.')).toBeNull()
    expect(findQuote(PAGE, 'it')).toBeNull()
  })
})

describe('findClaim', () => {
  const SECTION =
    'Greek society was built on cities. By the time of Polybius the distinctions of birth and of the priesthood had disappeared. ' +
    'There remained only the rich and the poor. At Cynetha the exiles returned and the proscriptions began again. ' +
    'Reconciliation oaths were sworn and broken.'
  const at = (claim: string): string | null => {
    const span = findClaim(SECTION, claim)
    return span ? SECTION.slice(span.start, span.end) : null
  }
  it('finds the sentence a paraphrase rests on', () => {
    expect(at('Broken oaths and proscriptions, as at Cynetha, followed the return of exiles')).toBe(
      'At Cynetha the exiles returned and the proscriptions began again.',
    )
    expect(at('By Polybius’s time, distinctions of birth and priesthood had vanished')).toBe(
      'By the time of Polybius the distinctions of birth and of the priesthood had disappeared.',
    )
  })
  it('will not guess from a claim that shares too little', () => {
    expect(at('Rome conquered everything with its legions and roads')).toBeNull()
  })
})
