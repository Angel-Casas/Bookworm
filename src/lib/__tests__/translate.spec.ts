import { describe, expect, it } from 'vitest'
import {
  buildTranslateMessages,
  dominantScript,
  looksLike,
  translatablePassage,
} from '../translate'

const EN = 'It was the best of times, it was the worst of times, and the town was not ready for it.'
const FR =
  'Longtemps, je me suis couché de bonne heure. Parfois, à peine ma bougie éteinte, mes yeux se fermaient si vite que je n’avais pas le temps de me dire.'
const DE =
  'Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte, fand er sich in seinem Bett zu einem ungeheuren Ungeziefer verwandelt.'
const ES =
  'En un lugar de la Mancha, de cuyo nombre no quiero acordarme, no ha mucho tiempo que vivía un hidalgo.'
const RU =
  'Все счастливые семьи похожи друг на друга, каждая несчастливая семья несчастлива по-своему.'
const JA = '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。'
const ZH = '天下皆知美之为美，斯恶已。皆知善之为善，斯不善已。'

describe('dominantScript', () => {
  it('names the script of a passage', () => {
    expect(dominantScript(EN)).toBe('latin')
    expect(dominantScript(RU)).toBe('cyrillic')
    expect(dominantScript(JA)).toBe('kana')
    expect(dominantScript(ZH)).toBe('han')
    expect(dominantScript('مرحبا بالعالم')).toBe('arabic')
    expect(dominantScript('1984 — 2026')).toBe('other')
  })
})

describe('looksLike', () => {
  it('knows a passage in the reader’s own language', () => {
    expect(looksLike(EN, 'en')).toBe(true)
    expect(looksLike(FR, 'fr')).toBe(true)
    expect(looksLike(DE, 'de')).toBe(true)
    expect(looksLike(ES, 'es')).toBe(true)
    expect(looksLike(RU, 'ru')).toBe(true)
    expect(looksLike(JA, 'ja')).toBe(true)
  })

  it('knows one that is not', () => {
    expect(looksLike(FR, 'en')).toBe(false)
    expect(looksLike(DE, 'en')).toBe(false)
    expect(looksLike(EN, 'de')).toBe(false)
    expect(looksLike(ES, 'it')).toBe(false)
    expect(looksLike(RU, 'en')).toBe(false)
    expect(looksLike(EN, 'ja')).toBe(false)
    expect(looksLike(ZH, 'ja')).toBe(false)
    expect(looksLike(JA, 'zh')).toBe(false)
  })

  it('stays quiet when there is too little to tell', () => {
    expect(looksLike('Oui, Madame', 'en')).toBe(true)
  })
})

describe('translatablePassage', () => {
  it('offers a foreign passage, tidied', () => {
    expect(translatablePassage(`  ${FR}\n`, 'en')).toBe(FR)
  })

  it('leaves single words to the gloss, and long stretches to the assistant', () => {
    expect(translatablePassage('Ungeziefer', 'en')).toBeNull()
    expect(translatablePassage(FR.repeat(12), 'en')).toBeNull()
  })

  it('offers nothing in the reader’s own language, or with no letters', () => {
    expect(translatablePassage(EN, 'en')).toBeNull()
    expect(translatablePassage('12 — 14 — 16 — 18 — 20', 'en')).toBeNull()
  })
})

describe('buildTranslateMessages', () => {
  it('asks for the translation only, into the named language', () => {
    const [system, user] = buildTranslateMessages(
      { title: 'Swann', author: 'Proust' },
      FR,
      'English',
    )
    expect(system?.content).toContain('"Swann" by Proust')
    expect(system?.content).toContain('into English')
    expect(system?.content).toContain('translation only')
    expect(user).toEqual({ role: 'user', content: FR })
  })
})
