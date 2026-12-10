<script setup lang="ts">
import { isTextEntryTarget } from '@/lib/keyboard'
import { shortcutFor } from '@/lib/shortcuts'
import { useTourStore } from '@/stores/tour'
import { useReadAloudStore } from '@/stores/readAloud'
import { useCastStore } from '@/stores/cast'
import type { SpeechSource } from '@/lib/speech'
import ReadAloudBar from '@/components/reader/ReadAloudBar.vue'
import PageZoneHint from '@/components/reader/PageZoneHint.vue'
import { EDGE_TURNS_LEARNED, parseEdgeTurns, shouldShowZoneHint, tapZone } from '@/lib/tapZone'
import { PAGE_ZONE_TURNS_KEY, readPref, writePref } from '@/services/firstRun'
import IconVoice from '@/components/icons/IconVoice.vue'
import { saveFile } from '@/services/download'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { cfiWithinRange } from '@/lib/annotationSort'
import { formatPageCount, readingProgress, type PageCount } from '@/lib/pagination'
import { formatUsd } from '@/lib/cost'
import { useLanguageStore } from '@/stores/language'
import { getBookFile, getBookMeta } from '@/services/db'
import { useReadingSession } from '@/composables/useReadingSession'
import type { ReadThrough } from '@/lib/scopeCut'
import { useLibraryStore } from '@/stores/library'
import { useSpendStore } from '@/stores/spend'
import { useUiStore } from '@/stores/ui'
import ReturnCard from '@/components/reader/ReturnCard.vue'
import EpubReader from '@/components/reader/EpubReader.vue'
import PdfReader from '@/components/reader/PdfReader.vue'
import AnnotationsPanel, { type AnnotationFilter } from '@/components/reader/AnnotationsPanel.vue'
import AnnotationSheet from '@/components/reader/AnnotationSheet.vue'
import IconAnnotate from '@/components/icons/IconAnnotate.vue'
import IconPen from '@/components/icons/IconPen.vue'
import { useInkStore } from '@/stores/ink'
import { sketchDataUrl } from '@/lib/ink'
import { useAnnotating } from '@/composables/useAnnotating'
import WordLookup from '@/components/reader/WordLookup.vue'
import PageRail from '@/components/reader/PageRail.vue'
import PageDogEar from '@/components/reader/PageDogEar.vue'
import SearchPanel from '@/components/reader/SearchPanel.vue'
import ChatOverlay from '@/components/chat/ChatOverlay.vue'
import { useQuizStore } from '@/stores/quiz'
import type { KeptQuiz } from '@/lib/quizPlay'
import IconLamp from '@/components/icons/IconLamp.vue'
import IconClose from '@/components/icons/IconClose.vue'
import IconTranslate from '@/components/icons/IconTranslate.vue'
import CiteMenu from '@/components/reader/CiteMenu.vue'
import {
  citePassage,
  withDetails,
  yearOf,
  type Citation,
  type CitationDetails,
  type CitationStyle,
  type SourceDetails,
} from '@/lib/cite'
import IconFocus from '@/components/icons/IconFocus.vue'
import IconInkwell from '@/components/icons/IconInkwell.vue'
import IconDaylight from '@/components/icons/IconDaylight.vue'
import IconSpread from '@/components/icons/IconSpread.vue'
import TypeMenu from '@/components/reader/TypeMenu.vue'
import IconRibbon from '@/components/icons/IconRibbon.vue'
import IconSearch from '@/components/icons/IconSearch.vue'
import IconGloss from '@/components/icons/IconGloss.vue'
import { lookupTerm } from '@/lib/lookup'
import { translatablePassage } from '@/lib/translate'
import { buildMarksMarkdown, marksFilename } from '@/lib/marksExport'
import { useI18n } from '@/i18n'
import { marksWordsIn } from '@/i18n/bundles'
import { useLookupStore } from '@/stores/lookup'
import { useAnnotationsStore } from '@/stores/annotations'
import { HIGHLIGHT_COLORS } from '@/lib/highlight'
import type { Annotation, BookMeta } from '@/lib/types'

const props = defineProps<{ id: string }>()

/**
 * A book can be opened AT something: the shelf-wide search sends `at` (a place
 * in the book) and, for a passage, `q` (the words it found there). The place
 * becomes the book's opening position, and the words are used once the book is
 * on screen to land on the match itself rather than at the top of its chapter.
 */
const route = useRoute()
const openAt = computed(() => (typeof route.query.at === 'string' ? route.query.at : null))
const openFor = computed(() => (typeof route.query.q === 'string' ? route.query.q : null))
let arrivalPending = false

const library = useLibraryStore()
const language = useLanguageStore()
const spend = useSpendStore()
const tour = useTourStore()
const ui = useUiStore()
const annotations = useAnnotationsStore()
const ink = useInkStore()
const lookup = useLookupStore()
const { t } = useI18n()
const book = ref<BookMeta | null>(null)
const blob = ref<Blob | null>(null)
const previousVisitAt = ref<number | null>(null)
const quizStore = useQuizStore()
const notFound = ref(false)
const lastSelection = ref<string | null>(null)
const selectionPosition = ref<string | null>(null)
/** The block of prose the selection was taken from — what a single word needs
 *  to be looked up in the sentence it belongs to. */
const selectionContext = ref('')
const currentPosition = ref<string | null>(null)
const currentSectionIndex = ref(0)
/**
 * Bookmarks and Search share one slot at the top-right of the reader, so they
 * are ONE piece of state rather than two booleans to keep in step: opening
 * either closes the other, and nothing can stack them into an unreadable pile.
 */
type SidePanel = 'annotations' | 'search' | 'lookup' | 'annotate'
const sidePanel = ref<SidePanel | null>(null)

/** The marks panel's tab when it comes back from the annotation sheet; a
 *  panel the reader opens themselves starts where it always does. */
const panelStartOn = ref<AnnotationFilter | null>(null)

function toggleSidePanel(which: SidePanel): void {
  panelStartOn.value = null
  // The slot holds one panel; a gloss displaced by Bookmarks or Search is
  // over, and its request with it.
  if (sidePanel.value === 'lookup' && which !== 'lookup') lookup.close()
  // Likewise a half-written annotation put away by another panel is let go.
  if (sidePanel.value === 'annotate' && which !== 'annotate') annotating.reset()
  sidePanel.value = sidePanel.value === which ? null : which
}
const typeMenuRef = ref<{ open: boolean; close: () => void } | null>(null)
const readerRef = ref<{
  goToPosition: (position: string) => void
  goToMatch: (position: string, term: string) => Promise<void>
  goToPassage: (position: string, quote: string, claim?: string) => Promise<void>
  next: () => void
  previous: () => void
  refit: () => void
  paneElement: () => HTMLElement | null
  speechSource: () => SpeechSource | null | Promise<SpeechSource | null>
  citationDetails: (position: string) => Promise<SourceDetails>
} | null>(null)

/**
 * A passage, copied as a citation (lib/cite): the book's own title and author
 * as the shelf shows them, its publisher and date and the place from the open
 * reader. For the passage just chosen, and for a highlight in the marks panel.
 */
async function citeAs(
  style: CitationStyle,
  passage: string,
  position: string,
): Promise<Citation | null> {
  if (!book.value || !readerRef.value) return null
  const details = await readerRef.value.citationDetails(position)
  return citePassage(
    style,
    withDetails(
      {
        title: book.value.title,
        author: book.value.author,
        publisher: details.publisher,
        published: details.published,
      },
      book.value.citation,
    ),
    details.place,
    passage,
  )
}

/** The book's publisher, year and edition as they are cited now, for the form. */
async function citeDetails(): Promise<CitationDetails> {
  const position = currentPosition.value
  const file =
    readerRef.value && position !== null
      ? await readerRef.value.citationDetails(position)
      : { publisher: null, published: null }
  const cited = withDetails(
    { title: '', author: null, publisher: file.publisher, published: file.published },
    book.value?.citation,
  )
  return {
    publisher: cited.publisher,
    year: book.value?.citation?.year ?? yearOf(cited.published),
    edition: cited.edition ?? null,
  }
}
/** What the reader filled in, kept with the book (and its backups). */
async function saveCiteDetails(details: CitationDetails): Promise<void> {
  if (!book.value) return
  const updated = await library.patchBook(book.value.id, { citation: details })
  if (updated) book.value = updated
}
function citeSelection(style: CitationStyle): Promise<Citation | null> {
  const passage = lastSelection.value
  const position = selectionPosition.value ?? currentPosition.value
  return passage && position !== null ? citeAs(style, passage, position) : Promise.resolve(null)
}

/* ————— reading aloud (FEAT-10) ————— */
const readAloud = useReadAloudStore()
const cast = useCastStore()
async function toggleReadAloud(): Promise<void> {
  if (readAloud.status !== 'idle') {
    readAloud.stop()
    return
  }
  const source = await readerRef.value?.speechSource()
  if (source) await readAloud.start(source, language.code)
}
/**
 * The reader turned the page or jumped somewhere themselves: the voice starts
 * again from there, rather than dragging them back to where it had got to.
 */
let restartTimer = 0
function onTurned(): void {
  if (readAloud.status === 'idle') return
  const wasPlaying = readAloud.status === 'playing'
  readAloud.stop()
  if (!wasPlaying) return
  window.clearTimeout(restartTimer)
  // After the page has settled where it was sent.
  restartTimer = window.setTimeout(() => void toggleReadAloud(), 450)
}
onBeforeUnmount(() => {
  window.clearTimeout(restartTimer)
  readAloud.stop()
  readAloud.problem = null
})
const chatRef = ref<{
  openPanel: () => void
  returnRecap: boolean
  awayFor: string
  recapPrice: string
  askRecap: () => Promise<void>
} | null>(null)

/**
 * The card for a reader back after a week (FEAT-01): over the top of the
 * page until they press it, close it, open the assistant themselves or go
 * into focus mode. Once gone it stays gone for this visit.
 */
