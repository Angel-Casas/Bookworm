/**
 * The assistant's scope: which of the book travels with a question, cut at
 * the page on screen, and what a send with it would weigh and cost — worked
 * out before anything is sent. Moved out of ChatOverlay (ARC, §D of the
 * review), and used by its quiz sheet's estimate too; behaviour unchanged.
 */
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import { DEFAULT_CONTEXT_TOKENS, RESERVED_COMPLETION_TOKENS, TYPICAL_REPLY_TOKENS } from '@/config'
import { sectionNamingIn } from '@/i18n/bundles'
import { historyBudget, trimHistory, type HistoryMessage, type TrimmedHistory } from '@/lib/history'
import { estimateScope, type ScopeEstimate } from '@/lib/scopeEstimate'
import { cutScope, type CutSection, type ReadThrough } from '@/lib/scopeCut'
import { estimateTokens } from '@/lib/tokens'
import type { BookMeta } from '@/lib/types'
import { getBookSections } from '@/services/bookText'
import { useLanguageStore } from '@/stores/language'

/** How much of the book travels with the question. */
export type ContextChoice = 'none' | 'selection' | 'section' | 'book-so-far' | 'whole-book'

/** The model the scope is priced and budgeted for — the fields read here. */
interface ScopeModel {
  contextLength?: number | null
  promptPrice: number | null
  completionPrice: number | null
}

export interface ChatScopeOptions {
  book: () => BookMeta
  blob: () => Blob
  selection: () => string | null
  currentSectionIndex: () => number
  readThrough: () => ReadThrough | null
  visitedSections: () => readonly number[] | undefined
  messages: ComputedRef<readonly HistoryMessage[]>
  model: ComputedRef<ScopeModel | null | undefined>
  choice: Ref<ContextChoice>
  /** The book's text is fetched as soon as the panel is open: pricing needs it. */
  open: ComputedRef<boolean>
  /** Tokens sent alongside the book with this scope — the reader's
   *  annotations (lib/readerNotes) — so the price says what is sent. */
  extraReferenceTokens?: (choice: ContextChoice) => number
}

export interface ChatScope {
  /** Tokens the model can take in, less what is kept back for the reply. */
  contextBudget: () => number
  spoilersAllowed: ComputedRef<boolean>
  sectionCache: Ref<SectionEntry[] | null>
  sentHistory: ComputedRef<TrimmedHistory<HistoryMessage>>
  historyTokens: ComputedRef<number>
  unreadable: ComputedRef<boolean>
  bookTextMissing: (choice: ContextChoice) => boolean
  ensureSections: () => Promise<SectionEntry[]>
  chosenSections: (choice?: ContextChoice) => CutSection[]
  estimateFor: (
    choice: ContextChoice,
    question: string,
    replyTokens?: number,
    withHistory?: boolean,
  ) => ScopeEstimate
}

interface SectionEntry {
  label: string
  text: string
  index: number
  position: string
}

