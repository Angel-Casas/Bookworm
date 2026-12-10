<script setup lang="ts">
import { suppressMultiClickSelection } from '@/lib/tapZone'
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isTextEntryTarget } from '@/lib/keyboard'
import { isShortcutKey } from '@/lib/shortcuts'
import { LOCATION_CHARS, pageFromLocation } from '@/lib/pagination'
import { getBookLocations, saveBookLocations } from '@/services/db'
import type { Annotation } from '@/lib/types'
import { useI18n } from '@/i18n'
import { flattenToc, tocPath, type TocEntry } from '@/lib/toc'
import { tocLabelFor } from '@/lib/sectionLabel'
import type { SourceDetails } from '@/lib/cite'
import { normalizeWhitespace } from '@/lib/text'
import { pageCss } from '@/lib/pageStyle'
import { readingSerifFaces } from '@/services/readingFonts'
import type { ReadThrough } from '@/lib/scopeCut'
import TocMenu from '@/components/reader/TocMenu.vue'
import PagerButton from '@/components/reader/PagerButton.vue'
import type { Book, Rendition } from 'epubjs'
import { managerWithoutUnload } from '@/services/epubManager'
import { blockTextAround, dressPage, tuckParked } from '@/services/epubPage'
import { useEpubHighlights } from '@/composables/useEpubHighlights'
import { useEpubSpeech } from '@/composables/useEpubSpeech'
import { rangeForQuote } from '@/services/passageRange'
import {
  bookDirection,
  contentsOf,
  shownLocation,
  locationsOf,
  resizeRendition,
  searchableSection,
  setFlow,
  setSpread,
  type SectionContents,
} from '@/services/epubInternals'

const props = defineProps<{
  bookId: string
  blob: Blob
  initialPosition: string | null
  highlights?: readonly Annotation[]
  pageTheme?: 'light' | 'dark'
  /** Body text scale, percent (100 = the book's own size). */
  fontSize?: number
  fontFamily?: 'book' | 'serif' | 'sans'
  /** One page at a time, or a two-page spread where the pane allows it. */
  spread?: 'single' | 'double'
  /** Pages you turn, or one continuous strip you scroll. */
  flow?: 'paged' | 'scroll'
}>()
const emit = defineEmits<{
  positionChange: [position: string]
  /** The reader moved the page themselves — a turn or a jump — not the
   *  voice reading aloud, which turns pages too (FEAT-10). */
  turned: []
  selection: [text: string, position: string, context: string]
  sectionChange: [index: number]
  highlightClick: [id: string, x: number, y: number]
  /** A plain tap/click on the page; fraction is 0..1 across the visible pane. */
  pageTap: [fraction: number]
  swipe: [direction: 'left' | 'right']
  /** CFI span of what's on screen — how the view knows which marks are here. */
  rangeChange: [start: string, end: string]
  /** Synthetic page counter; total is 0 until the pagination is ready. */
  pageMetrics: [current: number, total: number]
  /** How far into its section the page on screen reaches (lib/scopeCut). */
  readThrough: [place: ReadThrough]
}>()

const { t } = useI18n()

const container = ref<HTMLDivElement | null>(null)
const ready = ref(false)
const error = ref<string | null>(null)
const toc = ref<TocEntry[]>([])
/** Href of the section on screen, so the contents can mark where you are. */
const currentHref = ref<string | null>(null)

let book: Book | null = null
let rendition: Rendition | null = null
/** epub.js's CFI comparator, once it has loaded. */
let CfiCtor: (new () => { compare: (a: string, b: string) => number }) | null = null
/** Reading aloud: the sentences of the page on screen (FEAT-10). */
const speech = useEpubSpeech(
  () => rendition,
  () => book,
  () => CfiCtor,
)

/**
 * An EPUB has no pages, so epub.js invents them by walking every section's
 * text — seconds of work on a long book. It runs OFF the critical path (the
 * reader is already readable) and its result is cached, so this is paid once
 * per book rather than once per open.
 */
let paginated = false
/** Last relocation, so the counter can fill in the moment pages exist. */
let lastCfi: string | null = null

function reportPage(cfi: string): void {
  lastCfi = cfi
  if (!book || !paginated) return
  const locations = locationsOf(book)
  const total = locations.length()
  emit('pageMetrics', pageFromLocation(locations.locationFromCfi(cfi), total), total)
}

async function preparePagination(target: Book): Promise<void> {
  const locations = locationsOf(target)
  try {
    const cached = await getBookLocations(props.bookId, LOCATION_CHARS)
    if (cached !== undefined) {
      locations.load(cached)
    } else {
      await locations.generate(LOCATION_CHARS)
      await saveBookLocations({
        bookId: props.bookId,
        json: locations.save(),
        chars: LOCATION_CHARS,
      })
    }
  } catch {
    // A book we can't paginate still reads fine — the counter just stays away.
    return
  }
  if (book !== target) return // a different book was opened meanwhile
  paginated = true
  if (lastCfi !== null) reportPage(lastCfi)
}

