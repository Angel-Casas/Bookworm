/**
 * The reader's marks, drawn over an EPUB as washes in epub.js's annotation
 * layer — kept in step with the saved list, redrawn when the page turns to
 * night (a wash multiplies on paper, screens on coal), and a click on one
 * reported with where it is on screen. Moved out of EpubReader (ARC, §D).
 */
import { watch, type Ref } from 'vue'
import type { Rendition } from 'epubjs'
import { DEFAULT_HIGHLIGHT_HEX, deepenInk } from '@/lib/highlight'
import { isAnnotated } from '@/lib/annotate'
import type { Annotation } from '@/lib/types'
import { annotationLayer } from '@/services/epubInternals'

export interface EpubHighlightOptions {
  rendition: () => Rendition | null
  /** The reading pane: what "on screen" means for a wash that runs onto the next page. */
  container: Ref<HTMLElement | null>
  highlights: () => readonly Annotation[] | undefined
  dark: () => boolean
  onClick: (id: string, x: number, y: number) => void
}

/** How recent a mark must be to settle in as it is drawn. */
const FRESH_MS = 4000

export function useEpubHighlights(options: EpubHighlightOptions): {
  syncHighlights: () => void
  reapplyHighlights: () => void
} {
  /** Marks already drawn once: a redraw (a new page, the night theme) does not settle them again. */
  const settled = new Set<string>()
  const appliedHighlights = new Map<string, { cfi: string; color: string; annotated: boolean }>()

  /** Clicking a wash opens the editor. The marks pane proxies iframe clicks
   *  onto its marks with a CLONED event that loses clientX/Y (Object.assign
   *  over an Event copies no coordinates), so the event is useless for
   *  placement. The mark element itself lives in the MAIN document though, so
   *  its bounding rect gives honest viewport coordinates: anchor at the wash's
   *  top center. */
  function onMarkClick(id: string, event: Event): void {
    const target = event.target as Element | null
    const mark = target?.closest('.bw-hl') ?? target
    // A wash that flows onto the next page has line rects laid out in columns
    // PAST the reading pane — hidden by the container's overflow clipping, not
    // by the viewport, so they can still overlap the window. Anchor to the
    // topmost line rect inside the CONTAINER's box, the real visible area.
    const bounds = options.container.value?.getBoundingClientRect()
    let best: DOMRect | null = null
    for (const line of mark?.querySelectorAll('rect') ?? []) {
      const rect = line.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      const visible = bounds
        ? rect.right > bounds.left + 1 &&
          rect.left < bounds.right - 1 &&
          rect.bottom > bounds.top + 1 &&
          rect.top < bounds.bottom - 1
        : rect.right > 0 &&
          rect.left < window.innerWidth &&
          rect.bottom > 0 &&
          rect.top < window.innerHeight
      if (visible && (!best || rect.top < best.top)) best = rect
    }
    if (best) {
      options.onClick(id, best.left + best.width / 2, best.top)
      return
    }
    // Fallback: center of the reading pane.
    const frame = options.container.value?.getBoundingClientRect()
    options.onClick(id, (frame?.left ?? 0) + (frame?.width ?? 600) / 2, (frame?.top ?? 0) + 160)
  }

  /** Mirror the saved highlights into epub.js's SVG annotation layer. */
  function syncHighlights(): void {
    const rendition = options.rendition()
    if (!rendition) return
    const layer = annotationLayer(rendition)
    // Multiply sinks pastels into a light page; on the night page it would just
    // vanish, so there the wash screen-blends (and fades a little) instead.
    // On the cream paper (DES-06) the paler inks read faintly at 0.45 — mint,
    // sky, rose and lavender came to ΔE ≈ 10 against the page — so the light
    // page takes 0.55 (≈ 12–13; butter ≈ 22). The night page is ≈ 28 at 0.3.
    const dark = options.dark()
    const wanted = new Map((options.highlights() ?? []).map((item) => [item.id, item]))
    for (const [id, applied] of appliedHighlights) {
      const want = wanted.get(id)
      // Gone, or recolored: redraw from scratch.
      if (
        want &&
        (want.color ?? DEFAULT_HIGHLIGHT_HEX) === applied.color &&
        isAnnotated(want) === applied.annotated
      )
        continue
      try {
        layer.remove(applied.cfi, 'highlight')
      } catch {
        // A view that never rendered this range has nothing to remove.
      }
      appliedHighlights.delete(id)
    }
    for (const [id, item] of wanted) {
      if (appliedHighlights.has(id)) continue
      const color = item.color ?? DEFAULT_HIGHLIGHT_HEX
      const annotated = isAnnotated(item)
      try {
        // A mark made a moment ago settles in (DES-23); older ones just appear.
        const fresh = Date.now() - item.createdAt < FRESH_MS && !settled.has(id)
        settled.add(id)
        // An attribute, not a second class: marks-pane adds the class with
        // classList.add, which refuses a name with a space in it.
        layer.highlight(item.position, {}, (event: Event) => onMarkClick(id, event), 'bw-hl', {
          ...(fresh ? { 'data-fresh': '' } : {}),
          fill: color,
          'fill-opacity': dark ? '0.3' : '0.55',
          'mix-blend-mode': dark ? 'screen' : 'multiply',
          cursor: 'pointer',
          // Something written on it: each line's wash gets a dashed edge in
          // its own ink, deepened — the epub's version of the PDF's underline.
          ...(annotated
            ? {
                stroke: deepenInk(color, dark ? 0.1 : 0.5),
                'stroke-width': '1',
                'stroke-dasharray': '3 2',
              }
            : {}),
        })
        appliedHighlights.set(id, { cfi: item.position, color, annotated })
      } catch (cause) {
        console.warn('[bookworm] could not draw highlight', cause)
      }
    }
  }

  /** Redraw every wash with the blend mode the current page theme needs. */
  function reapplyHighlights(): void {
    const rendition = options.rendition()
    if (!rendition) return
    const layer = annotationLayer(rendition)
    for (const [id, applied] of appliedHighlights) {
      try {
        layer.remove(applied.cfi, 'highlight')
      } catch {
        // Nothing rendered for this range yet.
      }
      appliedHighlights.delete(id)
    }
    syncHighlights()
  }

  watch(options.highlights, syncHighlights, { deep: true })

  return { syncHighlights, reapplyHighlights }
}
