/**
 * The cast list (FEAT-07): who is who in a book, kept as the reader goes.
 *
 * Spoiler-safe by construction, not by instruction: after a chapter the
 * reader has FINISHED, one small request carries that chapter alone — and the
 * list so far — and asks who appears in it. Nothing past the page the reader
 * has reached is ever sent, so nothing past it can come back. Each person's
 * line says who they are as of the last chapter read.
 *
 * Pure: the request, reading the reply (which is a model's, so it is checked
 * like any untrusted data), and folding a chapter's people into the list.
 */
import { lastJson } from './looseJson'
import type { ChatMessage } from '@/lib/prompt'

export interface CastEntry {
  name: string
  /** Other names and titles the book uses for them. */
  aliases: string[]
  /** One line: who they are, as of the last chapter read. */
  role: string
  /** The section they were first met in — its index, label and place. */
  firstSection: number
  firstLabel: string
  firstPosition: string
  /** The last section they appeared in. */
  lastSection: number
}

export interface BookCast {
  bookId: string
  /** The reader asked for it. Off, nothing is sent. */
  enabled: boolean
  /** Sections already read for people, so none is paid for twice. */
  sections: number[]
  entries: CastEntry[]
  updatedAt: number
}

export const emptyCast = (bookId: string): BookCast => ({
  bookId,
  enabled: false,
  sections: [],
  entries: [],
  updatedAt: 0,
})

/** Shorter than this, a section is a title page or a dedication: no people to find. */
export const MIN_SECTION_CHARS = 600
/** A very long chapter is sent as its first and last parts, this much in all. */
export const MAX_SECTION_CHARS = 60_000
/** How long a reply runs, for the estimate. */
export const REPLY_TOKENS = 500
const MAX_PEOPLE = 40
const MAX_ROLE = 160
const MAX_ALIASES = 6

/** A chapter's text as it is sent: whole, or its beginning and end if very long. */
export function chapterForCast(text: string): string {
  if (text.length <= MAX_SECTION_CHARS) return text
  const half = MAX_SECTION_CHARS / 2
  return `${text.slice(0, half)}\n\n[…]\n\n${text.slice(-half)}`
}

export function buildCastMessages(
  book: { title: string; author: string | null },
  chapterLabel: string,
  chapterText: string,
  known: readonly CastEntry[],
  answerIn: string,
): ChatMessage[] {
  const author = book.author ? ` by ${book.author}` : ''
  const knownList =
    known.length === 0
      ? 'Nobody yet: this is the first chapter read.'
      : known
          .slice(0, 80)
          .map(
            (entry) =>
              `- ${entry.name}${entry.aliases.length > 0 ? ` (also: ${entry.aliases.join(', ')})` : ''}: ${entry.role}`,
          )
          .join('\n')
  const system = [
    `You keep a reader's list of the people in "${book.title}"${author}, one chapter at a time.`,
    'You are shown ONLY the chapter the reader has just finished. List the people who appear in it or are named in it: characters, not places or things.',
    'For each: "name" — the name the book mostly uses; "aliases" — other names, nicknames or titles used for them in this chapter; "role" — one line, at most fifteen words, saying who they are as of the end of this chapter.',
    'Use only this chapter and the list below. Never guess at, hint at or foreshadow anything later in the book.',
    'Someone already on the list: use their name exactly as it is there, and give a new role only if this chapter changes who they are; otherwise repeat their role.',
    `Write the roles in ${answerIn}. Keep names as the book spells them.`,
    'Reply with JSON only: an array of {"name": string, "aliases": string[], "role": string}. No prose, no code fence. An empty array if nobody appears.',
  ].join('\n')
  const user = `The list so far:\n${knownList}\n\nThe chapter just finished — ${chapterLabel}:\n\n${chapterForCast(chapterText)}`
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

export interface FoundPerson {
  name: string
  aliases: string[]
  role: string
}

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/**
 * The people in a reply, or null when there is no list in it at all. A reply
 * wrapped in a code fence or prose is unwrapped; entries without a name are
 * dropped; nothing is trusted to be the right shape or size.
 */
export function parseCastReply(reply: string): FoundPerson[] | null {
  // The last list of people in it — after any reasoning, past any fence —
  // and a whole list: never one of the lists inside it (a person's aliases).
  const data = lastJson(reply)
  if (!Array.isArray(data)) return null
  const people: FoundPerson[] = []
  for (const item of data.slice(0, MAX_PEOPLE)) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const name = clean(record.name, 80)
    if (name.length === 0) continue
    const aliases = Array.isArray(record.aliases)
      ? [
          ...new Set(
            record.aliases
              .map((alias) => clean(alias, 80))
              .filter((a) => a.length > 0 && a !== name),
          ),
        ].slice(0, MAX_ALIASES)
      : []
    people.push({ name, aliases, role: clean(record.role, MAX_ROLE) })
  }
  return people
}