/**
 * epub.js listens to WINDOW resizes, but focus mode (and layout shifts)
 * change only the CONTAINER — leaving the columns laid out for the old
 * width, so slivers of neighboring pages bleed in. Watch the container
 * itself and tell the rendition its honest new size.
 */
let resizeObserver: ResizeObserver | null = null
let lastPaneWidth = 0
let lastPaneHeight = 0

/* ————— a re-fit that keeps the reader's place (2026-11-23) —————
 * Opening, closing, docking or dragging the assistant, and focus mode, change
 * the pane's size — and the reader's width ANIMATES as the assistant docks.
 * Re-fitting at once laid the book out for a width that was still moving
 * (columns spilling off the edge), and epub.js, part-way through, reported a
 * position from the half-laid page and went back to it: each open and close
 * of the assistant cost the reader a page or a chapter, behind a flash of
 * the wrong page. Now: the text is veiled (the paper stays), the re-fit waits
 * for the pane to hold still, is done once, returns to the place the reader
 * CHOSE, and the text comes back. Relocations in between are not reported.
 */
const veiled = ref(false)
/** epub.js is laying two pages side by side right now. */
const spreading = ref(false)
/** The book's own direction of reading (its spine's page-progression-
 *  direction): a right-to-left book turns forward to the left, whatever
 *  language the app is in. */
const bookDir = ref<'ltr' | 'rtl'>('ltr')
const uiDir = (): string => document.documentElement.dir || 'ltr'
/** The place the reader chose: set by their own turns and jumps (and by
 *  scrolling), never by a re-fit landing — so open/close/open cannot drift. */
let anchor: string | null = null
let holdAnchor = false
let refitting = false
let settleFrame = 0
let openingResize = 0

function refit(): void {
  const pane = container.value
  if (!pane || !rendition) return
  const unchanged =
    Math.abs(pane.clientWidth - lastPaneWidth) < 2 &&
    Math.abs(pane.clientHeight - lastPaneHeight) < 2
  if (unchanged && !refitting) return
  // Still opening — no place of the reader's yet (the restore is under way,
  // and its relocations are how it finds the page): fit the old way, after
  // the size has rested 140 ms (a resize in the middle of epub.js's first
  // display breaks it), hiding nothing and ignoring nothing.
  if (anchor === null && !refitting) {
    window.clearTimeout(openingResize)
    openingResize = window.setTimeout(() => {
      const now = container.value
      if (!now || !rendition) return
      lastPaneWidth = now.clientWidth
      lastPaneHeight = now.clientHeight
      try {
        resizeRendition(rendition, lastPaneWidth, lastPaneHeight)
      } catch (cause) {
        console.warn('[bookworm] epub resize failed', cause)
      }
    }, 140)
    return
  }
  if (!refitting) {
    refitting = true
    veiled.value = true
  }
  // Wait for the pane to hold still for three frames (an animated width has
  // settled), or 700 ms at most, then fit once.
  // A real re-fit supersedes a pending opening one.
  cancelAnimationFrame(settleFrame)
  window.clearTimeout(openingResize)
  let width = -1
  let height = -1
  let still = 0
  const began = performance.now()
  const look = (): void => {
    const w = pane.clientWidth
    const h = pane.clientHeight
    still = Math.abs(w - width) < 1 && Math.abs(h - height) < 1 ? still + 1 : 0
    width = w
    height = h
    if (still >= 3 || performance.now() - began > 700) void finishRefit()
    else settleFrame = requestAnimationFrame(look)
  }
  settleFrame = requestAnimationFrame(look)
}

/**
 * epub.js's display(cfi) picks the page by where the target sits; when the
 * reader's place is the very first text of a page it can sit a hair before
 * that page's edge, and the spread BEFORE it comes up (probe-dock, at a
 * 770 px page: paragraph 68 → 24). Checked against what is actually shown,
 * one turn puts it right.
 */
async function landOnAnchor(target: string): Promise<void> {
  const frame = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => done()))
  for (let turn = 0; turn < 2; turn++) {
    // What is shown is known once the page has been laid out and reported.
    await frame()
    await frame()
    if (!rendition || !CfiCtor) return
    const shown = shownLocation(rendition)
    const start = shown?.start?.cfi
    const end = shown?.end?.cfi
    if (!start || !end) return
    try {
      const cfi = new CfiCtor()
      if (cfi.compare(target, end) > 0) await rendition.next()
      else if (cfi.compare(target, start) < 0) await rendition.prev()
      else return
    } catch {
      // An href, or a CFI from another section: leave the page as it is.
      return
    }
  }
}