const returnDismissed = ref(false)
const showReturnCard = computed(
  () =>
    !returnDismissed.value &&
    chatRef.value?.returnRecap === true &&
    !ui.chatOpen &&
    !ui.focusMode &&
    tour.active === false,
)
function askReturnRecap(): void {
  returnDismissed.value = true
  void chatRef.value?.askRecap()
}
watch(
  () => ui.chatOpen || ui.focusMode,
  (away) => {
    if (away && chatRef.value?.returnRecap === true) returnDismissed.value = true
  },
)

// Saving the place and counting the reading time (composables/useReadingSession).
const session = useReadingSession({
  bookId: () => props.id,
  book,
  // Getters: the page count is declared further down.
  position: () => currentPosition.value,
  pageCount: () => pageCount.value,
})
let firstPositionSeen = false

function onPositionChange(position: string): void {
  // A relocation is not always a MOVE: epub.js re-reports the same position
  // whenever the pane re-flows — a settle after load, a resize, the assistant
  // taking its share. Those are not pages read, and counting them inflated the
  // reading stats every time the window changed shape.
  const moved = position !== currentPosition.value
  // The first emission is the initial render/restore, not a page turn either.
  if (!firstPositionSeen) {
    firstPositionSeen = true
    // The book is on screen: now the words can be found on the page. Any
    // earlier and there is nothing laid out to search.
    if (arrivalPending) {
      arrivalPending = false
      const term = openFor.value
      const at = openAt.value
      if (term && at) void readerRef.value?.goToMatch(at, term)
    }
  } else if (moved) session.countTurn()
  currentPosition.value = position
  session.saveProgress()
  // The highlight editor is anchored to pixels, so it goes on ANY relocation —
  // a re-flow slides the words out from under it just as surely as a page turn.
  editingHl.value = null
  // The ink is anchored to the TOOLBAR, which does not move, so it only closes
  // when the reader has actually gone somewhere else.
  if (moved) dropInk()
}

/**
 * Marking a passage lives in the TOOLBAR, not over the words.
 *
 * A palette floating at the selection is where the phone's own selection bar
 * (copy · translate · share) lands, and that bar is browser chrome — no
 * z-index reaches it. So the ink sits in the same place every time: one well,
 * in the colour last used, which opens into the full palette when there is
 * something to mark or when the reader asks for it.
 */
const inkOpen = ref(false)
/** A selection waiting to be marked. Not `lastSelection`, which outlives it:
 *  the assistant keeps the passage as a chip long after the ink is put away. */
const inkPending = ref(false)
let inkOpenedAt = 0

const inkShowing = computed(() => inkOpen.value || inkPending.value)

/**
 * Focus mode tucks the toolbar away — but the ink lives there now, so marking
 * a passage has to bring it back. It returns laid OVER the page rather than
 * back into the layout: a strip of chrome that re-flows the book would move
 * the very words the reader just chose.
 */
const headerPeek = computed(() => !ui.chromeVisible && inkShowing.value)
const headerVisible = computed(() => ui.chromeVisible || headerPeek.value)

function anchorPoint(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.min(Math.max(x, 130), window.innerWidth - 130),
    y: Math.max(y, 140),
  }
}

function onSelection(text: string, position: string, context = ''): void {
  lastSelection.value = text
  selectionPosition.value = position
  selectionContext.value = context
  inkOpenedAt = Date.now()
  inkPending.value = true
  editingHl.value = null
}

/**
 * A word worth glossing, or null. The offer lives as long as the ink does —
 * both are things to do with the passage you have just chosen — so it goes
 * away when the reader taps the page, not when the card is closed.
 */
const lookupWord = computed(() => (inkPending.value ? lookupTerm(lastSelection.value ?? '') : null))
/** A passage not in the reader's language, to offer in it (FEAT-11). Never
 *  both: a word gets the gloss, a passage the translation. */
const translatable = computed(() =>
  inkPending.value && !lookupWord.value
    ? translatablePassage(lastSelection.value ?? '', language.code)
    : null,
)

/**
 * Ask what a word means. Nothing is spent until this is pressed: a selection
 * is not a question, and a reader who highlights a hundred passages should not
 * be billed for a hundred glosses they never asked for.
 */
function askMeaning(): void {
  const word = lookupWord.value
  if (!word || !book.value) return
  sidePanel.value = 'lookup'
  dropInk()
  void lookup.look(
    book.value.id,
    { title: book.value.title, author: book.value.author },
    word,
    selectionContext.value || (lastSelection.value ?? ''),
    book.value.modelId ?? null,
  )
}

/** Put the chosen passage into the reader's language — spent only on the press. */
function askTranslation(): void {
  const passage = translatable.value
  if (!passage || !book.value) return
  sidePanel.value = 'lookup'
  dropInk()
  void lookup.translate(
    book.value.id,
    { title: book.value.title, author: book.value.author },
    passage,
    book.value.modelId ?? null,
  )
}

function closeLookup(): void {
  lookup.close()
  if (sidePanel.value === 'lookup') sidePanel.value = null
}

/**
 * A fair copy of this book's marks, as a markdown file.
 *
 * The shaping is pure (src/lib/marksExport.ts); what is left here is the
 * file handed over by services/download (a download, or the share sheet on iOS).
 */
function saveMarks(): void {
  if (!book.value) return
  const marks = annotations.annotationsFor(book.value.id)
  const bookId = book.value.id
  // Drawings on annotations go in as images (ADR-055).
  const sketches: Record<string, string> = {}
  for (const mark of marks) {
    if (!mark.sketch) continue
    const strokes = ink.strokesFor({ bookId, card: mark.id })
    if (strokes.length > 0) sketches[mark.id] = sketchDataUrl(strokes)
  }
  const markdown = buildMarksMarkdown(
    { title: book.value.title, author: book.value.author, format: book.value.format },
    marks,
    Date.now(),
    language.code,
    marksWordsIn(language.code),
    sketches,
  )
  void saveFile(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    marksFilename(book.value.title),
  )
}

/** From a gloss into a conversation, carrying the sentence with it. */
function onLookupAsk(text: string): void {
  lastSelection.value = text
  closeLookup()
  chatRef.value?.openPanel()
}

function dropInk(): void {
  inkPending.value = false
  inkOpen.value = false
}

/**
 * A plain tap/click on the book page. Priority: dismiss any open popover;
 * otherwise the side zones turn pages and the center governs focus chrome.
 */
function onPageTap(fraction: number): void {
  if (Date.now() - inkOpenedAt < 250 || Date.now() - editorOpenedAt < 250) return
  if (inkShowing.value || editingHl.value) {
    dropInk()
    editingHl.value = null
    return
  }
  if ((window.getSelection()?.toString() ?? '').trim().length > 0) return
  const zone = tapZone(fraction)
  if (zone !== 'middle') countEdgeTurn()
  if (zone === 'previous') readerRef.value?.previous()
  else if (zone === 'next') readerRef.value?.next()
  else if (ui.focusMode) ui.exitFocus()
}

/**
 * Where the page turns (PageZoneHint): the two bands glow twice and fade on
 * the first open of every NEW book, until the reader has turned a few pages
 * with them (lib/tapZone) — so a reader who missed it once meets it again on
 * their next book, and one who uses the edges stops seeing it. Never on a
 * reopen. Waits for the page to be laid out and for the tour to be over; a
 * scrolling book has no bands.
 */
let edgeTurns = parseEdgeTurns(readPref(PAGE_ZONE_TURNS_KEY))
const zoneHintPending = ref(false)
const zoneHintPane = ref<HTMLElement | null>(null)

/** A page turned with an edge: the hint has done its job, and once the edges
 *  are learned no new book shows it. Counting stops there (no more writes). */
function countEdgeTurn(): void {
  if (zoneHintPane.value) finishZoneHint()
  if (edgeTurns >= EDGE_TURNS_LEARNED) return
  edgeTurns++
  writePref(PAGE_ZONE_TURNS_KEY, String(edgeTurns))
}

function maybeShowZoneHint(): void {
  if (!zoneHintPending.value || zoneHintPane.value || tour.active) return
  void nextTick(() => {
    if (!zoneHintPending.value || zoneHintPane.value || tour.active) return
    zoneHintPane.value = readerRef.value?.paneElement() ?? null
  })
}

function finishZoneHint(): void {
  zoneHintPane.value = null
  zoneHintPending.value = false
}

watch(
  () => tour.active,
  (active) => {
    if (active) zoneHintPane.value = null
    else maybeShowZoneHint()
  },
)

function onSwipe(direction: 'left' | 'right'): void {
  if (inkShowing.value || editingHl.value) return
  if (zoneHintPane.value) finishZoneHint()
  if (direction === 'left') readerRef.value?.next()
  else readerRef.value?.previous()
}

/**
 * Focus mode fills the browser WINDOW with the book and tucks the chrome
 * away — deliberately not the Fullscreen API, which would take over the
 * whole display rather than just the site.
 */
function toggleFocus(): void {
  if (ui.focusMode) ui.exitFocus()
  else {
    // Focus mode is the book and nothing else — a panel left floating over it
    // would be the loudest thing on a screen meant to be quiet.
    sidePanel.value = null
    ui.setChatOpen(false)
    ui.enterFocus()
  }
}

/**
 * The glitch on focus toggles was LATENCY: the pane snapped to its new size
 * while the reader's re-layout sat behind a debounce, so a stale-width page
 * was visible for a beat (and veiling it just traded the glitch for a
 * flash). Instead, refit the reader synchronously in the same tick as the
 * layout change — Vue patches the DOM, we immediately hand the reader its
 * true new size, and both land in the same paint. No intermediate state,
 * nothing to hide.
 */
watch(
  () => ui.focusMode,
  async () => {
    await nextTick()
    readerRef.value?.refit()
  },
)

/**
 * The assistant takes its share out of the BOOK's pane, so every change to it
 * — opening, detaching, dragging the shared edge — is a resize the reader has
 * to be told about in the same tick, for exactly the reason focus mode was.
 */
