/**
 * Handwriting on PDF pages (ADR-054): the strokes, page by page, persisted
 * in IndexedDB; the pen the reader holds; and the undo history, which lives
 * as long as the reading session does.
 */
import { computed, ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import {
  applyInkOp,
  DEFAULT_PEN,
  DEFAULT_WIDTH,
  INK_PENS,
  INK_WIDTHS,
  inkCardId,
  inkId,
  undoInkOp,
  type InkOp,
  type InkPage,
  type InkStroke,
  type InkWhere,
  type InkWidthId,
} from '@/lib/ink'
import { listInkForBook, putInkPage } from '@/services/db'

const PEN_KEY = 'bookworm.pen.v1'
const WIDTH_KEY = 'bookworm.penWidth.v1'

export type InkTool = 'pen' | 'eraser'

function readPen(): string {
  try {
    const raw = localStorage.getItem(PEN_KEY)
    return INK_PENS.some((pen) => pen.hex === raw) ? (raw as string) : DEFAULT_PEN
  } catch {
    return DEFAULT_PEN
  }
}

function readWidth(): InkWidthId {
  try {
    const raw = localStorage.getItem(WIDTH_KEY)
    return raw !== null && raw in INK_WIDTHS ? (raw as InkWidthId) : DEFAULT_WIDTH
  } catch {
    return DEFAULT_WIDTH
  }
}

interface History {
  done: InkOp[]
  undone: InkOp[]
}

export const useInkStore = defineStore('ink', () => {
  /** Every page drawn on, by inkPageId. */
  const pages = ref<Record<string, InkPage>>({})
  const loadedBooks = new Set<string>()
  /** Undo history per page, by inkPageId — not kept past the session. */
  const history = ref<Record<string, History>>({})

  /** Is the reader drawing (rather than reading) right now? */
  const drawing = ref(false)
  const tool = ref<InkTool>('pen')
  const pen = ref(readPen())
  const widthId = ref<InkWidthId>(readWidth())
  const width = computed(() => INK_WIDTHS[widthId.value])
  /**
   * A pen has touched the page this session. From then on a finger on the
   * page is a palm, or a hand turning pages — not drawing.
   */
  const penSeen = ref(false)

  async function load(bookId: string): Promise<void> {
    if (loadedBooks.has(bookId)) return
    loadedBooks.add(bookId)
    const stored = await listInkForBook(bookId).catch((cause: unknown) => {
      console.warn('[bookworm] could not read ink', cause)
      return [] as InkPage[]
    })
    const next = { ...pages.value }
    for (const page of stored) next[page.id] = page
    pages.value = next
  }

  function strokesFor(where: InkWhere): InkStroke[] {
    return pages.value[inkId(where)]?.strokes ?? []
  }

  function canUndo(where: InkWhere): boolean {
    return (history.value[inkId(where)]?.done.length ?? 0) > 0
  }

  function canRedo(where: InkWhere): boolean {
    return (history.value[inkId(where)]?.undone.length ?? 0) > 0
  }

  async function write(where: InkWhere, strokes: InkStroke[]): Promise<void> {
    const id = inkId(where)
    // A plain copy: IndexedDB cannot store a reactive proxy (LESSONS 2026-09-01).
    const record: InkPage = JSON.parse(
      JSON.stringify({
        id,
        bookId: where.bookId,
        page: 'card' in where ? 0 : where.page,
        ...('card' in where ? { card: where.card } : {}),
        strokes,
        updatedAt: Date.now(),
      }),
    )
    const next = { ...pages.value }
    if (strokes.length === 0) delete next[id]
    else next[id] = record
    pages.value = next
    try {
      await putInkPage(record)
    } catch (cause) {
      console.warn('[bookworm] could not save ink', cause)
    }
  }

  function remember(id: string, op: InkOp): void {
    const past = history.value[id] ?? { done: [], undone: [] }
    history.value = { ...history.value, [id]: { done: [...past.done, op], undone: [] } }
  }

  async function perform(where: InkWhere, op: InkOp): Promise<void> {
    if (op.kind === 'erase' && op.strokes.length === 0) return
    remember(inkId(where), op)
    await write(where, applyInkOp(strokesFor(where), op))
  }

  function addStroke(where: InkWhere, stroke: InkStroke): Promise<void> {
    return perform(where, { kind: 'add', stroke })
  }

  function erase(where: InkWhere, ids: ReadonlySet<string>): Promise<void> {
    const strokes = strokesFor(where).filter((stroke) => ids.has(stroke.id))
    return perform(where, { kind: 'erase', strokes })
  }

  async function undo(where: InkWhere): Promise<void> {
    const id = inkId(where)
    const past = history.value[id]
    const op = past?.done.at(-1)
    if (!past || !op) return
    history.value = {
      ...history.value,
      [id]: { done: past.done.slice(0, -1), undone: [...past.undone, op] },
    }
    await write(where, undoInkOp(strokesFor(where), op))
  }

  async function redo(where: InkWhere): Promise<void> {
    const id = inkId(where)
    const past = history.value[id]
    const op = past?.undone.at(-1)
    if (!past || !op) return
    history.value = {
      ...history.value,
      [id]: { done: [...past.done, op], undone: past.undone.slice(0, -1) },
    }
    await write(where, applyInkOp(strokesFor(where), op))
  }

  /** Is anything drawn on this annotation's card? */
  function hasCard(bookId: string, card: string): boolean {
    return (pages.value[inkCardId(bookId, card)]?.strokes.length ?? 0) > 0
  }

  /** Rub out an annotation's card, history and all (the annotation went, or
   *  its drawing was deleted with it). */
  async function clearCard(bookId: string, card: string): Promise<void> {
    const id = inkCardId(bookId, card)
    const rest = { ...history.value }
    delete rest[id]
    history.value = rest
    // Written even when this session never loaded it: the record may still be stored.
    await write({ bookId, card }, [])
  }

  function setPen(hex: string): void {
    pen.value = hex
    tool.value = 'pen'
    try {
      localStorage.setItem(PEN_KEY, hex)
    } catch {
      // Private mode: the pen is remembered for this visit only.
    }
  }

  function setWidth(id: InkWidthId): void {
    widthId.value = id
    tool.value = 'pen'
    try {
      localStorage.setItem(WIDTH_KEY, id)
    } catch {
      // As above.
    }
  }

  function startDrawing(): void {
    drawing.value = true
  }

  function stopDrawing(): void {
    drawing.value = false
  }

  return {
    pages,
    drawing,
    tool,
    pen,
    widthId,
    width,
    penSeen,
    load,
    strokesFor,
    canUndo,
    canRedo,
    addStroke,
    erase,
    undo,
    redo,
    hasCard,
    clearCard,
    setPen,
    setWidth,
    startDrawing,
    stopDrawing,
  }
})

if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useInkStore, import.meta.hot))