async function finishRefit(): Promise<void> {
  const pane = container.value
  if (!pane || !rendition) {
    refitting = false
    veiled.value = false
    return
  }
  lastPaneWidth = pane.clientWidth
  lastPaneHeight = pane.clientHeight
  try {
    resizeRendition(rendition, lastPaneWidth, lastPaneHeight)
  } catch (cause) {
    console.warn('[bookworm] epub resize failed', cause)
  }
  // Back to the reader's own place. Its landing IS reported (it is where they
  // now are) but does not become the anchor: that stays what they chose.
  refitting = false
  holdAnchor = true
  if (anchor) {
    await rendition.display(anchor).catch(() => undefined)
    await landOnAnchor(anchor)
  }
  requestAnimationFrame(() => {
    veiled.value = false
  })
}

/** Fallback for resizes nobody announces (window drags, panel shifts). */
function watchPaneSize(): void {
  if (!container.value || typeof ResizeObserver === 'undefined') return
  lastPaneWidth = container.value.clientWidth
  lastPaneHeight = container.value.clientHeight
  // refit() waits for the size to settle itself, so no debounce here.
  resizeObserver = new ResizeObserver(() => refit())
  resizeObserver.observe(container.value)
}

// The saved marks, drawn as washes over the text (composables/useEpubHighlights).
const { syncHighlights, reapplyHighlights } = useEpubHighlights({
  rendition: () => rendition,
  container,
  highlights: () => props.highlights,
  dark: () => props.pageTheme === 'dark',
  onClick: (id, x, y) => emit('highlightClick', id, x, y),
})

/** One injected style tag per view: the page, and the reader's type. */
function buildPageCss(): string {
  const font = props.fontFamily ?? 'serif'
  return pageCss({
    theme: props.pageTheme ?? 'light',
    font,
    sizePercent: props.fontSize ?? 100,
    serifFaces: font === 'serif' ? readingSerifFaces() : undefined,
  })
}

/** See services/epubPage: measured against the reading pane. */
function tuckParkedElements(contents: SectionContents): void {
  const pane = container.value
  if (pane) tuckParked(contents, { width: pane.clientWidth, height: pane.clientHeight })
}

/**
 * Where the page on screen ends, in characters into its section — counted in
 * the same text the assistant is sent (the body's, whitespace normalised; see
 * services/bookText), so "so far" can be cut exactly there.
 */
function measureReadThrough(end: { cfi?: string; index?: number } | undefined): void {
  if (!rendition || typeof end?.cfi !== 'string' || typeof end.index !== 'number') return
  const view = contentsOf(rendition).find((candidate) => candidate.sectionIndex === end.index)
  const body = view?.document?.body
  if (!view?.range || !body) return
  try {
    const point = view.range(end.cfi)
    const before = body.ownerDocument.createRange()
    before.setStart(body, 0)
    before.setEnd(point.endContainer, point.endOffset)
    emit('readThrough', {
      sectionIndex: end.index,
      chars: normalizeWhitespace(before.toString()).length,
    })
  } catch (error) {
    // Unmeasured, "so far" falls back to whole sections, as it always did.
    console.warn('[bookworm] could not measure how far the page reaches', error)
  }
}

function applyPageTheme(): void {
  if (!rendition) return
  const css = buildPageCss()
  for (const view of contentsOf(rendition)) {
    if (view.document) dressPage(view.document, css, props.pageTheme === 'dark')
  }
  reapplyHighlights()
}

watch(
  () => props.pageTheme,
  () => applyPageTheme(),
)

watch(
  () => [props.fontSize, props.fontFamily],
  () => {
    applyPageTheme()
    // The text reflowed under the washes and the current page boundary
    // moved; re-displaying the known position re-renders both correctly.
    const cfi = container.value?.dataset.currentCfi
    if (cfi) void rendition?.display(cfi)
  },
)

/**
 * epub.js's 'auto' gives two columns when the pane is wide enough and one when
 * it isn't — so 'double' is a ceiling rather than a demand, and a phone still
 * reads as a single page. 'none' forces one column at any width.
 */
function spreadMode(): 'none' | 'auto' {
  return props.spread === 'single' ? 'none' : 'auto'
}

/**
 * 'scrolled-doc' hands the whole section to the pane as one tall document and
 * lets the pane scroll it; 'paginated' cuts it into columns the width of the
 * pane. Everything else — locations, CFIs, the marks layer — is the same in
 * both, so the page counter and the highlights carry across unchanged.
 */