async function refitReader(): Promise<void> {
  await nextTick()
  readerRef.value?.refit()
}

watch(() => [ui.chatOpen, ui.chatDock, ui.chatSize[ui.chatDock]], refitReader)

function positionLabel(): string {
  if (!book.value) return ''
  return book.value.format === 'pdf'
    ? t('reader.pageLabel', { n: currentPosition.value ?? '1' })
    : t('reader.sectionLabel', { n: currentSectionIndex.value + 1 })
}

/** Where the reader is, in words — the assistant says it in its header so a
 *  spoiler-safe answer is visibly anchored to a place. */
const placeLabel = computed(() => {
  if (!book.value) return ''
  const count = pageCount.value
  if (count && count.total > 0)
    return t('reader.pageOf', { current: count.current, total: count.total })
  return positionLabel()
})

function effectivePosition(): string | null {
  return currentPosition.value ?? book.value?.position ?? null
}

/**
 * Where the reader is, in pages. PDFs report real pages; EPUBs report the
 * synthetic ones their pagination invents, and stay silent (total 0) until
 * that pagination has been built.
 */
/**
 * Whether the page is narrower than the stage it sits in. Only EPUBs narrow —
 * a PDF page is a fixed sheet the pane already fits — and only on one page at
 * a time, where a full-width column would run past a readable measure.
 */
const pageNarrowed = computed(() => book.value?.format === 'epub' && ui.spread === 'single')

/**
 * Phone-shaped, at the same width where the assistant changes what its docks
 * mean (see ChatOverlay). Watched rather than measured once: a tablet turns,
 * and a window on a desktop gets dragged narrow.
 */
const PHONE_QUERY = '(max-width: 46rem)'
const onPhone = ref(false)

/* ————— the phone's row: what a finger can hit (2026-12-05) ————— */
const NARROW_ROW = '(max-width: 599px)'
const narrowRow = ref(false)
const moreOpen = ref(false)
const moreToggleRef = ref<HTMLElement | null>(null)
const moreToolsRef = ref<HTMLElement | null>(null)
let narrowMedia: MediaQueryList | null = null
function onNarrowChange(event: MediaQueryListEvent): void {
  narrowRow.value = event.matches
  if (!event.matches) moreOpen.value = false
}
function onMorePointer(event: PointerEvent): void {
  const target = event.target as Node
  if (!moreOpen.value) return
  if (moreToolsRef.value?.contains(target) || moreToggleRef.value?.contains(target)) return
  moreOpen.value = false
}
function onMoreKey(event: KeyboardEvent): void {
  if (moreOpen.value && event.key === 'Escape') moreOpen.value = false
}
let phoneMedia: MediaQueryList | null = null
function onPhoneChange(event: MediaQueryListEvent): void {
  onPhone.value = event.matches
}

/**
 * On a phone the side dock is the WHOLE screen, so the book behind it is not
 * merely covered — it is out of reach. Saying so keeps stray taps off the
 * pager and keeps a screen reader inside the conversation.
 */
const chatOwnsScreen = computed(() => onPhone.value && ui.chatOpen && ui.chatDock === 'side')

/**
 * What the layout button offers next. On a wide screen it is the old question
 * — one page or two. On a phone two pages were never possible, which is why
 * the button looked broken there; it asks instead whether the book comes in
 * pages at all, or as one strip to scroll.
 */
const layoutLabel = computed(() => {
  if (onPhone.value)
    return ui.flow === 'scroll' ? t('reader.readInPages') : t('reader.scrollWholeBook')
  return ui.spread === 'double' ? t('reader.singlePage') : t('reader.twoPage')
})
/** The face the button wears: what you are reading NOW. */
const layoutIcon = computed<'single' | 'double' | 'scroll'>(() => {
  if (onPhone.value) return ui.flow === 'scroll' ? 'scroll' : 'single'
  return ui.spread === 'double' ? 'double' : 'single'
})

const pageCount = ref<PageCount | null>(null)
const pageCountLabel = computed(() => formatPageCount(pageCount.value))
/** How far through, for the hairline under the rail (DES-16); null until counted. */
const readFraction = computed(() => readingProgress(pageCount.value))

function onPageMetrics(current: number, total: number): void {
  pageCount.value = { current, total }
  maybeShowZoneHint()
  // The count often lands after the position it belongs to, so the progress is
  // saved from here as well as from the relocation.
  session.saveProgress()
}

/** CFI span currently on screen (EPUB only), refreshed on every relocation. */
const visibleRange = ref<{ start: string; end: string } | null>(null)

/** How far the reader has read, as a mark's position: the end of the page on
 *  screen in an EPUB, the page itself in a PDF. Annotations past it stay out
 *  of a spoiler-safe question to the assistant (ADR-056). */
const notesUpTo = computed<string | null>(() => {
  if (!book.value) return null
  if (book.value.format === 'epub') return visibleRange.value?.end ?? null
  return currentPosition.value ?? book.value.position ?? null
})

function onRangeChange(start: string, end: string): void {
  visibleRange.value = { start, end }
}

/**
 * The bookmark belonging to the page in front of the reader.
 *
 * EPUBs re-paginate whenever the pane changes — focus mode, type size, a
 * window resize — so a stored CFI stops being any page's start and exact
 * matching loses the mark for good. Ask instead whether the mark falls
 * within the visible span. PDF pages are fixed, so a page number is exact.
 */
function markOnPage(type: 'bookmark' | 'annotation'): Annotation | null {
  const current = book.value
  if (!current) return null
  const marks = annotations.annotationsFor(current.id).filter((item) => item.type === type)
  if (marks.length === 0) return null

  const range = visibleRange.value
  if (current.format === 'epub' && range) {
    return marks.find((item) => cfiWithinRange(item.position, range.start, range.end)) ?? null
  }
  const position = currentPosition.value ?? current.position ?? null
  return position === null ? null : (marks.find((item) => item.position === position) ?? null)
}

const currentBookmark = computed(() => markOnPage('bookmark'))
/** The page's own annotation, found the same way as its bookmark. */
const currentPageAnnotation = computed(() => markOnPage('annotation'))

/**
 * Why the fold is going away. Un-drawing the mark is the answer to the reader
 * removing the bookmark; when the page simply turns past it, or the text
 * re-flows so the mark now sits elsewhere, the fold belongs to the page that
 * left and goes with it. Sync flush so this is settled before the fold sees
 * `marked` drop — the store records the deleted id just before the list
 * changes, which is what makes the two cases distinguishable at all.
 */
const foldExit = ref<'draw' | 'cut'>('cut')

watch(
  () => currentBookmark.value?.id ?? null,
  (now, was) => {
    if (was !== null && now === null) {
      foldExit.value = annotations.lastRemovedId === was ? 'draw' : 'cut'
    }
  },
  { flush: 'sync' },
)

/**
 * The lamp is switched by yanking its pull chain: the click starts the cord
 * animation, the light flips at the bottom of the tug, and further pulls are
 * ignored until the cord settles (a chain mid-yank can't be pulled again).
 */
const pulling = ref(false)
const PULL_FLIP_MS = 190
const PULL_SETTLE_MS = 560

function pullLamp(): void {
  if (pulling.value) return
  pulling.value = true
  window.setTimeout(() => {
    void toggleBookmark()
  }, PULL_FLIP_MS)
  window.setTimeout(() => {
    pulling.value = false
  }, PULL_SETTLE_MS)
}

/** Toggle: bookmarking an already-bookmarked spot removes that bookmark. */
async function toggleBookmark(): Promise<void> {
  if (!book.value) return
  const position = effectivePosition()
  if (position === null) return
  const existing = currentBookmark.value
  if (existing) {
    await annotations.remove(book.value.id, existing.id)
  } else {
    await annotations.add(book.value.id, 'bookmark', position, positionLabel(), null)
  }
}

async function saveHighlight(colorHex: string): Promise<void> {
  if (!book.value || !lastSelection.value) return
  const position = selectionPosition.value ?? currentPosition.value
  if (position === null) return
  const text = lastSelection.value
  const label = text.length > 48 ? `${text.slice(0, 48)}…` : text
  await annotations.add(book.value.id, 'highlight', position, label, text, colorHex)
  dropInk()
  // Drop the native (blue) selection so the pastel wash is visible at once.
  window.getSelection()?.removeAllRanges()
}

/**
 * A swatch does one or two things: it always becomes the ink the well shows
 * from now on, and when a passage is waiting it marks that passage too.
 */
function useInk(colorHex: string): void {
  ui.setInk(colorHex)
  if (inkPending.value) void saveHighlight(colorHex)
  else inkOpen.value = false
}

const bookHighlights = computed<readonly Annotation[]>(() =>
  book.value
    ? annotations.annotationsFor(book.value.id).filter((item) => item.type === 'highlight')
    : [],
)

/** In-book highlight editor: click a wash to recolor or remove it. */
const editingHl = ref<{ id: string; x: number; y: number } | null>(null)
let editorOpenedAt = 0

const editingColor = computed(() =>
  editingHl.value
    ? (bookHighlights.value.find((item) => item.id === editingHl.value?.id)?.color ?? null)
    : null,
)

function onHighlightClick(id: string, x: number, y: number): void {
  editorOpenedAt = Date.now()
  editingHl.value = { id, ...anchorPoint(x, y) }
  dropInk()
}

async function recolorEditingHl(colorHex: string): Promise<void> {
  if (!book.value || !editingHl.value) return
  await annotations.recolor(book.value.id, editingHl.value.id, colorHex)
  editingHl.value = null
}

async function removeEditingHl(): Promise<void> {
  if (!book.value || !editingHl.value) return
  await annotations.remove(book.value.id, editingHl.value.id)
  editingHl.value = null
}