export function useChatScope(options: ChatScopeOptions): ChatScope {
  const language = useLanguageStore()

  function contextBudget(): number {
    const contextLength = options.model.value?.contextLength ?? DEFAULT_CONTEXT_TOKENS
    return Math.max(1000, contextLength - RESERVED_COMPLETION_TOKENS)
  }

  /* ————————————————————— context and its price ————————————————————— */

  /**
   * Choosing a scope past where you have read IS the spoiler decision — there is
   * no second checkbox to forget. Everything up to "book so far" stays
   * spoiler-safe; the whole book cannot be.
   */
  const spoilersAllowed = computed(() => options.choice.value === 'whole-book')

  /** Section texts are needed both to send AND to price, so they are cached. */
  const sectionCache = ref<
    { label: string; text: string; index: number; position: string }[] | null
  >(null)

  /**
   * Each whole section's token count, worked out once. The estimate is redone
   * on every keystroke, and counting by script means reading every character —
   * three million of them for War and Peace — so whole sections are counted
   * here, once; only a cut chapter and the question are counted as they change.
   */
  const sectionTokens = computed(
    () => new Map((sectionCache.value ?? []).map((s) => [s.index, estimateTokens(s.text)])),
  )

  /**
   * The part of the conversation the next question carries: the latest whole
   * exchanges within a share of the context (lib/history, BUG-07). Worked out
   * when the conversation or the model changes, not per keystroke; the store
   * cuts the thread with the same budget when it sends.
   */
  const sentHistory = computed(() =>
    trimHistory(options.messages.value, historyBudget(contextBudget())),
  )
  const historyTokens = computed(() => sentHistory.value.tokens)
  /**
   * The book has no text at all — a scanned PDF, pages of pictures. Known once
   * its text has been extracted and came back empty.
   */
  const unreadable = computed(() => sectionCache.value !== null && sectionCache.value.length === 0)

  /**
   * This scope would send nothing from the book: the book has no text, or the
   * page the reader is on has none (a picture, a scanned page). The question
   * used to go out on its own without a word, and the model answered from
   * general knowledge as if it had read the page.
   */
  function bookTextMissing(choice: ContextChoice): boolean {
    if (choice === 'none' || choice === 'selection' || options.selection()) return false
    if (sectionCache.value === null) return false
    return chosenSections(choice).every((section) => section.text.length === 0)
  }

  async function ensureSections(): Promise<
    { label: string; text: string; index: number; position: string }[]
  > {
    if (sectionCache.value) return sectionCache.value
    const sections = await getBookSections(
      options.book().id,
      options.book().format,
      options.blob(),
      sectionNamingIn(language.code, options.book().title),
    )
    sectionCache.value = sections.map((section) => ({
      label: section.label,
      text: section.text,
      index: section.index,
      position: section.position,
    }))
    return sectionCache.value
  }

  /**
   * The book text a scope sends. "This chapter" and "Everything I've read" stop
   * where the page on screen ends — the chapter's later pages are not sent, and
   * the cut chapter is marked as partly read — and "so far" leaves out an
   * introduction the reader never opened. See lib/scopeCut.
   */
  function chosenSections(choice: ContextChoice = options.choice.value): CutSection[] {
    if (choice === 'none' || choice === 'selection') return []
    return cutScope(sectionCache.value ?? [], choice, {
      current: options.currentSectionIndex(),
      readThrough: options.readThrough(),
      visited: new Set(options.visitedSections() ?? []),
    })
  }

  // Pricing a scope needs the book's text — the menu's scope, and the ones the
  // openings would use — so it is fetched as soon as the panel is open.
  watch(
    () => options.open.value,
    (isOpen) => {
      if (isOpen) void ensureSections().catch(() => {})
    },
    { immediate: true },
  )

  /** What a send with this scope would weigh and cost, before it is made. */
  function estimateFor(
    choice: ContextChoice,
    question: string,
    replyTokens: number = TYPICAL_REPLY_TOKENS,
    withHistory = true,
  ): ScopeEstimate {
    const referenceTokens: number[] = []
    const selection = options.selection()
    if (selection) referenceTokens.push(estimateTokens(selection))
    const extra = options.extraReferenceTokens?.(choice) ?? 0
    if (extra > 0) referenceTokens.push(extra)
    for (const section of chosenSections(choice)) {
      referenceTokens.push(
        section.partial
          ? estimateTokens(section.text)
          : (sectionTokens.value.get(section.index) ?? estimateTokens(section.text)),
      )
    }
    const model = options.model.value
    return estimateScope({
      referenceTokens,
      conversationTokens: estimateTokens(question) + (withHistory ? historyTokens.value : 0),
      budgetTokens: contextBudget(),
      replyTokens,
      maxReplyTokens: RESERVED_COMPLETION_TOKENS,
      pricing:
        model && model.promptPrice !== null && model.completionPrice !== null
          ? { promptPrice: model.promptPrice, completionPrice: model.completionPrice }
          : null,
    })
  }

  return {
    contextBudget,
    spoilersAllowed,
    sectionCache,
    sentHistory,
    historyTokens,
    unreadable,
    bookTextMissing,
    ensureSections,
    chosenSections,
    estimateFor,
  }
}