function flowMode(): 'scrolled-doc' | 'paginated' {
  return props.flow === 'scroll' ? 'scrolled-doc' : 'paginated'
}

const scrolling = (): boolean => props.flow === 'scroll'

/**
 * Where an iframe-space x falls across the visible pane, 0..1 — or null when
 * scrolling, which has no page edges and so no turning bands.
 */
function paneFraction(iframeX: number): number | null {
  if (scrolling()) return null
  const iframeRect = container.value?.querySelector('iframe')?.getBoundingClientRect()
  const paneRect = container.value?.getBoundingClientRect()
  if (!iframeRect || !paneRect || paneRect.width === 0) return null
  const fraction = (iframeRect.left + iframeX - paneRect.left) / paneRect.width
  return Math.min(Math.max(fraction, 0), 1)
}

/** The element the tap zones are measured across (for the first-open hint). */
function paneElement(): HTMLElement | null {
  return scrolling() ? null : (container.value ?? null)
}

watch(
  () => props.flow,
  async () => {
    if (!rendition) return
    setFlow(rendition, flowMode())
    // Same dance as the spread: the pane changes shape, so hand the rendition
    // its true size in the same tick, then say the place again — re-laying the
    // text out from columns into a strip loses it otherwise.
    await nextTick()
    refit()
    const cfi = container.value?.dataset.currentCfi
    if (cfi) void rendition.display(cfi)
  },
)

watch(
  () => props.spread,
  async () => {
    if (!rendition) return
    setSpread(rendition, spreadMode())
    // The single-page pane is narrower, so wait for that class to land and
    // hand the rendition its true new size in the same tick — the same
    // synchronous refit focus mode needed, for the same reason (LESSONS).
    await nextTick()
    refit()
    // Changing the column count re-paginates from scratch, which resize()
    // alone won't do — re-display the known CFI so the reader keeps their
    // place and the washes re-anchor to the new pages.
    const cfi = container.value?.dataset.currentCfi
    if (cfi) void rendition.display(cfi)
  },
)

function next(): void {
  holdAnchor = false
  emit('turned')
  void rendition?.next()
}

function previous(): void {
  holdAnchor = false
  emit('turned')
  void rendition?.prev()
}

function onKeydown(event: KeyboardEvent): void {
  // Arrows inside inputs/textareas (e.g. the chat composer) move the caret,
  // not the book.
  if (isTextEntryTarget(event.target)) return
  // Forward is the way the book reads: left, in a right-to-left book.
  const forward = bookDir.value === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const back = bookDir.value === 'rtl' ? 'ArrowRight' : 'ArrowLeft'
  if (event.key === forward) next()
  else if (event.key === back) previous()
  else if (
    (event.key === 'Escape' || isShortcutKey(event)) &&
    (event.target as Node | null)?.ownerDocument !== document
  ) {
    // A key pressed INSIDE the book's iframe never reaches the main document's
    // listeners (focus-mode exit, popover dismissal, the shortcuts) — forward it.
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: event.key,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
      }),
    )
  }
}

// Restore state: epub.js often lands one page BEFORE the requested CFI on the
// first display() after load (layout not settled), and that spurious position
// must never be persisted or every reload walks backwards one page (see
// Docs/LESSONS.md 2026-09-01). We ignore relocations while restoring, verify
// the landing page actually contains the target, and retry the display once.
let restoring = false
let restoreRetried = false
/**
 * A chapter the reader has just asked for, held until the book agrees it is
 * there. Opening a book and going straight to a chapter used to bounce back:
 * a display() resolves before the view has settled, so the opening relocation
 * arrives AFTER the jump and puts the reader back where they started. Waiting
 * on promises does not fix it — the fix is to notice the disagreement and say
 * it again, which is the same verify-and-retry the restore already does.
 */
let jumpHref: string | null = null
let jumpRetried = false
let jumpTimer = 0
const JUMP_WINDOW_MS = 2000