/** Writing in the book: the sheet in the side slot (composables/useAnnotating). */
const annotating = useAnnotating({
  bookId: () => book.value?.id ?? null,
  show: () => {
    if (sidePanel.value === 'lookup') lookup.close()
    sidePanel.value = 'annotate'
  },
  hide: (returnTo) => {
    sidePanel.value = returnTo
  },
  placeOf: (position) =>
    book.value?.format === 'pdf' ? t('reader.pageLabel', { n: position }) : '',
  afterPassage: () => {
    lastSelection.value = null
    window.getSelection()?.removeAllRanges()
  },
})

/** The passage just chosen: write about it (and so highlight it, in the standing ink). */
function annotatePassage(): void {
  const text = lastSelection.value
  const position = selectionPosition.value ?? currentPosition.value
  if (!text || position === null) return
  annotating.start({ kind: 'passage', text, position, color: ui.inkHex })
  dropInk()
}

/** The highlight the editor is open on: write on it, or reread what was written. */
function annotateEditingHl(): void {
  if (!editingHl.value) return
  const id = editingHl.value.id
  editingHl.value = null
  annotating.start({ kind: 'mark', id })
}

/** This page, no passage chosen: its annotation, or a new one. */
function annotatePage(): void {
  const existing = currentPageAnnotation.value
  if (existing) {
    annotating.start({ kind: 'mark', id: existing.id })
    return
  }
  const position = effectivePosition()
  if (position === null) return
  annotating.start({ kind: 'page', position, label: positionLabel() })
}

const editingAnnotated = computed(() =>
  editingHl.value
    ? Boolean(bookHighlights.value.find((item) => item.id === editingHl.value?.id)?.comment)
    : false,
)

function onDocumentClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  // The click/mouseup that OPENED a popover also reaches the document; don't
  // let it close what it just opened.
  if (editingHl.value && Date.now() - editorOpenedAt >= 200 && !target?.closest('.hl-editor')) {
    editingHl.value = null
  }
  // The Cite menu belongs to the passage as much as the ink does: pressing it
  // must not put the passage away and take the menu with it.
  if (
    inkShowing.value &&
    Date.now() - inkOpenedAt >= 250 &&
    !target?.closest('.ink-wrap, .cite-menu')
  ) {
    dropInk()
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') {
    onShortcut(event)
    return
  }
  // Esc peels back one layer at a time: popovers first, then focus mode.
  if (ink.drawing) {
    ink.stopDrawing()
  } else if (showReturnCard.value) {
    returnDismissed.value = true
  } else if (typeMenuRef.value?.open) {
    typeMenuRef.value.close()
  } else if (editingHl.value || inkShowing.value) {
    editingHl.value = null
    dropInk()
  } else if (sidePanel.value === 'annotate') {
    annotating.cancel()
  } else if (sidePanel.value === 'lookup') {
    closeLookup()
  } else if (ui.focusMode) {
    ui.exitFocus()
  }
}

/**
 * The reader's single keys (FEAT-02, lib/shortcuts): C the assistant, B a
 * bookmark, N notes and marks, / search, F focus. Not while typing, not under
 * an overlay or the tour — a key there belongs to what is in front.
 */
function onShortcut(event: KeyboardEvent): void {
  if (event.defaultPrevented || ui.overlay !== null || tour.active) return
  if (isTextEntryTarget(event.target)) return
  const action = shortcutFor(event, 'reader')
  if (action === null || action === 'help') return
  event.preventDefault()
  if (action === 'assistant') {
    if (ui.focusMode) ui.exitFocus()
    ui.setChatOpen(!ui.chatOpen)
  } else if (action === 'bookmark') void toggleBookmark()
  else if (action === 'notes') toggleSidePanel('annotations')
  else if (action === 'searchBook') toggleSidePanel('search')
  else if (action === 'focus') toggleFocus()
  else if (action === 'readAloud' && readAloud.supported) void toggleReadAloud()
}

/**
 * A jump — from a citation, a mark, the contents — changes the page with no
 * movement of the reader's own; a gold sweep along the top of the page says
 * "you were taken here" (DES-22). Counted, so each jump plays it afresh.
 */
const jumpCue = ref(0)

function onJumpTo(position: string, quote?: string | null, claim?: string | null): void {
  // From a quiz answer or a citation: the passage itself is lit, found on the
  // device by the words quoted, or by the claim the citation follows.
  if (quote || claim) void readerRef.value?.goToPassage(position, quote ?? '', claim ?? undefined)
  else readerRef.value?.goToPosition(position)
  jumpCue.value += 1
}

/** "Open the book there", from a flashcard under review (ReviewOverlay). */
watch(
  () => ui.jumpRequest,
  (request) => {
    if (!request || !book.value || request.bookId !== book.value.id) return
    ui.jumpRequest = null
    onJumpTo(request.position, request.quote)
  },
)

function onAskAbout(text: string, position: string): void {
  // Bring the book to the passage first, so the reader has it in front of
  // them while they phrase the question.
  readerRef.value?.goToPosition(position)
  lastSelection.value = text
  sidePanel.value = null
  chatRef.value?.openPanel()
}

/** Play a kept quiz again, in the assistant panel. */
function onReplayQuiz(kept: KeptQuiz): void {
  if (!book.value) return
  sidePanel.value = null
  quizStore.replay(book.value.id, kept, book.value.modelId ?? null)
  chatRef.value?.openPanel()
}

function onSearchJump(position: string, term: string): void {
  void readerRef.value?.goToMatch(position, term)
}

async function onModelChange(modelId: string | null): Promise<void> {
  if (!book.value) return
  const updated = await library.patchBook(props.id, { modelId })
  if (updated) book.value = updated
}

function onSectionChange(index: number): void {
  currentSectionIndex.value = index
  rememberVisit(index)
}

/**
 * How far into the current chapter the reader has had on screen, for cutting
 * "so far" (lib/scopeCut). The FURTHEST point, not the latest: opening the
 * assistant shrinks the page and re-flows it — ten paragraphs on screen became
 * three — and what was read before the page shrank was still read. A new
 * chapter starts again from where its first page ends.
 */
const readThrough = ref<ReadThrough | null>(null)
function onReadThrough(place: ReadThrough): void {
  const previous = readThrough.value
  readThrough.value =
    previous !== null && previous.sectionIndex === place.sectionIndex
      ? { sectionIndex: place.sectionIndex, chars: Math.max(previous.chars, place.chars) }
      : place
  rememberVisit(place.sectionIndex)
  // The end of a chapter, for the cast list if it is on (FEAT-07).
  if (book.value && blob.value) void cast.noteReadThrough(book.value, blob.value, place)
}

/**
 * Note a section the reader has opened. Written only the first time, so a
 * book read straight through costs one small write per chapter.
 */
function rememberVisit(index: number): void {
  const current = book.value
  if (!current || current.format !== 'epub') return
  const visited = current.visitedSections ?? []
  if (visited.includes(index)) return
  const next = [...visited, index].sort((a, b) => a - b)
  book.value = { ...current, visitedSections: next }
  void library.patchBook(props.id, { visitedSections: next }).catch((error: unknown) => {
    console.warn('[bookworm] could not note a visited section', error)
  })
}

onMounted(() => {
  phoneMedia = window.matchMedia(PHONE_QUERY)
  onPhone.value = phoneMedia.matches
  phoneMedia.addEventListener('change', onPhoneChange)
  narrowMedia = window.matchMedia(NARROW_ROW)
  narrowRow.value = narrowMedia.matches
  narrowMedia.addEventListener('change', onNarrowChange)
  document.addEventListener('pointerdown', onMorePointer)
  document.addEventListener('keydown', onMoreKey)
})

onMounted(async () => {
  void spend.load()
  void annotations.load(props.id)
  arrivalPending = openAt.value !== null && openFor.value !== null
  const [stored, file] = await Promise.all([getBookMeta(props.id), getBookFile(props.id)])
  if (!stored || !file) {
    notFound.value = true
    return
  }
  // The page this book was left on, if the tab closed before it was saved.
  const rescued = await library.rescuePlace(stored)
  const meta = rescued?.id === props.id ? rescued : stored
  book.value = meta
  blob.value = file
  // Before it is stamped over: how long the reader has been away decides
  // whether the assistant leads with "Where was I?" (lib/openings).
  previousVisitAt.value = meta.lastOpenedAt
  // Also before the stamp: a book never opened is a new book (PageZoneHint).
  zoneHintPending.value = shouldShowZoneHint({ firstOpen: meta.lastOpenedAt == null, edgeTurns })
  // markOpened returns the stamped record; taking it back keeps this view's
  // copy current so the next save does not write the old stamp over it.
  const opened = await library.markOpened(props.id)
  if (opened) book.value = opened
})

document.addEventListener('click', onDocumentClick)
document.addEventListener('keydown', onDocumentKeydown)
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  // Drawing is a mode of this page; the next book opens for reading.
  ink.stopDrawing()
  // Leaving the reader always restores the chrome.
  ui.exitFocus()
  phoneMedia?.removeEventListener('change', onPhoneChange)
  narrowMedia?.removeEventListener('change', onNarrowChange)
  document.removeEventListener('pointerdown', onMorePointer)
  document.removeEventListener('keydown', onMoreKey)
})
</script>

