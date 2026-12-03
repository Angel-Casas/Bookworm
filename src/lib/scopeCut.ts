/**
 * What "so far" means, cut to the character.
 *
 * Scopes used to be whole sections: "This chapter" and "Everything I've read"
 * both sent the ENTIRE current chapter, including every page after the
 * reader's — and the prompt told the model the reader had read what it was
 * sent. A question on page 2 of a chapter could be answered with its last
 * page. Now the current section is cut where the page on screen ends, and
 * marked as partly read so the model knows the rest exists and is unread.
 *
 * Front matter that frames a book from outside it — a scholarly introduction,
 * a translator's note — is the classic spoiler: it is left out of "so far"
 * unless the reader actually opened it.
 */
import { normalizeWhitespace } from '@/lib/text'

export interface SourceSection {
  index: number
  label: string
  text: string
  position: string
}

export interface CutSection extends SourceSection {
  /** Cut where the reader stopped; the rest of the section is unread. */
  partial: boolean
}

/** Where the page on screen ends: a section, and characters into it. */
export interface ReadThrough {
  sectionIndex: number
  chars: number
}

export type CutScope = 'section' | 'book-so-far' | 'whole-book'

export interface ReaderPlace {
  /** The section the reader is in, when there is no finer measure. */
  current: number
  /** How far the page on screen reaches; null until it has been measured. */
  readThrough: ReadThrough | null
  /** Sections the reader has opened at some point. */
  visited: ReadonlySet<number>
}

/**
 * Sections that introduce a book from outside it, in the languages Bookworm
 * speaks. Not the prologue: that is part of the story.
 */
const FRONT_MATTER =
  /^(an? )?(introduction|introductory|foreword|preface|editor|translator|critical|notes? on|introducci[oó]n|pr[oó]logo del (editor|traductor)|nota del (editor|traductor)|pr[ée]face|avant-propos|note (de l['’]éditeur|du traducteur)|einleitung|einführung|vorwort|anmerkung|introduzione|prefazione|nota del curatore|introdu[çc][ãa]o|pref[áa]cio|nota do (editor|tradutor)|предисловие|вступление|от переводчика|前言|序言|导言|译者|はじめに|序文|解説|訳者)/i

export function isFrontMatter(label: string): boolean {
  return FRONT_MATTER.test(normalizeWhitespace(label))
}

/**
 * Cut `text` at `chars`, finishing the word the cut lands in — a word half on
 * the page is a word on the page.
 */
export function cutText(text: string, chars: number): { text: string; partial: boolean } {
  if (chars >= text.length) return { text, partial: false }
  if (chars <= 0) return { text: '', partial: text.length > 0 }
  const space = text.indexOf(' ', chars)
  const end = space === -1 ? text.length : space
  return { text: text.slice(0, end), partial: end < text.length }
}

/** The sections a scope sends, with the reader's own section cut where they are. */
export function cutScope(
  sections: readonly SourceSection[],
  scope: CutScope,
  place: ReaderPlace,
): CutSection[] {
  if (scope === 'whole-book') return sections.map((section) => ({ ...section, partial: false }))
  const here = place.readThrough?.sectionIndex ?? place.current
  const cutHere = (section: SourceSection): CutSection => {
    if (place.readThrough === null || place.readThrough.sectionIndex !== section.index) {
      return { ...section, partial: false }
    }
    const { text, partial } = cutText(section.text, place.readThrough.chars)
    return { ...section, text, partial }
  }
  const current = sections.filter((section) => section.index === here).map(cutHere)
  if (scope === 'section') return current
  const before = sections
    .filter((section) => section.index < here)
    .filter((section) => !isFrontMatter(section.label) || place.visited.has(section.index))
    .map((section) => ({ ...section, partial: false }))
  return [...before, ...current].filter((section) => section.text.length > 0)
}