onMounted(async () => {
  if (!container.value) return
  try {
    const { default: ePub, EpubCFI } = await import('epubjs')
    CfiCtor = EpubCFI as unknown as typeof CfiCtor
    book = ePub(await props.blob.arrayBuffer())
    await book.ready
    bookDir.value = bookDirection(book)
    // Covers and title pages are often marked linear="no" in the spine, and
    // epub.js makes non-linear sections dead ends: their next()/prev() are
    // assigned as no-ops at load time, so the cover is unreachable by
    // keyboard and a trap after a TOC jump. Rewire every section to be
    // navigable in plain spine order, but remember where the book properly
    // starts (first linear section) so a fresh open still lands there
    // rather than on the cover.
    interface PatchableSpineItem {
      linear: boolean
      href: string
      next: () => PatchableSpineItem | undefined
      prev: () => PatchableSpineItem | undefined
    }
    const spineItems: PatchableSpineItem[] = []
    book.spine.each((item: PatchableSpineItem) => {
      spineItems.push(item)
    })
    let firstLinearHref: string | undefined
    spineItems.forEach((item, itemIndex) => {
      if (firstLinearHref === undefined && item.linear) firstLinearHref = item.href
      item.linear = true
      item.next = () => spineItems[itemIndex + 1]
      item.prev = () => spineItems[itemIndex - 1]
    })
    rendition = book.renderTo(container.value, {
      // epub.js's own manager, minus a window listener it never removes (PERF-01).
      manager: managerWithoutUnload(ePub as never) as never,
      width: '100%',
      height: '100%',
      allowScriptedContent: false,
      spread: spreadMode(),
      flow: flowMode(),
    })
    // Before anything else looks at a section's size: see tuckParkedElements.
    rendition.hooks.content.register((contents: SectionContents) => tuckParkedElements(contents))
    // Quick taps turn pages: no double-tap zoom (which also holds every tap
    // back ~300ms to see if a second one follows) and no grey tap flash.
    rendition.hooks.content.register((contents: SectionContents) => {
      const root = contents.document?.documentElement
      if (!root) return
      root.style.touchAction = 'manipulation'
      root.style.setProperty('-webkit-tap-highlight-color', 'transparent')
      // Clicking fast in a turning band is a run of page turns, not a
      // double/triple click asking for a word or a paragraph: hold back the
      // browser's multi-click selection there (lib/tapZone). Listened for
      // here, on the section's own document, because epub.js relays its
      // events from PASSIVE listeners, where preventDefault does nothing.
      contents.document.addEventListener('mousedown', (event: MouseEvent) => {
        if (suppressMultiClickSelection(paneFraction(event.clientX), event.detail)) {
          event.preventDefault()
        }
      })
    })
    // New section views arrive as bare documents; restyle each as it renders.
    rendition.on('rendered', () => applyPageTheme())
    // Two pages really side by side (a narrow window shows one, whatever
    // the setting): what the gutter and the two-page measure follow.
    // `divisor` is what epub.js actually lays out (2 = two columns); its
    // `spread` flag is only the setting.
    rendition.on('layout', (layout: { divisor?: number }) => {
      spreading.value = (layout?.divisor ?? 1) > 1
    })
    watchPaneSize()

    const target = props.initialPosition
    // The restore check below asks a CFI comparator whether we landed on the
    // right page — so it only applies to a CFI. A book opened AT something
    // (the shelf search sends a spine href) has no page to verify against, and
    // handing an href to EpubCFI throws.
    restoring = typeof target === 'string' && target.startsWith('epubcfi(')

    rendition.on(
      'relocated',
      (location: {
        start?: { cfi?: string; index?: number; href?: string }
        end?: { cfi?: string; index?: number }
      }) => {
        // Mid re-fit, the page is half laid out: nothing it says is a place.
        if (refitting) return
        const startCfi = location?.start?.cfi
        const endCfi = location?.end?.cfi
        const startHref = location?.start?.href
        if (typeof startHref === 'string') {
          currentHref.value = startHref
          // Landed somewhere other than the chapter just chosen: say it once
          // more. Once is enough — twice would be a fight, not a correction.
          if (jumpHref && tocPath(startHref) !== tocPath(jumpHref)) {
            if (!jumpRetried) {
              jumpRetried = true
              void rendition?.display(jumpHref)
              return
            }
          } else if (jumpHref) {
            jumpHref = null
          }
        }
        if (typeof location?.start?.index === 'number') emit('sectionChange', location.start.index)
        if (typeof startCfi !== 'string') return
        // Exposed for E2E tests and debugging.
        if (container.value) container.value.dataset.currentCfi = startCfi
        // Announced on every relocation — including during the restore, and
        // after a re-flow — so the view always knows the visible span.
        emit('rangeChange', startCfi, typeof endCfi === 'string' ? endCfi : startCfi)
        measureReadThrough(location?.end)
        // Before the restore branch: the counter should be honest about where
        // we are even on the landing page of a reopen.
        reportPage(startCfi)

        if (restoring && typeof target === 'string') {
          const comparator = new EpubCFI()
          const targetAfterPage =
            typeof endCfi === 'string' && comparator.compare(target, endCfi) > 0
          const targetBeforePage = comparator.compare(target, startCfi) < 0
          if ((targetAfterPage || targetBeforePage) && !restoreRetried) {
            restoreRetried = true
            void rendition?.display(target)
            return
          }
          restoring = false
          anchor = startCfi
          return
        }
        // The reader's own move (or a scroll) is their new place; a re-fit's
        // landing is not, or each re-fit would move the place a little.
        if (!holdAnchor || props.flow === 'scroll') anchor = startCfi
        emit('positionChange', startCfi)
      },
    )

    rendition.on('selected', (cfiRange: string, contents: { window: Window }) => {
      const selection = contents.window.getSelection()
      const text = selection?.toString() ?? ''
      if (text.trim().length === 0) return
      // No rect is lifted out of the iframe any more: the ink lives in the
      // toolbar, so nothing is positioned against the selected words. What
      // DOES come out is the paragraph the words were taken from, so a single
      // word can be looked up in the sentence it belongs to.
      emit('selection', text.trim(), cfiRange, blockTextAround(selection ?? null))
    })

    // Relayed from inside the iframe (epub.js passes the ORIGINAL event, so
    // its coords are trustworthy — unlike marks-pane clones, see LESSONS).
    // Coords are iframe-space; project into the visible pane for tap zones.
    let pointerDownX = 0
    let pointerDownY = 0
    rendition.on('mousedown', (event: MouseEvent) => {
      pointerDownX = event.clientX
      pointerDownY = event.clientY
    })
    rendition.on('click', (event: MouseEvent) => {
      // A press that traveled is a selection drag, not a tap — the browser
      // still fires click on the common ancestor after a drag.
      if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 8) return
      // A live selection inside the BOOK's document means the reader is
      // highlighting (the main document's selection stays empty for epubs).
      for (const view of rendition ? contentsOf(rendition) : []) {
        const selection = view.window?.getSelection?.()
        if (selection && !selection.isCollapsed) return
      }
      // Scrolling has no page edges to tap: a tap is only ever "show me the
      // chrome", which is what the middle of the pane means.
      emit('pageTap', paneFraction(event.clientX) ?? 0.5)
    })

    // Swipes, from the relayed touch events.
    let touchStartX = 0
    let touchStartY = 0
    rendition.on('touchstart', (event: TouchEvent) => {
      const touch = event.changedTouches[0]
      if (!touch) return
      touchStartX = touch.clientX
      touchStartY = touch.clientY
    })
    rendition.on('touchend', (event: TouchEvent) => {
      // A sideways drift during a scroll is not a page turn.
      if (scrolling()) return
      const touch = event.changedTouches[0]
      if (!touch) return
      const dx = touch.clientX - touchStartX
      const dy = touch.clientY - touchStartY
      if (Math.abs(dx) > 55 && Math.abs(dy) < Math.abs(dx) * 0.6) {
        emit('swipe', dx < 0 ? 'left' : 'right')
      }
    })

    // Arrow keys pressed while focus is inside the epub iframe
    rendition.on('keydown', onKeydown)

    const navigation = await book.loaded.navigation
    await rendition.display(target ?? firstLinearHref)
    // The contents is offered only once the book has actually opened. Listed
    // any earlier, a chapter chosen straight away was overridden by the
    // opening display() itself — the reader tapped Chapter 2 and the book
    // arrived at Chapter 1 a moment later, with nothing to show why.
    // Depth is kept as a number rather than baked into the label with spaces:
    // the menu indents with CSS, which a <select> could not do.
    toc.value = flattenToc(navigation.toc as unknown[])
    syncHighlights()
    // Safety valve: if no further 'relocated' arrives (retry landed on the
    // same page), stop treating events as part of the restore.
    setTimeout(() => {
      restoring = false
    }, 1500)
    ready.value = true
    // Deliberately unawaited: the book is readable now, and the page count
    // arrives when it arrives.
    void preparePagination(book)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('reader.epubFailed')
  }
})