<template>
  <section
    class="reader"
    :class="{
      focus: ui.focusMode,
      'chrome-hidden': !ui.chromeVisible,
    }"
    data-testid="reader-root"
  >
    <p v-if="notFound">
      {{ t('reader.notFound') }}
      <RouterLink to="/library">{{ t('reader.backToLibrary') }}</RouterLink>
    </p>
    <template v-else-if="book && blob">
      <!-- Controls only. The book's name, its place and its cost moved down to
           the rail over the page: three facts about the book, together, in the
           space the lamp was already using. -->
      <header
        v-show="headerVisible"
        class="reader-header"
        :class="{ peek: headerPeek, 'ink-open': inkShowing, 'passage-chosen': inkPending }"
        :inert="chatOwnsScreen"
      >
        <!-- EPUB only: a PDF's pages are baked, one per sheet. On a phone this
             button asks the OTHER question — pages or one long strip — because
             a second page was never going to fit beside the first. -->
        <TypeMenu v-if="book.format === 'epub'" ref="typeMenuRef" class="type-tool passage-idle" />
        <!-- A phone's row (under 600px) holds only what is reached for while
             reading, each a finger wide: page view, focus, read aloud and
             the page's light fold into "⋯", as labelled rows (2026-12-05).
             Wider, the group dissolves into the row (display: contents). -->
        <button
          v-if="narrowRow"
          ref="moreToggleRef"
          type="button"
          class="page-theme-btn more-toggle"
          data-testid="more-tools-toggle"
          aria-haspopup="menu"
          :aria-expanded="moreOpen"
          :aria-label="t('reader.moreTools')"
          :title="t('reader.moreTools')"
          @click="moreOpen = !moreOpen"
        >
          <span class="more-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        </button>
        <div
          ref="moreToolsRef"
          class="more-tools"
          :class="{ folded: narrowRow, open: moreOpen }"
          :role="narrowRow ? 'menu' : undefined"
          data-testid="more-tools"
          @click="narrowRow && (moreOpen = false)"
        >
          <button
            v-if="book.format === 'epub'"
            type="button"
            class="page-theme-btn"
            data-testid="spread-toggle"
            :aria-pressed="onPhone ? ui.flow === 'scroll' : ui.spread === 'double'"
            :aria-label="layoutLabel"
            :title="layoutLabel"
            @click="onPhone ? ui.toggleFlow() : ui.toggleSpread()"
          >
            <span class="morph-stack" aria-hidden="true">
              <IconSpread mode="single" class="pt-icon" :class="{ off: layoutIcon !== 'single' }" />
              <IconSpread mode="double" class="pt-icon" :class="{ off: layoutIcon !== 'double' }" />
              <IconSpread mode="scroll" class="pt-icon" :class="{ off: layoutIcon !== 'scroll' }" />
            </span>
            <span v-if="narrowRow" class="more-label">{{ layoutLabel }}</span>
          </button>
          <button
            type="button"
            class="page-theme-btn"
            data-testid="focus-toggle"
            :aria-pressed="ui.focusMode"
            :aria-label="ui.focusMode ? t('reader.focusLeave') : t('reader.focusEnter')"
            :title="ui.focusMode ? t('reader.focusLeave') : t('reader.focusEnter')"
            @click="toggleFocus"
          >
            <IconFocus class="ctl-fixed" aria-hidden="true" />
            <span v-if="narrowRow" class="more-label">{{
              ui.focusMode ? t('reader.focusLeave') : t('reader.focusEnter')
            }}</span>
          </button>
          <button
            v-if="readAloud.supported"
            type="button"
            class="page-theme-btn read-aloud-btn"
            data-testid="read-aloud"
            :aria-pressed="readAloud.status !== 'idle'"
            :aria-label="readAloud.status === 'idle' ? t('reader.readAloud') : t('readAloud.stop')"
            :title="readAloud.status === 'idle' ? t('reader.readAloud') : t('readAloud.stop')"
            @click="toggleReadAloud"
          >
            <IconVoice
              class="ctl-fixed"
              :speaking="readAloud.status === 'playing'"
              aria-hidden="true"
            />
            <span v-if="narrowRow" class="more-label">{{
              readAloud.status === 'idle' ? t('reader.readAloud') : t('readAloud.stop')
            }}</span>
          </button>
          <button
            type="button"
            class="page-theme-btn"
            data-testid="page-theme-toggle"
            :aria-pressed="ui.pageTheme === 'dark'"
            :aria-label="ui.pageTheme === 'dark' ? t('reader.pageLight') : t('reader.pageDark')"
            :title="ui.pageTheme === 'dark' ? t('reader.pageLight') : t('reader.pageDark')"
            @click="ui.togglePageTheme()"
          >
            <span class="morph-stack" aria-hidden="true">
              <IconDaylight
                mode="light"
                class="pt-icon"
                :class="{ off: ui.pageTheme !== 'light' }"
              />
              <IconDaylight mode="dark" class="pt-icon" :class="{ off: ui.pageTheme !== 'dark' }" />
            </span>
            <span v-if="narrowRow" class="more-label">{{
              ui.pageTheme === 'dark' ? t('reader.pageLight') : t('reader.pageDark')
            }}</span>
          </button>
          <!-- Draw on the page (ADR-054). PDF only: an EPUB's page re-flows,
               so there is no fixed place on it for a stroke to stay. -->
          <button
            v-if="book.format === 'pdf'"
            type="button"
            class="page-theme-btn"
            data-testid="draw-toggle"
            :aria-pressed="ink.drawing"
            :aria-label="ink.drawing ? t('reader.drawStop') : t('reader.draw')"
            :title="ink.drawing ? t('reader.drawStop') : t('reader.draw')"
            @click="ink.drawing ? ink.stopDrawing() : ink.startDrawing()"
          >
            <IconPen class="ctl-fixed" aria-hidden="true" />
            <span v-if="narrowRow" class="more-label">{{
              ink.drawing ? t('reader.drawStop') : t('reader.draw')
            }}</span>
          </button>
          <!-- Write on this page, no passage chosen. One per place, like the
               bookmark: when the page has one, this rereads it. -->
          <button
            type="button"
            class="page-theme-btn"
            data-testid="annotate-page"
            :aria-pressed="currentPageAnnotation !== null"
            :aria-label="
              currentPageAnnotation ? t('reader.pageAnnotation') : t('reader.annotatePage')
            "
            :title="currentPageAnnotation ? t('reader.pageAnnotation') : t('reader.annotatePage')"
            @click="annotatePage"
          >
            <IconAnnotate class="ctl-fixed" aria-hidden="true" />
            <span v-if="narrowRow" class="more-label">{{
              currentPageAnnotation ? t('reader.pageAnnotation') : t('reader.annotatePage')
            }}</span>
          </button>
        </div>
        <!-- Two things to do with a word you have just chosen, side by side:
             ask what it means, or mark it. The gloss is offered only for a
             word or a very short phrase — anything longer is a question for
             the assistant, and it is one tap away in the card itself. -->
        <Transition name="pop-fade">
          <button
            v-if="lookupWord"
            type="button"
            class="page-theme-btn"
            data-testid="lookup-word"
            :aria-label="t('reader.lookUp', { word: lookupWord })"
            :title="t('reader.lookUp', { word: lookupWord })"
            @click="askMeaning"
          >
            <IconGloss class="ctl-fixed" aria-hidden="true" />
          </button>
        </Transition>
        <Transition name="pop-fade">
          <button
            v-if="translatable"
            type="button"
            class="page-theme-btn"
            data-testid="translate-passage"
            :aria-label="t('reader.translate')"
            :title="t('reader.translate')"
            @click="askTranslation"
          >
            <IconTranslate class="ctl-fixed" aria-hidden="true" />
          </button>
        </Transition>
        <!-- And a passage just chosen can leave the book with its source:
             copied as a citation, in the style the reader picks. -->
        <Transition name="pop-fade">
          <CiteMenu
            v-if="inkPending && lastSelection"
            :make="citeSelection"
            :load-details="citeDetails"
            :save-details="saveCiteDetails"
          />
        </Transition>
        <!-- Or written about: highlighted in the standing ink, with a note. -->
        <Transition name="pop-fade">
          <button
            v-if="inkPending && lastSelection"
            type="button"
            class="page-theme-btn"
            data-testid="annotate-passage"
            :aria-label="t('reader.annotatePassage')"
            :title="t('reader.annotatePassage')"
            @click="annotatePassage"
          >
            <IconAnnotate class="ctl-fixed" aria-hidden="true" />
          </button>
        </Transition>
        <!-- The ink: one well in the colour last used, which OPENS SIDEWAYS
             into the whole palette when a passage is waiting or the reader
             asks. Not a menu over the toolbar — the row has the room, and a
             control that grows in place never covers anything. -->
        <div class="ink-wrap" :class="{ open: inkShowing }">
          <button
            type="button"
            class="page-theme-btn ink-btn"
            data-testid="ink-toggle"
            :class="{ pending: inkPending }"
            :aria-expanded="inkShowing"
            :aria-label="inkPending ? t('reader.markPassage') : t('reader.ink')"
            :title="inkPending ? t('reader.markPassage') : t('reader.ink')"
            @click="inkShowing ? dropInk() : ((inkOpen = true), (inkOpenedAt = Date.now()))"
          >
            <IconInkwell class="ctl-well" :color="ui.inkHex" full aria-hidden="true" />
          </button>
          <!-- Always in the DOM so it can grow and shrink; `inert` keeps it out
               of reach — and out of the tab order — while it is folded away. -->
          <div
            class="ink-strip"
            role="group"
            :aria-label="t('reader.inkGroup')"
            data-testid="ink-menu"
            :inert="!inkShowing"
          >
            <button
              v-for="(swatch, index) in HIGHLIGHT_COLORS"
              :key="swatch.id"
              type="button"
              class="hl-dot"
              :class="{ current: ui.inkHex === swatch.hex }"
              :title="
                inkPending
                  ? t('reader.highlightWith', { colour: t(swatch.nameKey) })
                  : t('reader.inkWith', { colour: t(swatch.nameKey) })
              "
              :aria-label="
                inkPending
                  ? t('reader.highlightIn', { colour: t(swatch.nameKey).toLowerCase() })
                  : t('reader.useInk', { colour: t(swatch.nameKey).toLowerCase() })
              "
              :data-testid="index === 0 ? 'save-highlight' : undefined"
              :data-swatch="swatch.id"
              @click="useInk(swatch.hex)"
            >
              <IconInkwell class="well" :color="swatch.hex" aria-hidden="true" />
            </button>
          </div>
        </div>
        <button
          type="button"
          class="page-theme-btn passage-idle"
          data-testid="toggle-annotations"
          :aria-pressed="sidePanel === 'annotations'"
          :aria-label="t('reader.marksPanel')"
          :title="t('reader.marksPanel')"
          @click="toggleSidePanel('annotations')"
        >
          <IconRibbon class="ctl-fixed" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="page-theme-btn passage-idle"
          data-testid="toggle-search"
          :aria-pressed="sidePanel === 'search'"
          :aria-label="t('reader.searchBook')"
          :title="t('reader.searchBook')"
          @click="toggleSidePanel('search')"
        >
          <IconSearch class="ctl-fixed" aria-hidden="true" />
        </button>
      </header>
      <!-- Book and assistant share this box: a column when the assistant is a
           drawer, a row when it is detached to the side. -->
      <div
        class="reader-body"
        :class="[`chat-${ui.chatDock}`, { 'reading-aloud': readAloud.status !== 'idle' }]"
      >
        <div
          class="reader-stage"
          :class="{ 'page-narrowed': pageNarrowed, 'reading-aloud': readAloud.status !== 'idle' }"
          :inert="chatOwnsScreen"
        >
          <ReadAloudBar v-if="readAloud.status !== 'idle' || readAloud.problem" />
          <ReturnCard
            v-if="showReturnCard && chatRef"
            :when="chatRef.awayFor"
            :price="chatRef.recapPrice"
            @ask="askReturnRecap"
            @dismiss="returnDismissed = true"
          />
          <EpubReader
            v-if="book.format === 'epub'"
            ref="readerRef"
            :book-id="book.id"
            :blob="blob"
            :initial-position="openAt ?? book.position ?? null"
            :highlights="bookHighlights"
            :page-theme="ui.pageTheme"
            :font-size="ui.fontSize"
            :font-family="ui.fontFamily"
            :spread="ui.spread"
            :flow="onPhone ? ui.flow : 'paged'"
            @position-change="onPositionChange"
            @turned="onTurned"
            @selection="onSelection"
            @section-change="onSectionChange"
            @highlight-click="onHighlightClick"
            @page-tap="onPageTap"
            @swipe="onSwipe"
            @range-change="onRangeChange"
            @page-metrics="onPageMetrics"
            @read-through="onReadThrough"
          />
          <PdfReader
            v-else
            ref="readerRef"
            :blob="blob"
            :initial-position="openAt ?? book.position ?? null"
            :highlights="bookHighlights"
            :page-theme="ui.pageTheme"
            :book-id="book.id"
            @position-change="onPositionChange"
            @turned="onTurned"
            @selection="onSelection"
            @section-change="onSectionChange"
            @highlight-click="onHighlightClick"
            @page-tap="onPageTap"
            @swipe="onSwipe"
            @page-metrics="onPageMetrics"
          />
          <PageZoneHint
            v-if="zoneHintPane"
            :pane="zoneHintPane"
            :page-theme="ui.pageTheme"
            @done="finishZoneHint"
          />
          <Transition name="chrome-fade">
            <button
              v-show="ui.chromeVisible"
              type="button"
              class="lamp-btn"
              :class="{ pulling }"
              data-testid="add-bookmark"
              :data-bookmarked="currentBookmark !== null"
              :aria-pressed="currentBookmark !== null"
              :aria-label="currentBookmark ? t('reader.bookmarkRemove') : t('reader.bookmarkAdd')"
              @click="pullLamp"
            >
              <i class="lamp-thread" aria-hidden="true"></i>
              <IconLamp class="lamp-icon" :lit="currentBookmark !== null" />
              <i class="pull-cord" aria-hidden="true">
                <i class="cord-line"></i>
                <i class="cord-bead"></i>
              </i>
              <!-- The tip names what the lamp DOES; the fold shows the state. -->
              <span class="lamp-tip">{{ t('reader.bookmark') }}</span>
            </button>
          </Transition>
          <!-- The rail the lamp hangs from carries what there is to know about
             the book: its name, where you are in it, and what it has cost.
             Quiet enough to ignore while reading, and it costs no height —
             the rail was already there to hang the lamp in. -->
          <Transition name="chrome-fade">
            <PageRail
              v-show="ui.chromeVisible"
              :title="book.title"
              :page-count-label="pageCountLabel"
              :read-fraction="readFraction"
              :spend-label="formatUsd(spend.totalForBook(book.id), language.code)"
              :spend-estimated="spend.hasEstimatedForBook(book.id)"
              :cue="jumpCue"
              :quiet="inkShowing"
            />
          </Transition>
          <PageDogEar :marked="currentBookmark !== null" :exit="foldExit" />
          <!-- One slot, one panel: Bookmarks and Search take turns here, below
             the toolbar so the buttons that summon them stay reachable. -->
          <div class="side-slot">
            <!-- One at a time, and the outgoing one is gone before the next
               arrives: two panels dissolving through each other in the same
               slot would be a smear, not a change. -->
            <Transition name="panel-rise" mode="out-in">
              <SearchPanel
                v-if="sidePanel === 'search'"
                :book="book"
                :blob="blob"
                @jump="onSearchJump"
                @close="sidePanel = null"
              />
              <WordLookup
                v-else-if="sidePanel === 'lookup'"
                @ask="onLookupAsk"
                @close="closeLookup"
              />
              <AnnotationsPanel
                v-else-if="sidePanel === 'annotations'"
                :book-id="book.id"
                :format="book.format"
                :book="book"
                :blob="blob"
                :current-section="currentSectionIndex"
                :cite="citeAs"
                :cite-details="citeDetails"
                :save-cite-details="saveCiteDetails"
                @jump="onJumpTo"
                @ask="onAskAbout"
                @replay="onReplayQuiz"
                :start-on="panelStartOn"
                @annotate="
                  (id, from) => {
                    panelStartOn = from
                    annotating.start({ kind: 'mark', id }, 'annotations')
                  }
                "
                @save="saveMarks"
                @close="sidePanel = null"
              />
              <AnnotationSheet
                v-else-if="sidePanel === 'annotate' && annotating.sheet.value"
                :key="annotating.sheet.value.key"
                :quote="annotating.sheet.value.quote"
                :place="annotating.sheet.value.place"
                :initial="annotating.sheet.value.initial"
                :can-delete="annotating.sheet.value.canDelete"
                :where="annotating.sheet.value.where"
                :start-drawing="annotating.sheet.value.startDrawing"
                :book-model-id="book.modelId ?? null"
                @save="annotating.save"
                @remove="annotating.remove"
                @close="annotating.cancel"
              />
            </Transition>
          </div>
        </div>
        <Transition name="pop-fade">
          <div
            v-if="editingHl"
            class="hl-editor"
            data-testid="hl-editor"
            role="dialog"
            :aria-label="t('reader.editHighlight')"
            :style="{ left: `${editingHl.x}px`, top: `${editingHl.y}px` }"
          >
            <button
              v-for="swatch in HIGHLIGHT_COLORS"
              :key="swatch.id"
              type="button"
              class="hl-dot"
              :class="{ current: (editingColor ?? '') === swatch.hex }"
              :title="t('reader.recolour', { colour: t(swatch.nameKey) })"
              :aria-label="t('reader.recolourTo', { colour: t(swatch.nameKey).toLowerCase() })"
              :data-testid="`hl-recolor-${swatch.id}`"
              @click="recolorEditingHl(swatch.hex)"
            >
              <IconInkwell class="well" :color="swatch.hex" aria-hidden="true" />
            </button>
            <i class="hl-editor-sep" aria-hidden="true"></i>
            <button
              type="button"
              class="hl-editor-x"
              :class="{ current: editingAnnotated }"
              data-testid="hl-editor-annotate"
              :aria-label="t('reader.annotateHighlight')"
              :title="t('reader.annotateHighlight')"
              @click="annotateEditingHl"
            >
              <IconAnnotate class="hl-editor-x-icon" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="hl-editor-x"
              data-testid="hl-editor-remove"
              :aria-label="t('reader.removeHighlight')"
              :title="t('reader.removeHighlight')"
              @click="removeEditingHl"
            >
              <IconClose class="hl-editor-x-icon" aria-hidden="true" />
            </button>
          </div>
        </Transition>
        <ChatOverlay
          ref="chatRef"
          :book="book"
          :blob="blob"
          :current-section-index="currentSectionIndex"
          :read-through="readThrough"
          :visited-sections="book.visitedSections ?? []"
          :selection="lastSelection"
          :place-label="placeLabel"
          :previous-visit-at="previousVisitAt"
          :notes-up-to="notesUpTo"
          @model-change="onModelChange"
          @jump="onJumpTo"
          @clear-selection="lastSelection = null"
          @resized="refitReader"
        />
      </div>
    </template>
    <p v-else>{{ t('reader.loading') }}</p>
  </section>