const key = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/^(the|mr|mrs|ms|miss|dr|sir|lady|lord)\.?\s+/u, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** The entry a found person is, by name or by any alias either way round. */
function match(entries: readonly CastEntry[], person: FoundPerson): number {
  const theirs = new Set([person.name, ...person.aliases].map(key))
  return entries.findIndex((entry) =>
    [entry.name, ...entry.aliases].some((name) => theirs.has(key(name))),
  )
}

/** Fold one chapter's people into the list. Pure: returns a new list. */
export function mergeCast(
  entries: readonly CastEntry[],
  found: readonly FoundPerson[],
  section: { index: number; label: string; position: string },
): CastEntry[] {
  const next = entries.map((entry) => ({ ...entry, aliases: [...entry.aliases] }))
  for (const person of found) {
    const at = match(next, person)
    if (at === -1) {
      next.push({
        name: person.name,
        aliases: person.aliases,
        role: person.role,
        firstSection: section.index,
        firstLabel: section.label,
        firstPosition: section.position,
        lastSection: section.index,
      })
      continue
    }
    const entry = next[at]!
    const names = new Set([entry.name, ...entry.aliases].map(key))
    for (const alias of [person.name, ...person.aliases]) {
      if (!names.has(key(alias)) && entry.aliases.length < MAX_ALIASES) {
        entry.aliases.push(alias)
        names.add(key(alias))
      }
    }
    // Who they are now: the later chapter's word, when it has one.
    if (person.role.length > 0 && section.index >= entry.lastSection) entry.role = person.role
    if (section.index < entry.firstSection) {
      entry.firstSection = section.index
      entry.firstLabel = section.label
      entry.firstPosition = section.position
    }
    entry.lastSection = Math.max(entry.lastSection, section.index)
  }
  return next
}

/** In order of appearance; a search narrows it by name, alias or role. */
export function castInOrder(entries: readonly CastEntry[], search = ''): CastEntry[] {
  const needle = key(search)
  return entries
    .filter(
      (entry) =>
        needle.length === 0 ||
        [entry.name, ...entry.aliases, entry.role].some((text) => key(text).includes(needle)),
    )
    .sort((a, b) => a.firstSection - b.firstSection || a.name.localeCompare(b.name))
}

/**
 * Sections read before the cast was turned on that it has not seen: the
 * visited ones before the section on screen, with enough text to have people.
 */
export function catchUpSections(
  sections: readonly { index: number; text: string }[],
  visited: readonly number[],
  current: number,
  done: readonly number[],
): number[] {
  const seen = new Set(visited)
  const finished = new Set(done)
  return sections
    .filter(
      (s) =>
        s.index < current &&
        seen.has(s.index) &&
        !finished.has(s.index) &&
        s.text.length >= MIN_SECTION_CHARS,
    )
    .map((s) => s.index)
}

/** Which books' lists a backup should bring back: those that cover more chapters than the ones here. */
export function castsToRestore(backup: readonly BookCast[], local: readonly BookCast[]): string[] {
  const here = new Map(local.map((cast) => [cast.bookId, cast.sections.length]))
  return backup
    .filter((cast) => cast.sections.length > (here.get(cast.bookId) ?? -1))
    .map((cast) => cast.bookId)
}

/** A stored or backed-up list, made safe. Null when it is not one. */
export function readCast(raw: unknown): BookCast | null {
  if (typeof raw !== 'object' || raw === null) return null
  const record = raw as Record<string, unknown>
  if (typeof record.bookId !== 'string') return null
  const sections = Array.isArray(record.sections)
    ? record.sections.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0)
    : []
  const entries: CastEntry[] = []
  for (const item of Array.isArray(record.entries) ? record.entries : []) {
    if (typeof item !== 'object' || item === null) continue
    const e = item as Record<string, unknown>
    const name = clean(e.name, 80)
    if (name.length === 0 || !Number.isInteger(e.firstSection)) continue
    entries.push({
      name,
      aliases: Array.isArray(e.aliases)
        ? e.aliases
            .map((a) => clean(a, 80))
            .filter((a) => a.length > 0)
            .slice(0, MAX_ALIASES)
        : [],
      role: clean(e.role, MAX_ROLE),
      firstSection: e.firstSection as number,
      firstLabel: clean(e.firstLabel, 120),
      firstPosition: typeof e.firstPosition === 'string' ? e.firstPosition : '',
      lastSection: Number.isInteger(e.lastSection)
        ? (e.lastSection as number)
        : (e.firstSection as number),
    })
  }
  return {
    bookId: record.bookId,
    enabled: record.enabled === true,
    sections: [...new Set(sections)],
    entries,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
  }
}