function jumpTo(position: string): Promise<void> {
  holdAnchor = false
  emit('turned')
  // A deliberate jump ends the restore: the reader has just said where they
  // want to be, and the saved place is no longer the answer.
  restoring = false
  // Only chapter hrefs are watched for a bounce-back; a CFI jump (a bookmark,
  // a search hit) is already an exact place inside a section.
  if (!position.includes('epubcfi(')) {
    jumpHref = position
    jumpRetried = false
    window.clearTimeout(jumpTimer)
    jumpTimer = window.setTimeout(() => {
      jumpHref = null
    }, JUMP_WINDOW_MS)
  }
  return rendition?.display(position) ?? Promise.resolve()
}

function goToPosition(position: string): void {
  void jumpTo(position).catch(() => undefined)
}

const FLASH_MS = 2500

/**
 * Jump to the exact occurrence of `term` inside the section at `position` and
 * flash it briefly. Falls back to the section start when no match is found.
 */
async function goToMatch(position: string, term: string): Promise<void> {
  holdAnchor = false
  if (!book || !rendition) return
  try {
    const section = searchableSection(book, position)
    if (section) {
      await section.load(book.load.bind(book))
      const matches = section.find(term)
      const first = matches[0]
      if (first) {
        await rendition.display(first.cfi)
        rendition.annotations.highlight(first.cfi, {}, undefined, 'search-flash', {
          fill: '#ffd400',
          'fill-opacity': '0.45',
        })
        setTimeout(() => {
          rendition?.annotations.remove(first.cfi, 'highlight')
        }, FLASH_MS)
        return
      }
    }
  } catch {
    // Fall through to the plain section jump below.
  }
  goToPosition(position)
}