</template>

<style scoped>
.reader {
  position: relative;
  display: flex;
  flex-direction: column;
  height: calc(100vh - 3.6rem);
  max-width: 58rem;
  margin: 0 auto;
  padding: 0.6rem clamp(1rem, 3vw, 1.5rem) 1rem;
  /* No transition on the width (2026-11-23): the book can only be re-laid out
     once its pane stops moving, so a 280 ms slide was 280 ms more of blank
     paper each time the assistant docked or left. Snapping, the text is back
     in about the time of the drawer's. */
}
/* Detached, the assistant takes horizontal room — so the reader is allowed
   more of it, rather than halving the book to make space. */
.reader:has(.chat-side [data-dock='side']) {
  max-width: 92rem;
}
/* Book and assistant share this box; the assistant claims its own share, so
   the book is RESIZED rather than covered — the reason to have an assistant
   inside the book at all. */
.reader-body {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  position: relative;
}
.reader-body.chat-drawer {
  flex-direction: column;
}
.reader-body.chat-side {
  flex-direction: row;
}
.reader > p {
  color: var(--text-dim);
}
.reader-header {
  display: flex;
  align-items: center;
  /* Controls only, and they sit at the right — the book's own details are on
     the rail below, where the lamp already was. */
  justify-content: flex-end;
  gap: 0.55rem;
  flex-wrap: wrap;
  padding-bottom: 0.55rem;
  margin-bottom: 0.55rem;
  border-bottom: 1px solid var(--hair-soft);
}
.reader-header :deep(button) {
  font-size: 0.6rem;
  padding: 0.5em 0.9em;
  white-space: nowrap;
}
/* Doubled selector so this outguns `.reader-header button`'s text padding —
   an icon button centers geometry, not glyphs. */
