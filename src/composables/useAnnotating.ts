/**
 * The reader writing — and drawing — in the book (ADR-053, ADR-055).
 *
 * Three ways in, one sheet. A passage just chosen becomes a highlight that
 * carries what was written; a highlight already there gains, changes or loses
 * its comment; a page with no passage chosen gets an annotation of its own
 * (one per place, like a bookmark — pressing the button again rereads it).
 * Any of them can carry an ink card: a drawing kept under the mark's id.
 *
 * The sheet lives in the reader's side slot; this decides what it is editing
 * and what saving it means. ReaderView owns the slot and the selection, and
 * hands those in.
 */
import { computed, ref, type ComputedRef } from 'vue'
import { cleanComment } from '@/lib/annotate'
import { generateId } from '@/lib/id'
import type { InkWhere } from '@/lib/ink'
import { useAnnotationsStore } from '@/stores/annotations'
import { useInkStore } from '@/stores/ink'

export type AnnotatingTarget =
  | { kind: 'passage'; text: string; position: string; color: string }
  | { kind: 'mark'; id: string }
  | { kind: 'page'; position: string; label: string }

/** A target with the id its card is drawn under: the mark's own, or — for a
 *  mark not made yet — the id it will be made with. */
type Current = AnnotatingTarget & { card: string }

/** Where the sheet goes back to when it is done. */
export type AnnotatingReturn = 'annotations' | null

export interface AnnotationSheetProps {
  /** Remounts the sheet when what it edits changes, so a draft never leaks. */
  key: string
  quote: string | null
  place: string
  initial: string
  canDelete: boolean
  /** The ink card for this annotation. */
  where: InkWhere
  /** Open on the drawing: the mark was drawn on and nothing was written. */
  startDrawing: boolean
}

export interface AnnotatingOptions {
  bookId: () => string | null
  /** Put the sheet in the side slot. */
  show: () => void
  /** Take it away again, back to where it was opened from. */
  hide: (returnTo: AnnotatingReturn) => void
  /** "Page 12" for a PDF position; '' where a place cannot be said plainly. */
  placeOf: (position: string) => string
  /** A passage was annotated: let go of the selection, as marking it does. */
  afterPassage: () => void
}

export interface Annotating {
  target: ComputedRef<AnnotatingTarget | null>
  sheet: ComputedRef<AnnotationSheetProps | null>
  start: (target: AnnotatingTarget, returnTo?: AnnotatingReturn) => void
  save: (text: string) => Promise<void>
  remove: () => Promise<void>
  cancel: () => Promise<void>
  /** Forget the target without touching the slot (another panel took it). */
  reset: () => void
}

export function useAnnotating(options: AnnotatingOptions): Annotating {
  const annotations = useAnnotationsStore()
  const ink = useInkStore()
  const current = ref<Current | null>(null)
  let returnTo: AnnotatingReturn = null

  const mark = computed(() => {
    const target = current.value
    const bookId = options.bookId()
    if (target?.kind !== 'mark' || !bookId) return null
    return annotations.annotationsFor(bookId).find((item) => item.id === target.id) ?? null
  })

  const sheet = computed<AnnotationSheetProps | null>(() => {
    const target = current.value
    const bookId = options.bookId()
    if (!target || !bookId) return null
    const where = { bookId, card: target.card }
    if (target.kind === 'passage') {
      return {
        key: target.card,
        quote: target.text,
        place: options.placeOf(target.position),
        initial: '',
        canDelete: false,
        where,
        startDrawing: false,
      }
    }
    if (target.kind === 'page') {
      return {
        key: target.card,
        quote: null,
        place: target.label,
        initial: '',
        canDelete: false,
        where,
        startDrawing: false,
      }
    }
    const item = mark.value
    if (!item) return null
    const written = cleanComment(item.comment) !== null
    return {
      key: item.id,
      quote: item.type === 'highlight' ? item.text : null,
      place: item.type === 'highlight' ? options.placeOf(item.position) : item.label,
      initial: item.comment ?? '',
      canDelete: written || item.sketch === true,
      where,
      startDrawing: !written && item.sketch === true,
    }
  })

  function start(target: AnnotatingTarget, from: AnnotatingReturn = null): void {
    // Drawing on a PDF page and drawing on a card are not both at once.
    ink.stopDrawing()
    current.value = { ...target, card: target.kind === 'mark' ? target.id : generateId() }
    returnTo = from
    options.show()
  }

  function finish(): void {
    current.value = null
    options.hide(returnTo)
    returnTo = null
  }

  /** A mark not made yet leaves no drawing behind when it is not made. */
  async function discardUnmade(target: Current | null): Promise<void> {
    const bookId = options.bookId()
    if (target && target.kind !== 'mark' && bookId) await ink.clearCard(bookId, target.card)
  }

  async function save(text: string): Promise<void> {
    const target = current.value
    const bookId = options.bookId()
    if (!target || !bookId) return
    const comment = cleanComment(text)
    const sketch = ink.hasCard(bookId, target.card)
    const extra = { comment, sketch, id: target.card }
    if (target.kind === 'passage') {
      // Nothing written or drawn: nothing was asked for — not even the highlight.
      if (comment !== null || sketch) {
        const label = target.text.length > 48 ? `${target.text.slice(0, 48)}…` : target.text
        await annotations.add(
          bookId,
          'highlight',
          target.position,
          label,
          target.text,
          target.color,
          extra,
        )
        options.afterPassage()
      }
    } else if (target.kind === 'page') {
      if (comment !== null || sketch) {
        await annotations.add(
          bookId,
          'annotation',
          target.position,
          target.label,
          null,
          null,
          extra,
        )
      }
    } else {
      await annotations.annotate(bookId, target.id, comment, sketch)
    }
    finish()
  }

  /** Delete what was written and drawn. An annotation goes; a highlight stays. */
  async function remove(): Promise<void> {
    const target = current.value
    const bookId = options.bookId()
    if (target?.kind === 'mark' && bookId) {
      await ink.clearCard(bookId, target.id)
      await annotations.annotate(bookId, target.id, null, false)
    }
    finish()
  }

  /**
   * Putting the sheet away unsaved. Words not saved are dropped. A drawing is
   * kept as it is drawn (it has its own undo), so a mark that already exists
   * is told whether it still carries one — and an unmade mark's drawing goes.
   */
  async function settle(target: Current | null): Promise<void> {
    const bookId = options.bookId()
    if (target?.kind === 'mark' && bookId) {
      const item = annotations.annotationsFor(bookId).find((entry) => entry.id === target.id)
      await annotations.annotate(
        bookId,
        target.id,
        item?.comment ?? null,
        ink.hasCard(bookId, target.id),
      )
    } else {
      await discardUnmade(target)
    }
  }

  async function cancel(): Promise<void> {
    await settle(current.value)
    finish()
  }

  function reset(): void {
    void settle(current.value)
    current.value = null
    returnTo = null
  }

  return {
    target: computed(() => current.value),
    sheet,
    start,
    save,
    remove,
    cancel,
    reset,
  }
}