/** How long a passage shown from the quiz stays lit, and how long it fades. */
const PASSAGE_MS = 4000
const PASSAGE_FADE_MS = 700
let passageTimers: number[] = []

/** Light a passage with the CSS Custom Highlight API, then let it fade. */
function lightPassage(contents: Partial<SectionContents>, range: Range): boolean {
  const win = contents.window as
    | (Window & {
        Highlight?: new (...ranges: Range[]) => unknown
        CSS?: { highlights?: Map<string, unknown> }
      })
    | undefined
  const doc = contents.document
  if (!win || !doc || !win.CSS?.highlights || !win.Highlight) return false
  if (!doc.getElementById('bw-passage-style')) {
    const style = doc.createElement('style')
    style.id = 'bw-passage-style'
    style.textContent =
      '::highlight(bw-passage) { background-color: rgba(240, 174, 47, 0.45); }' +
      '::highlight(bw-passage-fading) { background-color: rgba(240, 174, 47, 0.18); }'
    doc.head?.appendChild(style)
  }
  const highlights = win.CSS.highlights
  passageTimers.forEach((timer) => window.clearTimeout(timer))
  highlights.delete('bw-passage-fading')
  highlights.set('bw-passage', new win.Highlight(range))
  passageTimers = [
    window.setTimeout(() => {
      highlights.delete('bw-passage')
      highlights.set('bw-passage-fading', new win.Highlight!(range))
    }, PASSAGE_MS),
    window.setTimeout(() => highlights.delete('bw-passage-fading'), PASSAGE_MS + PASSAGE_FADE_MS),
  ]
  return true
}

/**
 * Go to the passage a quiz answer rests on and light it for a few seconds.
 * The quote is found in the page on the device — nothing is asked of the
 * model. When it cannot be found, this is a plain jump to `position`.
 */
async function goToPassage(position: string, quote: string, claim?: string): Promise<void> {
  if (!book || !rendition) return goToPosition(position)
  try {
    await jumpTo(position)
    const index = searchableSection(book, position)?.index
    const all = contentsOf(rendition)
    const contents = all.find((c) => c.sectionIndex === index) ?? all[0]
    const body = contents?.document?.body
    const range = body ? rangeForQuote(body, quote, claim) : null
    if (!contents || !range) return
    const cfi = contents.cfiFromRange?.(range)
    if (cfi) await rendition.display(cfi)
    if (!lightPassage(contents, range) && cfi) {
      rendition.annotations.highlight(cfi, {}, undefined, 'search-flash', {
        fill: '#f0ae2f',
        'fill-opacity': '0.4',
      })
      setTimeout(() => rendition?.annotations.remove(cfi, 'highlight'), PASSAGE_MS)
    }
  } catch {
    // The plain jump above has already happened.
  }
}

function onTocSelect(href: string): void {
  goToPosition(href)
}

/**
 * What a citation needs from the book itself (lib/cite): its publisher and
 * date from the package, and the place — the printed page when the book
 * carries its print edition's page list, else the chapter the contents names.
 */
async function citationDetails(position: string): Promise<SourceDetails> {
  if (!book) return { publisher: null, published: null, place: null }
  const metadata = (await book.loaded.metadata) as { publisher?: unknown; pubdate?: unknown }
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
  let place: SourceDetails['place'] = null
  try {
    await book.loaded.pageList
    const printed = book.pageList?.pageFromCfi(position)
    if (typeof printed === 'number' && printed > 0) place = { kind: 'page', label: String(printed) }
  } catch {
    // No page list, or a position it cannot place: the chapter will do.
  }
  if (!place) {
    const href = book.spine.get(position)?.href
    const chapter = href ? tocLabelFor(toc.value, href) : null
    if (chapter) place = { kind: 'chapter', label: chapter }
  }
  return { publisher: text(metadata.publisher), published: text(metadata.pubdate), place }
}

defineExpose({
  citationDetails,
  goToPosition,
  goToMatch,
  goToPassage,
  next,
  previous,
  refit,
  paneElement,
  speechSource: speech.source,
})

