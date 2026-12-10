/** Bookmarks, highlights, kept answers and annotations per book, persisted in IndexedDB. */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { generateId } from '@/lib/id'
import { cleanComment } from '@/lib/annotate'
import { useInkStore } from '@/stores/ink'
import { addAnnotation, deleteAnnotation, listAnnotationsForBook } from '@/services/db'
import type { Annotation, AnnotationType } from '@/lib/types'

export const useAnnotationsStore = defineStore('annotations', () => {
  const byBook = ref<Record<string, Annotation[]>>({})
  /** The last annotation the reader deleted — lets the UI tell a removal
   *  apart from a mark simply falling off the visible page. */
  const lastRemovedId = ref<string | null>(null)
  const loadedBooks = new Set<string>()

  function annotationsFor(bookId: string): Annotation[] {
    return byBook.value[bookId] ?? []
  }

  async function load(bookId: string): Promise<void> {
    if (loadedBooks.has(bookId)) return
    loadedBooks.add(bookId)
    const annotations = await listAnnotationsForBook(bookId).catch(() => [])
    byBook.value = {
      ...byBook.value,
      [bookId]: annotations.sort((a, b) => a.createdAt - b.createdAt),
    }
  }

  async function add(
    bookId: string,
    type: AnnotationType,
    position: string,
    label: string,
    text: string | null,
    color: string | null = null,
    extra: Pick<Annotation, 'quiz' | 'comment' | 'sketch'> & { id?: string } = {},
  ): Promise<string | null> {
    // One bookmark per position: adding where one exists is a no-op (the UI
    // offers a toggle instead).
    if (type === 'bookmark' && findBookmark(bookId, position)) return null
    const comment = cleanComment(extra.comment)
    // An annotation IS what was written or drawn: with neither there is nothing to keep.
    if (type === 'annotation' && comment === null && !extra.sketch) return null
    const annotation: Annotation = {
      // A card drawn before its annotation existed was kept under this id.
      id: extra.id ?? generateId(),
      bookId,
      type,
      position,
      label,
      text,
      color,
      // A plain copy: what is kept comes out of reactive state, and IndexedDB
      // cannot store a proxy.
      ...(extra.quiz ? { quiz: JSON.parse(JSON.stringify(extra.quiz)) } : {}),
      ...(comment !== null ? { comment } : {}),
      ...(extra.sketch ? { sketch: true } : {}),
      createdAt: Date.now(),
    }
    await addAnnotation(annotation)
    byBook.value = { ...byBook.value, [bookId]: [...annotationsFor(bookId), annotation] }
    return annotation.id
  }

  function findBookmark(bookId: string, position: string): Annotation | null {
    return (
      annotationsFor(bookId).find(
        (annotation) => annotation.type === 'bookmark' && annotation.position === position,
      ) ?? null
    )
  }

  /** Change a saved highlight's wash color in place. */
  async function recolor(bookId: string, id: string, color: string): Promise<void> {
    const target = annotationsFor(bookId).find((annotation) => annotation.id === id)
    if (!target || target.color === color) return
    const updated: Annotation = { ...target, color }
    // addAnnotation is an IndexedDB put: same key overwrites.
    await addAnnotation(updated)
    byBook.value = {
      ...byBook.value,
      [bookId]: annotationsFor(bookId).map((annotation) =>
        annotation.id === id ? updated : annotation,
      ),
    }
  }

  /**
   * Write, rewrite or rub out what the reader wrote (and whether they drew)
   * on a mark. Rubbing out an annotation removes it — it was nothing but its
   * words and its drawing — while a highlight keeps its wash and simply loses
   * them. `sketch` left out keeps the mark's as it is.
   */
  async function annotate(
    bookId: string,
    id: string,
    raw: string | null,
    sketch?: boolean,
  ): Promise<void> {
    const target = annotationsFor(bookId).find((annotation) => annotation.id === id)
    if (!target) return
    const comment = cleanComment(raw)
    const drawn = sketch ?? target.sketch === true
    if (comment === null && !drawn && target.type === 'annotation') {
      await remove(bookId, id)
      return
    }
    if ((target.comment ?? null) === comment && (target.sketch === true) === drawn) return
    const updated: Annotation = { ...target, comment }
    if (comment === null) delete updated.comment
    if (drawn) updated.sketch = true
    else delete updated.sketch
    await addAnnotation(updated)
    byBook.value = {
      ...byBook.value,
      [bookId]: annotationsFor(bookId).map((annotation) =>
        annotation.id === id ? updated : annotation,
      ),
    }
  }

  async function remove(bookId: string, id: string): Promise<void> {
    await deleteAnnotation(id)
    // A drawing on it goes with it (ADR-055).
    await useInkStore().clearCard(bookId, id)
    // Set BEFORE the list changes: watchers on "is there a mark here?" fire
    // the moment it does, and they need to know whether the mark went away
    // because the reader took it off or because the page moved on.
    lastRemovedId.value = id
    byBook.value = {
      ...byBook.value,
      [bookId]: annotationsFor(bookId).filter((annotation) => annotation.id !== id),
    }
  }

  return {
    byBook,
    lastRemovedId,
    annotationsFor,
    findBookmark,
    load,
    add,
    recolor,
    annotate,
    remove,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useAnnotationsStore, import.meta.hot))