.reader-header :deep(.page-theme-btn) {
  display: grid;
  place-items: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  letter-spacing: 0;
  border-radius: 50%;
  color: var(--text-dim);
}
.reader-header :deep(.page-theme-btn:hover),
.reader-header :deep(.page-theme-btn[aria-pressed='true']) {
  color: var(--gold);
  border-color: var(--hair);
}
.morph-stack {
  position: relative;
  width: 16px;
  height: 16px;
  display: block;
}
.pt-icon {
  position: absolute;
  inset: 0;
  width: 16px;
  height: 16px;
  display: block;
  transition:
    opacity 0.2s ease,
    transform 0.24s var(--ease-wipe);
}
.pt-icon.off {
  opacity: 0;
  transform: rotate(-70deg) scale(0.7);
  pointer-events: none;
}
.ctl-fixed {
  width: 16px;
  height: 16px;
  display: block;
}
/* A finger-wide button (main.css) with a pencil-wide icon looks empty. */
@media (pointer: coarse) {
  .ctl-fixed {
    width: 20px;
    height: 20px;
  }
}

/* ————— the row on a wider screen: the group is part of it —————
   The tools that fold into "⋯" on a phone sit in their usual places: page
   view first, then the text menu, then focus, read aloud, the page's light. */
.more-tools:not(.folded) {
  display: contents;
}
.more-tools:not(.folded) [data-testid='spread-toggle'] {
  order: -2;
}
.reader-header .type-tool {
  order: -1;
}

/* ————— a phone's row (under 600px, 2026-12-05) —————
   Every tool a finger wide (main.css), so only those reached for while
   reading stay in the row: the text menu, ink, bookmarks, search, and "⋯"
   at the end, which opens the rest as labelled rows. A chosen passage brings
   its own (Cite, the gloss, translate); while it waits the text menu steps
   aside to make room, and comes back once it is marked or let go. The ink's
   colours open on a row of their own, under the tools. */
@media (max-width: 599px) {
  .reader-header {
    position: relative;
    gap: 0.4rem;
  }
  .reader-header .type-tool {
    order: 0;
  }
  .reader-header.passage-chosen .passage-idle {
    display: none;
  }
  .more-toggle {
    order: 10;
  }
  .more-dots {
    display: inline-flex;
    gap: 3px;
  }
  .more-dots i {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentColor;
  }
  .more-tools.folded {
    display: none;
  }
  .more-tools.folded.open {
    position: absolute;
    top: calc(100% + 0.2rem);
    inset-inline-end: 0;
    z-index: 45;
    display: flex;
    flex-direction: column;
    min-width: 14rem;
    padding: 0.35rem;
    background: var(--bg-panel);
    border: 1px solid var(--hair);
    border-radius: 4px;
    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
  }
  /* In the menu, a tool is a row: its icon, then what it does. */
  .reader-header .more-tools.folded :deep(.page-theme-btn) {
    width: 100%;
    height: auto;
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.75rem;
    padding: 0 0.7rem;
    border: 0;
    border-radius: 3px;
    background: none;
  }
  .reader-header .more-tools.folded :deep(.page-theme-btn:hover),
  .reader-header .more-tools.folded :deep(.page-theme-btn:focus-visible) {
    background: var(--bg-raise);
  }
  .more-label {
    font-family: var(--font-serif);
    font-size: 0.98rem;
    letter-spacing: 0;
    text-transform: none;
    color: var(--text);
  }
  /* The colours open ABOVE the tools, over the top bar. A phone's row has
     no room for the passage tools and five finger-wide wells together;
     hung under the row they fell on the very words being marked, and a
     second row would move those words as they were chosen. Over the app's
     title nothing is lost for the moment it takes to pick a colour. */
  .reader-header .ink-wrap.open .ink-strip {
    position: absolute;
    bottom: calc(100% + 0.35rem);
    inset-inline-end: 0;
    /* Over the top bar (70), under the assistant when it owns the screen (90). */
    z-index: 75;
    max-width: none;
    padding: 0.3rem 0.45rem;
    gap: 0.4rem;
    background: var(--bg-panel);
    border: 1px solid var(--hair);
    border-radius: 999px;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.4);
  }
  /* In focus mode the tools slide in at the very top of the screen, over the
     page already: there is nothing above them, so the colours hang below. */
  .reader-header.peek .ink-wrap.open .ink-strip {
    bottom: auto;
    top: calc(100% + 0.35rem);
  }
}

/* ————— focus mode: the book, the whole window, nothing else ————— */
.reader.focus {
  max-width: none;
  padding: 0.6rem clamp(0.75rem, 2vw, 1.25rem);
}
/* With every scrap of chrome gone the reader owns the full window height. */
.reader.focus.chrome-hidden {
  height: 100dvh;
}
.reader.chrome-hidden :deep(.controls),
.reader.chrome-hidden :deep(.chat-toggle) {
  display: none;
}
/* The assistant's button sits at the right end of the pager row (see
   ChatOverlay) rather than floating over the page, so the row leaves it the
   width. The two live in different components, which is why the room has to be
   reserved from the box that holds them both — and why the button MEASURES
   itself and publishes what it needs here rather than the row guessing. The
   guess was 8.6rem, which is "Ask the book" in English; "Pregunta al libro"
   is wider and landed on top of "Siguiente". The fallback stands only for the
   frame before the first measurement. */
.reader-stage :deep(.controls) {
  padding-inline-end: var(--chat-plate-room, 8.6rem);
}
.reader-stage {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  /* A slim rail above the page for hanging things: the lamp dangles here and
     only its base kisses the page's top edge. */
  --page-top: 3.1rem;
  padding-top: var(--page-top);
  /* How far in from the stage the PAGE begins. Zero while the page fills the
     stage; in single-page mode the pane narrows to --page-measure and centres,
     and anything hung on the page's corner has to follow it there. */
  --page-inset: 0px;
}
.reader-stage.page-narrowed {
  --page-inset: max(0px, (100% - var(--page-measure)) / 2);
}
.reader.chrome-hidden .reader-stage {
  --page-top: 0.4rem;
}

/* The shared slot the two reader panels occupy. Owning the geometry here —
   rather than letting each panel fix itself to a guessed viewport offset —
   is what keeps them off the toolbar when the header wraps, and what makes
   "they never overlap" a fact of the layout instead of a rule to remember. */
.side-slot {
  position: absolute;
  top: 0.35rem;
  inset-inline-end: 0.75rem;
  z-index: 40;
  width: min(24rem, calc(100% - 1.5rem));
}

/* ————— one row of chrome on a wide screen (DES-07) —————
   The tools used to have a row to themselves above the book's name, place
   and cost — two rows of chrome before the first word. Wide enough, the
   tools move onto the rail's row, at its far end; the place and the cost
   share the middle; the name keeps the start. With the assistant docked to
   the side too (since 2026-11-23): it used to drop the tools to a row of
   their own, so opening it pushed the whole book down a row and closing it
   pulled it back up. Now the assistant starts level with the page, under
   the tools, and nothing above the page moves.
   With a pointer only: on a touch tablet the tools are a finger wide each
   (main.css) and no longer fit beside the name, place and cost — they keep
   the row of their own they have in portrait (2026-12-05). */
@media (min-width: 900px) and (pointer: fine) {
  .reader .reader-header:not(.peek) {
    position: absolute;
    top: 0.72rem;
    inset-inline-end: clamp(1rem, 3vw, 1.5rem);
    z-index: 25;
    margin: 0;
    padding: 0 0 0 0.6rem;
    border-bottom: 0;
    /* Over the rail, cleanly, when the ink opens sideways into the middle. */
    background: var(--bg);
    box-shadow: -0.8rem 0 0.8rem -0.4rem var(--bg);
  }
  [dir='rtl'] .reader .reader-header:not(.peek) {
    padding: 0 0.6rem 0 0;
    box-shadow: 0.8rem 0 0.8rem -0.4rem var(--bg);
  }
  .reader .side-slot {
    top: 2.9rem;
  }
  /* Docked to the side, the assistant begins where the page begins — the
     rail's row above both is the tools'. 3.1rem is the stage's --page-top. */
  .reader-body.chat-side :deep(.chat-root.dock-side) {
    margin-block-start: 3.1rem;
    height: calc(100% - 3.1rem);
  }
}

/* ————— the reading lamp: bookmark as a lantern hung over the page ————— */
.lamp-btn {
  /* The page's LEADING top corner — the trailing side belongs to the
     bookmarks/search panels. The lamp hangs over the page, so it rides the
     page's inset, and it mirrors with the reader's language. */
  position: absolute;
  top: -0.3rem;
  inset-inline-start: calc(var(--page-inset, 0px) + clamp(1.2rem, 5%, 2.6rem));
  /* Over the rail's gold progress line (z-index 20, and later in the page),
     not under it: the lamp hangs IN FRONT of the line it hangs from. */
  z-index: 21;
  --lamp-face: var(--bg);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text-faint);
  cursor: pointer;
  transition: color 0.25s ease;
}
.lamp-btn:hover,
.lamp-btn:focus-visible {
  color: var(--gold-mid);
}
.lamp-btn[data-bookmarked='true'] {
  color: var(--gold);
}
.lamp-thread {
  width: 1px;
  height: 22px;
  background: linear-gradient(to bottom, transparent, currentColor);
  opacity: 0.7;
  transform-origin: top center;
}
.lamp-icon {
  width: 30px;
  height: 36px;
  display: block;
  transform-origin: top center;
  transition: filter 0.45s ease;
}
.lamp-btn[data-bookmarked='true'] .lamp-icon {
  filter: drop-shadow(0 0 7px rgba(240, 174, 47, 0.8));
}