window.addEventListener('keydown', onKeydown)
onBeforeUnmount(() => {
  window.clearTimeout(jumpTimer)
  passageTimers.forEach((timer) => window.clearTimeout(timer))
  window.removeEventListener('keydown', onKeydown)
  cancelAnimationFrame(settleFrame)
  window.clearTimeout(openingResize)
  resizeObserver?.disconnect()
  rendition?.destroy()
  book?.destroy()
})
</script>

<template>
  <div class="epub-reader">
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div
      ref="container"
      class="epub-container"
      :class="{
        'page-dark': pageTheme === 'dark',
        'one-up': spread === 'single',
        'two-up': spreading && flow !== 'scroll',
        scrolling: flow === 'scroll',
      }"
      data-testid="epub-container"
      :data-refitting="veiled ? '' : undefined"
    ></div>
    <!-- The row reads the way the book does: in a right-to-left book "next"
         is on the left and points left, as the page turns that way. -->
    <div v-if="ready" class="controls" :dir="bookDir" data-testid="pager-row">
      <PagerButton dir="back" :label="t('pager.previous')" @click="previous" />
      <TocMenu
        v-if="toc.length > 0"
        :dir="uiDir()"
        :entries="toc"
        :current-href="currentHref"
        @select="onTocSelect"
      />
      <PagerButton dir="next" :label="t('pager.next')" @click="next" />
    </div>
  </div>
</template>

<style scoped>
.epub-reader {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.epub-container {
  flex: 1;
  min-height: 0;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--paper-light);
  box-shadow: var(--shadow);
  transition: background 0.3s ease;
}
/* A re-fit (refit above): the text steps out at once — the paper stays — and
   fades back once the page is laid out where the reader was. A deliberate fade
   reads as the page settling; a frame of the wrong page read as a fault. */
.epub-container > :deep(*) {
  transition: opacity 0.2s ease-out;
}
.epub-container[data-refitting] > :deep(*) {
  /* At once, not faded: a fade-out shows the half-laid page fading. */
  opacity: 0;
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .epub-container > :deep(*),
  .epub-container[data-refitting] > :deep(*) {
    transition: none;
  }
}
.epub-container.page-dark {
  background: var(--paper-dark);
}
/* A single page keeps a book's measure. Left to fill a laptop, one column
   runs past 110 characters a line — far outside the ~60-75 that reads
   comfortably, and worse than the two-column view it replaces. Narrowing the
   PANE (not the text inside it) is what epub.js paginates against, so the
   sheet itself becomes page-shaped and centred, like a real one. */
/* Scrolling: epub.js lays the whole chapter out at its true height inside a
   scroller of its own making, so this pane must NOT add a second one — two
   nested scrollbars trap a thumb between them. The momentum and the rubber
   band belong to the inner scroller, which is why they are reached through it. */
.epub-container.scrolling {
  overflow: hidden;
}
.epub-container.scrolling :deep(> div) {
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.epub-container.one-up {
  width: min(100%, var(--page-measure));
  margin-inline: auto;
}
/* Two pages side by side: capped so each page keeps a comfortable measure
   (≈ 70 characters a line) — a full-screen spread ran to ninety. */
.epub-container.two-up {
  position: relative;
  width: min(100%, calc(var(--page-measure) * 1.7 + 4rem));
  margin-inline: auto;
}
/* The gutter: a soft fold down the middle, where the two pages would meet in
   the binding (DES-06). Over the pages, never in the way of a click. */
.epub-container.two-up::after {
  content: '';
  position: absolute;
  inset-block: 0;
  inset-inline-start: 50%;
  width: 3rem;
  transform: translateX(-50%);
  background: linear-gradient(
    to right,
    transparent,
    color-mix(in srgb, #000 7%, transparent) 45%,
    color-mix(in srgb, #000 10%, transparent) 50%,
    color-mix(in srgb, #000 7%, transparent) 55%,
    transparent
  );
  pointer-events: none;
  z-index: 1;
}
.controls > * {
  /* One height for everything on this row — the pagers, the contents, and the
     assistant's plate, which is drawn from another component and can only line
     up if they all measure from the same number. Fixed, not a minimum: a
     minimum lets a taller font push one control past the rest, which is
     exactly how the plate ended up standing proud of the row. */
  height: var(--pager-control-h);
}
.controls {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0;
}
/* The contents menu styles itself; see TocMenu.vue. */
.error {
  color: var(--danger);
}
/* Small screens: taps and swipes turn the pages; the buttons only cost room. */
@media (max-width: 640px) {
  .controls > .pager {
    display: none;
  }
  .controls {
    justify-content: center;
  }
}
</style>