/* ————— the pull chain: an old lamp is switched by yanking its cord ————— */
.pull-cord {
  position: absolute;
  /* Hangs from the shade's right shoulder: below thread (22px) + most of the
     icon, nudged right of the lamp's centerline. */
  top: 47px;
  left: calc(50% + 8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
}
.cord-line {
  width: 1px;
  height: 9px;
  background: linear-gradient(to bottom, currentColor, currentColor 60%, transparent 95%);
  opacity: 0.65;
  transform-origin: top center;
}
.cord-bead {
  width: 5px;
  height: 5px;
  margin-top: -1px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.85;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
.lamp-btn[data-bookmarked='true'] .cord-bead {
  background: var(--gold);
  box-shadow: 0 0 5px rgba(240, 174, 47, 0.7);
}

/* The yank: cord stretches down, lamp dips and sways on its thread, then
   everything springs back with a little overshoot. Class toggle + keyframes —
   never <Transition> for this (see LESSONS). */
.lamp-btn.pulling .cord-line {
  animation: cord-stretch 0.55s cubic-bezier(0.3, 0, 0.3, 1);
}
.lamp-btn.pulling .cord-bead {
  animation: bead-yank 0.55s cubic-bezier(0.3, 0, 0.3, 1);
}
.lamp-btn.pulling .lamp-icon {
  animation: lamp-dip 0.55s cubic-bezier(0.3, 0, 0.3, 1);
}
.lamp-btn.pulling .lamp-thread {
  animation: thread-stretch 0.55s cubic-bezier(0.3, 0, 0.3, 1);
}
@keyframes cord-stretch {
  35% {
    transform: scaleY(1.9);
  }
  60% {
    transform: scaleY(0.85);
  }
  80% {
    transform: scaleY(1.06);
  }
}
@keyframes bead-yank {
  35% {
    transform: translateY(11px);
  }
  60% {
    transform: translateY(-2px);
  }
  80% {
    transform: translateY(1px);
  }
}
@keyframes lamp-dip {
  35% {
    transform: translateY(3px) rotate(3.5deg);
  }
  60% {
    transform: translateY(-1px) rotate(-2.5deg);
  }
  80% {
    transform: rotate(1deg);
  }
}
@keyframes thread-stretch {
  35% {
    transform: scaleY(1.14);
  }
  60% {
    transform: scaleY(0.96);
  }
}

.lamp-tip {
  /* Out of flow so its width can never shove the lamp sideways, and beside
     the lantern rather than beneath it — below is the page, where the
     bookmarked corner folds down. */
  position: absolute;
  top: 2.4rem;
  left: calc(100% + 0.5rem);
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 0.54rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--text-faint);
  opacity: 0;
  transform: translate(-5px, -50%);
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
  pointer-events: none;
}
.lamp-btn:hover .lamp-tip,
.lamp-btn:focus-visible .lamp-tip {
  opacity: 1;
  transform: translate(0, -50%);
}
.lamp-btn[data-bookmarked='true'] .lamp-tip {
  color: var(--gold);
}

/* ————— round-belly inkwells (shared by both floating popovers) ————— */
.hl-word {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--text-faint);
  margin-inline-end: 0.15rem;
}
.hl-dot .well {
  width: 100%;
  height: 100%;
  display: block;
}
.hl-dot :deep(.ink) {
  transition: transform 0.35s ease;
}
.hl-dot:hover {
  transform: translateY(-2px);
  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.4));
}
.hl-dot:hover :deep(.ink) {
  transform: translateY(-3.4px);
}

/* ————— the ink: one well that opens sideways into the palette —————
   It lives in the toolbar, and not over the selected words, because that is
   where the phone's own copy/translate bar lands — and that bar is browser
   chrome, which no z-index of ours can rise above. It opens in PLACE rather
   than as a menu: the row is right-aligned with room to its left, so growing
   sideways covers nothing and needs no popover to be fitted to a screen. */
/* One ring around the whole thing: closed it is the circle every other
   control wears; open it stretches into a pill that holds the palette, so the
   colours read as the well's own contents rather than as a row parked beside
   it. The ring therefore belongs to the WRAP — the button inside gives up its
   own border, and the states (hover, waiting) move up with it. */
.ink-wrap {
  display: flex;
  align-items: center;
  /* No gap: closed, it would hold the ring open into an oval. The breathing
     room between the well and the palette lives INSIDE the strip, where it is
     folded away with it. */
  gap: 0;
  height: 1.9rem;
  padding: 0 0.14rem;
  border: 1px solid var(--hair-soft);
  border-radius: 999px;
  transition:
    border-color 0.22s ease,
    color 0.22s ease;
}
.ink-wrap:hover,
.ink-wrap.open {
  border-color: var(--hair);
}
.ink-wrap.pending {
  border-color: var(--gold);
}
.reader-header .ink-btn {
  width: 1.48rem;
  height: 1.48rem;
  border: 0;
  background: none;
}
.reader-header .ink-btn:hover,
.reader-header .ink-btn.pending {
  border: 0;
}
.ctl-well {
  width: 17px;
  height: 20px;
  display: block;
}
/* The toolbar well is drawn brim-full (see IconInkwell's `full`): at 16-odd
   pixels a half-filled jar reads as an empty one. */
.ink-strip {
  display: flex;
  align-items: center;
  gap: 0.28rem;
  /* Folded away by width, not by v-if, so the two states are one animation
     and nothing is measured or positioned. */
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  transition:
    max-width 0.3s var(--ease-wipe, ease),
    opacity 0.2s ease;
}
.ink-wrap.open .ink-strip {
  /* The breathing room appears with the strip: a padding that lived here all
     the time would hold the closed ring open by its own width. */
  padding-inline-start: 0.28rem;
  max-width: 12rem;
  opacity: 1;
}
/* Touch: five finger-wide wells are wider than the pencil-sized strip, and
   the ring stands as tall as the buttons it holds. */
@media (pointer: coarse) {
  .ink-wrap {
    height: 44px;
  }
  .ink-wrap.open .ink-strip {
    max-width: 20rem;
  }
}
.reader-header .ink-strip .hl-dot {
  flex-shrink: 0;
  width: 1.15rem;
  /* As tall as the buttons beside it: the well is small, but the thing a
     thumb has to hit does not have to be. Height is free here — the row is
     already this tall — where width is the thing in short supply. */
  height: 1.9rem;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition:
    transform 0.2s ease,
    filter 0.2s ease;
}
.reader-header .ink-strip .well {
  width: 1.15rem;
  height: 1.4rem;
}
.reader-header .ink-strip .hl-dot.current {
  filter: drop-shadow(0 0 4px rgba(240, 174, 47, 0.7));
}

/* A phone's toolbar has room for the strip, but not much: the icons close
   ranks and the wells run narrower. And the row is forbidden to wrap — a
   second row would push the book down and re-flow it mid-selection — so on a
   screen too narrow even for that, the strip scrolls instead of wrapping. */
@media (max-width: 640px) {
  .reader-header {
    gap: 0.4rem;
    flex-wrap: nowrap;
  }
  .reader-header > * {
    flex-shrink: 0;
  }
  .ink-wrap {
    min-width: 0;
    flex-shrink: 1;
  }
  .ink-strip {
    gap: 0.2rem;
  }
  .ink-wrap.open .ink-strip {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .reader-header .ink-strip .hl-dot,
  .reader-header .ink-strip .well {
    width: 1rem;
  }
  /* Choosing a colour, the voice steps aside to give the wells their room
     (while it reads, the player at the foot of the page has its own stop). */
  .reader-header.ink-open .read-aloud-btn {
    display: none;
  }
}
/* Narrower still: the icons close ranks again and the wells run to their
   smallest, which is what keeps all five in view on a 360px phone. */
@media (max-width: 380px) {
  .reader-header {
    gap: 0.3rem;
  }
  .reader-header :deep(.page-theme-btn) {
    width: 1.75rem;
    height: 1.75rem;
  }
  .reader-header .ink-strip .hl-dot,
  .reader-header .ink-strip .well {
    width: 0.9rem;
  }
}

/* Focus mode: the toolbar returns over the page, not into the layout. */
.reader-header.peek {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 30;
  margin-bottom: 0;
  padding: 0.5rem clamp(0.75rem, 2vw, 1.25rem);
  background: var(--bg);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.5);
}

/* ————— in-book highlight editor: recolor or snuff out a wash ————— */
.hl-editor {
  position: fixed;
  z-index: 55;
  transform: translate(-50%, calc(-100% - 12px));
  display: flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.4rem 0.5rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
}
.hl-editor .hl-dot {
  width: 1.2rem;
  height: 1.45rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition:
    transform 0.2s ease,
    filter 0.2s ease;
}
.hl-editor .hl-dot.current {
  filter: drop-shadow(0 0 4px rgba(240, 174, 47, 0.7));
}
.hl-editor-sep {
  width: 1px;
  height: 1.1rem;
  background: var(--hair);
  margin: 0 0.15rem;
}
.hl-editor-x {
  display: grid;
  place-items: center;
  width: 1.45rem;
  height: 1.45rem;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: none;
  color: var(--text-faint);
}
.hl-editor-x:hover:not(:disabled) {
  color: var(--danger);
  border-color: var(--hair-soft);
  background: none;
}
.hl-editor-x-icon {
  width: 12px;
  height: 12px;
  display: block;
}
/* A phone reading aloud: the player takes the row under the page (the voice
   turns the pages, so the contents can wait) instead of covering the page's
   last two lines — where the sentence being read is often lit. */
@media (max-width: 640px) {
  .reader-stage.reading-aloud :deep(.controls) {
    visibility: hidden;
  }
  /* The assistant's plate shares that row; while the voice reads, the row is
     the player's. Stopping brings the plate back. */
  .reader-body.reading-aloud :deep(.chat-toggle) {
    visibility: hidden;
  }
}
</style>
