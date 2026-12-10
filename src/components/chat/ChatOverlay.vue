<script setup lang="ts">
/**
 * The assistant that lives inside the book.
 *
 * It is a DRAWER across the reader by default, not a card in the corner: the
 * book stays visible above it, which is the whole reason to have an assistant
 * in the book rather than a tab beside it. Detaching moves it to a right-hand
 * column, trading the book's width for its full height — the better trade on a
 * wide screen. Either way the reader drags the shared edge to say how much
 * room the conversation gets, and that choice is remembered per dock.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { formatEstimate, type ScopeEstimate } from '@/lib/scopeEstimate'
import { costLabel, formatUsd, spendSince, type AnswerCost } from '@/lib/cost'
import { buildConversationMarkdown, type ExportTurn } from '@/lib/chatExport'
import { marksFilename } from '@/lib/marksExport'
import { saveFile } from '@/services/download'
import { needsConfirmation } from '@/lib/spendCap'
import { fitBlocksToBudget } from '@/lib/tokens'
import { historyBudget } from '@/lib/history'
import type { ReadThrough } from '@/lib/scopeCut'
import { setupFailure } from '@/lib/failure'
import { useI18n, type MessageKey } from '@/i18n'
import { conversationWordsIn, failureWordsIn } from '@/i18n/bundles'
import { useLanguageStore } from '@/stores/language'
import { type Opening, type Reference } from '@/lib/prompt'
import {
  awayPhrase,
  chooseOpenings,
  daysBetween,
  offerReturnRecap,
  openingById,
} from '@/lib/openings'
import {
  composeQuizPrompt,
  composeQuizRequest,
  quizTypicalReplyTokens,
  type QuizSetup,
} from '@/lib/quiz'
import { useQuizStore } from '@/stores/quiz'
import type { KeptQuiz } from '@/lib/quizPlay'
import QuizRunner from '@/components/chat/QuizRunner.vue'
import type { CitationSource } from '@/lib/citation'
import type { BookMeta } from '@/lib/types'
import { useAnnotationsStore } from '@/stores/annotations'
import { formatReaderNotes, notesInScope, type NotesBlock } from '@/lib/readerNotes'
import { estimateTokens } from '@/lib/tokens'
import { useChatStore } from '@/stores/chat'
import { useSpendStore } from '@/stores/spend'
import { useChatScope, type ContextChoice } from '@/composables/useChatScope'
import { useResizableDock } from '@/composables/useResizableDock'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'
import { CHAT_SIZE_MAX, CHAT_SIZE_MIN } from '@/stores/ui'
import AssistantTrouble from '@/components/chat/AssistantTrouble.vue'
import ChatMessage from '@/components/chat/ChatMessage.vue'
import { useQuizHistoryStore } from '@/stores/quizHistory'
import { useQuizNote } from '@/composables/useQuizNote'
import type { QuizRecord } from '@/lib/quizHistory'
import ChatHeader from '@/components/chat/ChatHeader.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import QuizSheet from '@/components/chat/QuizSheet.vue'
import CardsSheet from '@/components/chat/CardsSheet.vue'
import { composeCardsRequest, cardsTypicalReplyTokens, type CardsSetup } from '@/lib/cards'
import { useCardsStore } from '@/stores/cards'
import type { ScopeOption } from '@/components/chat/ScopePicker.vue'

const props = defineProps<{
  book: BookMeta
  blob: Blob
  currentSectionIndex: number
  /** Where the page on screen ends; "so far" is cut there (lib/scopeCut). */
  readThrough?: ReadThrough | null
  /** Sections the reader has opened, so a skipped introduction stays out. */
  visitedSections?: readonly number[]
  selection: string | null
  /** Label for where the reader is, e.g. "Page 12" — shown in the header. */
  placeLabel?: string
  /** When this book was open before this visit (ms), for "Where was I?". */
  previousVisitAt?: number | null
  /** How far the reader has read, as a mark's position: the reader's own
   *  annotations past it stay out of a spoiler-safe question (ADR-056). */
  notesUpTo?: string | null
}>()

const emit = defineEmits<{
  modelChange: [modelId: string | null]
  jump: [position: string, quote?: string | null, claim?: string | null]
  clearSelection: []
  /** The panel changed size on its own (the quiz sheet asks for room). */
  resized: []
}>()

const chat = useChatStore()
const spendStore = useSpendStore()
const settings = useSettingsStore()
const language = useLanguageStore()
const { t } = useI18n()
const ui = useUiStore()
const annotations = useAnnotationsStore()

const open = computed({
  get: () => ui.chatOpen,
  set: (value: boolean) => ui.setChatOpen(value),
})
const question = ref('')
const contextChoice = ref<ContextChoice>('section')
const contextWarning = ref<string | null>(null)
const composerRef = ref<{ focus: () => void } | null>(null)
const scrollRef = ref<HTMLDivElement | null>(null)
/** Positions of the reference blocks sent with each user turn, by turn index. */

const messages = computed(() => chat.messagesFor(props.book.id))
const configured = computed(
  () => settings.apiKey.trim().length > 0 && settings.modelId.trim().length > 0,
)
const sectionNoun = computed(() =>
  props.book.format === 'pdf' ? t('chat.scopeSectionPage') : t('chat.scopeSectionChapter'),
)
/**
 * The scope, as a row of choices each priced for the question as typed
 * (DES-18). Five estimates per keystroke: the sections' token counts are
 * cached (useChatScope), so each is a sum, not a count.
 */
const scopeOptions = computed<ScopeOption[]>(() => {
  const sectionShort =
    props.book.format === 'pdf' ? t('chat.scopeShortPage') : t('chat.scopeShortChapter')
  const choices: [ContextChoice, string, string][] = [
    ['none', t('chat.scopeShortNone'), t('chat.scopeNone')],
    ['selection', t('chat.scopeShortSelection'), t('chat.scopeSelection')],
    ['section', sectionShort, sectionNoun.value],
    ['book-so-far', t('chat.scopeShortSoFar'), t('chat.scopeSoFar')],
    ['whole-book', t('chat.scopeShortWhole'), t('chat.scopeWhole')],
  ]
  return choices.map(([value, label, title]) => {
    const priced = estimateFor(value, question.value)
    return {
      value,
      label,
      title,
      price: priced.costUsd === null ? '' : formatUsd(priced.costUsd, language.code),
      disabled: value === 'selection' && !props.selection,
      over: priced.overBudget,
      risky: value === 'whole-book',
    }
  })
})

/* ————— what answers cost (FEAT-04) ————— */

/** "$0.0018 · gpt-4o-mini" on an answer's turn head. */
function costLabelFor(cost: AnswerCost | undefined): string | undefined {
  return cost ? costLabel(cost, language.code) : undefined
}

/** The conversation as a markdown file, as the reader saw it (FEAT-03). */
function saveConversation(): void {
  const turns: ExportTurn[] = messages.value.map((message) =>
    message.role === 'user'
      ? {
          role: 'user',
          text: openingLabel(message.openingId) ?? message.content,
          ...(message.referenceLabels ? { references: message.referenceLabels } : {}),
        }
      : {
          role: 'assistant',
          text: message.content,
          ...(message.cost ? { cost: costLabel(message.cost, language.code) } : {}),
          ...(message.interrupted === true ? { interrupted: true } : {}),
        },
  )
  const markdown = buildConversationMarkdown(
    { title: props.book.title, author: props.book.author },
    turns,
    Date.now(),
    language.code,
    conversationWordsIn(language.code),
  )
  void saveFile(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    marksFilename(props.book.title, 'conversation'),
  )
}

/** What this book's conversation has cost since it was opened this time. */
const visitStart = Date.now()
const visitSpend = computed(() => spendSince(spendStore.records, props.book.id, visitStart))
const visitSpendLabel = computed(
  () =>
    `${visitSpend.value.approximate ? '≈' : ''}${formatUsd(visitSpend.value.usd, language.code)}`,
)

/** What is missing before a question can be asked at all. */
const setupNeeded = computed(() =>
  setupFailure(
    settings.apiKey.trim().length > 0,
    settings.modelId.trim().length > 0,
    failureWordsIn(language.code),
  ),
)

void chat.ensureLoaded(props.book.id)
void settings.loadModels()

/**
 * How much room the pager row must leave for this plate.
 *
 * The plate sits at the end of that row but is drawn from here, so the row
 * cannot measure it — and a width hard-coded from the English "Ask the book"
 * puts the Spanish "Pregunta al libro" on top of "Siguiente". The button
 * measures itself and publishes the room it needs (its width plus the gap on
 * either side) to the box that holds them both, where the row's own CSS reads
 * it. Zero when the panel is open: there is no plate to make room for.
 */
const toggleRef = ref<HTMLButtonElement | null>(null)
const PLATE_GAP_REM = 1.8
let plateWatcher: ResizeObserver | null = null

function publishPlateRoom(width: number | null): void {
  const host = rootRef.value?.parentElement
  if (!host) return
  host.style.setProperty(
    '--chat-plate-room',
    width === null ? '0px' : `calc(${Math.ceil(width)}px + ${PLATE_GAP_REM}rem)`,
  )
}

watch(toggleRef, (element) => {
  plateWatcher?.disconnect()
  plateWatcher = null
  if (!element) {
    publishPlateRoom(null)
    return
  }
  // offsetWidth, not the entry's contentRect: the plate has 0.9em of padding
  // on each side and a border, and a reservation made from the CONTENT box is
  // short by exactly those — which is a plate resting against "Siguiente"
  // rather than beside it.
  plateWatcher = new ResizeObserver(() => publishPlateRoom(element.offsetWidth))
  plateWatcher.observe(element)
  publishPlateRoom(element.offsetWidth)
})

/**
 * What the reader is typing ON. The placeholder carries the Enter/Shift+Enter
 * hint, which is three wasted lines of a phone's composer and advice nobody
 * with a touch keyboard can take.
 */
const typedOn = ref<'keyboard' | 'touch'>('keyboard')
const coarse = window.matchMedia?.('(hover: none)')
function readPointer(): void {
  typedOn.value = coarse?.matches ? 'touch' : 'keyboard'
}
readPointer()
coarse?.addEventListener('change', readPointer)

function openPanel(): void {
  open.value = true
  void nextTick(() => composerRef.value?.focus())
}

/* ————————————————————————— models ————————————————————————— */

const bookModelChoice = computed({
  get: () => props.book.modelId ?? '',
  set: (value: string) => emit('modelChange', value.length > 0 ? value : null),
})

const effectiveModel = computed(() => settings.modelById(props.book.modelId ?? settings.modelId))

// What the question carries and what that costs (composables/useChatScope).
const {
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
} = useChatScope({
  extraReferenceTokens: (choice) => {
    const block = notesFor(choice)
    return block.count > 0 ? estimateTokens(block.text) : 0
  },
  book: () => props.book,
  blob: () => props.blob,
  selection: () => props.selection,
  currentSectionIndex: () => props.currentSectionIndex,
  readThrough: () => props.readThrough ?? null,
  visitedSections: () => props.visitedSections,
  messages,
  model: effectiveModel,
  choice: contextChoice,
  open,
})

/* ————— the reader's annotations, sent with a question (ADR-056) ————— */

const NO_NOTES: NotesBlock = { text: '', count: 0, dropped: 0 }

/** The annotations a question with this scope may carry — those already read,
 *  or all of them when the whole book is open. */
function notesInReach(choice: ContextChoice) {
  const upTo = choice === 'whole-book' ? null : (props.notesUpTo ?? '')
  // Not knowing where the reader is is not permission to send everything.
  if (upTo === '') return []
  return notesInScope(annotations.annotationsFor(props.book.id), props.book.format, upTo)
}

function notesFor(choice: ContextChoice): NotesBlock {
  if (!settings.notesToAssistant) return NO_NOTES
  const notes = notesInReach(choice)
  return notes.length > 0 ? formatReaderNotes(notes, props.book.format) : NO_NOTES
}

/** How many there are to send with the scope in the menu: the switch shows only then. */
const notesCount = computed(() => notesInReach(contextChoice.value).length)

const withNotes = computed({
  get: () => settings.notesToAssistant,
  set: (value: boolean) => {
    settings.notesToAssistant = value
  },
})

/** Said when earlier exchanges stay behind, so a follow-up about them is not a surprise. */
const historyNote = computed(() => {
  if (sentHistory.value.droppedTurns === 0) return ''
  const kept = sentHistory.value.kept.filter((message) => message.role === 'user').length
  return t('chat.historyTrimmed', { count: kept })
})

const estimate = computed(() => estimateFor(contextChoice.value, question.value))

const estimateLabel = computed(() =>
  formatEstimate(estimate.value, language.code, t('chat.tokens')),
)

const estimateTitle = computed(() => {
  if (estimate.value.overBudget) return t('chat.overBudget')
  const { costUsd, maxCostUsd } = estimate.value
  if (costUsd === null || maxCostUsd === null) return t('chat.estimate')
  return t('chat.estimateMax', {
    amount: formatUsd(costUsd, language.code),
    max: formatUsd(maxCostUsd, language.code),
  })
})

/* ————————————————————————— sending ————————————————————————— */

async function collectReferences(choice: ContextChoice): Promise<Reference[]> {
  contextWarning.value = null
  const references: Reference[] = []
  if (props.selection) {
    references.push({ kind: 'selection', label: t('chat.selectionLabel'), text: props.selection })
  }
  if (choice === 'none' || choice === 'selection') return references

  await ensureSections()
  const chosen = chosenSections(choice)
  const kind: Reference['kind'] =
    choice === 'section' ? 'section' : choice === 'book-so-far' ? 'book-so-far' : 'whole-book'

  // The budget is applied here as before, but the reader was already warned by
  // the estimate — this is the belt to that pair of braces.
  // The book gets what the conversation leaves.
  const fitted = fitBlocksToBudget(
    chosen.map((section) => ({ label: section.label, text: section.text })),
    Math.max(1000, contextBudget() - historyTokens.value),
  )
  if (fitted.truncated) {
    contextWarning.value = t('chat.trimmed')
  }
  const byLabel = new Map(chosen.map((section) => [section.label, section]))
  for (const block of fitted.blocks) {
    references.push({
      kind,
      label: block.label,
      text: block.text,
      position: byLabel.get(block.label)?.position,
      ...(byLabel.get(block.label)?.partial ? { partial: true } : {}),
    })
  }
  return references
}

interface SubmitOptions {
  /** What is asked; the composer's text when absent. */
  text?: string
  /** The scope to send with, without changing the menu. Defaults to the menu's. */
  scope?: ContextChoice
  /** The opening this came from, so the transcript can show its label. */
  openingId?: string
}

async function submit(options: SubmitOptions = {}): Promise<void> {
  const fromComposer = options.text === undefined
  const text = (options.text ?? question.value).trim()
  if (text.length === 0 || chat.sending) return
  const scope = options.scope ?? contextChoice.value
  if (bookTextMissing(scope)) {
    // Said, not sent: a question about a page the assistant cannot read
    // would be answered from general knowledge as if it had.
    armed.value = null
    contextWarning.value = unreadable.value ? t('chat.unreadable') : t('chat.noTextHere')
    return
  }
  const references = await collectReferences(scope).catch(() => {
    contextWarning.value = t('chat.noText')
    return [] as Reference[]
  })
  // An opening leaves whatever the reader had typed where it was.
  if (fromComposer) question.value = ''
  armed.value = null
  await chat.send(
    props.book.id,
    { title: props.book.title, author: props.book.author },
    text,
    references,
    scope === 'whole-book',
    props.book.modelId ?? null,
    {
      ...(options.openingId ? { openingId: options.openingId } : {}),
      historyBudgetTokens: historyBudget(contextBudget()),
      ...readerNotesOption(scope),
    },
  )
}

function readerNotesOption(scope: ContextChoice): { readerNotes?: string; notesLabel?: string } {
  const block = notesFor(scope)
  return block.count > 0
    ? { readerNotes: block.text, notesLabel: t('chat.notesChip', { count: block.count }) }
    : {}
}

/* ————————————————— the limit on one question (lib/spendCap) ————————————————— */

/**
 * Which send is waiting for its second press: 'send' for the composer, or an
 * opening's id. A question priced over the reader's limit is not refused —
 * the button says what it will cost and asks to be pressed again.
 */
const armed = ref<string | null>(null)
watch([question, contextChoice, () => props.selection, effectiveModel], () => {
  armed.value = null
})

/** True when this press only arms the send; the next press sends. */
function confirmFirst(key: string, costUsd: number | null): boolean {
  if (!needsConfirmation(costUsd, settings.messageCapUsd)) return false
  if (armed.value === key) return false
  armed.value = key
  return true
}

function sendTyped(): void {
  if (question.value.trim().length === 0 || chat.sending) return
  if (confirmFirst('send', estimate.value.costUsd)) return
  void submit()
}

const sendLabel = computed(() =>
  armed.value === 'send'
    ? t('chat.confirmSend', { amount: formatUsd(estimate.value.costUsd, language.code) })
    : t('chat.send'),
)

/** Enter sends; Shift+Enter breaks the line — this panel is for long questions. */
function onComposerKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  sendTyped()
}

/* ————————————————————————— openings ————————————————————————— */

/** The scope an opening sends with: its own, or the menu's when it keeps it. */
function openingScope(opening: Opening): ContextChoice {
  return opening.scope === 'keep' ? contextChoice.value : opening.scope
}

/** How far through the chapter on screen, for the chapter-end openings. EPUB
 *  only: a PDF's "section" is a page, and every page ends. */
const sectionProgress = computed<number | null>(() => {
  if (props.book.format !== 'epub') return null
  const through = props.readThrough
  if (!through || through.sectionIndex !== props.currentSectionIndex) return null
  const section = sectionCache.value?.find((candidate) => candidate.index === through.sectionIndex)
  if (!section || section.text.length === 0) return null
  return Math.min(1, through.chars / section.text.length)
})

/** The buttons for this moment (lib/openings), not the same five for every page. */
const daysAway = computed(() => daysBetween(props.previousVisitAt, Date.now()))
// Six where there is room; four on a phone, where every row of buttons is a
// row of the conversation hidden.
const narrowQuery = window.matchMedia?.('(max-width: 640px)')
const narrow = ref(narrowQuery?.matches ?? false)
const onNarrowChange = (event: MediaQueryListEvent): void => {
  narrow.value = event.matches
}
narrowQuery?.addEventListener?.('change', onNarrowChange)
onBeforeUnmount(() => narrowQuery?.removeEventListener?.('change', onNarrowChange))
const availableOpenings = computed(() =>
  chooseOpenings(
    {
      progress: props.book.progress ?? null,
      sectionProgress: sectionProgress.value,
      selection: props.selection,
      hasText: !unreadable.value,
      finished: props.book.finishedAt != null,
      daysAway: daysAway.value,
    },
    narrow.value ? 4 : 6,
  ),
)

/* ————— the card above the page for a returning reader (FEAT-01) ————— */

/** Whether to offer "Remind me where I was" above the page. */
const returnRecap = computed(() =>
  offerReturnRecap({
    daysAway: daysAway.value,
    progress: props.book.progress ?? null,
    finished: props.book.finishedAt != null,
    hasText: !unreadable.value,
  }),
)
/** "3 weeks ago", for the card. */
const awayFor = computed(() =>
  daysAway.value === null ? '' : awayPhrase(daysAway.value, language.code),
)
/** "≈ $0.0031": the recap's own price, the one on its button in here. */
const recapPrice = computed(() => {
  const cost = openingEstimates.value.recap?.costUsd ?? null
  return cost === null ? '' : `≈ ${formatUsd(cost, language.code)}`
})
/** The card's button: the assistant opens and asks its "Where was I?". */
async function askRecap(): Promise<void> {
  const recap = openingById('recap')
  if (!recap) return
  openPanel()
  await useOpening(recap)
}

/** Each opening's price, shown on the button before it is pressed. */
const openingEstimates = computed(() => {
  const estimates: Record<string, ScopeEstimate> = {}
  for (const opening of availableOpenings.value) {
    if (opening.id === 'quiz' || opening.id === 'cards') continue
    estimates[opening.id] = estimateFor(openingScope(opening), opening.question)
  }
  return estimates
})

function openingPrice(opening: Opening): string {
  const cost = openingEstimates.value[opening.id]?.costUsd ?? null
  if (cost === null) return ''
  const amount = formatUsd(cost, language.code)
  return armed.value === opening.id ? t('chat.confirmShort', { amount }) : `≈ ${amount}`
}

/** The button's own words, for a turn that came from one. */
function openingLabel(openingId: string | undefined): string | undefined {
  const opening = openingById(openingId)
  return opening ? t(opening.labelKey as MessageKey) : undefined
}

async function useOpening(opening: Opening): Promise<void> {
  if (chat.sending) return
  // The quiz is the one opening worth setting up first — see QuizSheet.vue.
  // Setting one up costs nothing, so it opens with or without a key; starting
  // it without one meets the same setup notice as any question.
  if (opening.id === 'quiz') {
    openQuiz()
    return
  }
  if (opening.id === 'cards') {
    openCards()
    return
  }
  if (!configured.value) {
    // Pressed before there is a key: take the reader to where one goes.
    ui.toggleOverlay('settings')
    return
  }
  if (confirmFirst(opening.id, openingEstimates.value[opening.id]?.costUsd ?? null)) return
  await submit({ text: opening.question, scope: openingScope(opening), openingId: opening.id })
}

/* ————————————————————————— the quiz ————————————————————————— */

const quizOpen = ref(false)
const quizDraft = ref<QuizSetup>({ ...ui.quizSetup })

/** The draft's scope IS the message's scope, so the estimate prices the quiz. */
function applyQuizScope(): void {
  contextChoice.value = quizDraft.value.scope
}

function openQuiz(): void {
  void quizHistory.load(props.book.id)
  quizDraft.value = { ...ui.quizSetup }
  applyQuizScope()
  quizOpen.value = true
}

/** The controls are a preference, so they are kept as they are moved — losing
 *  them to a stray Escape would mean setting the same quiz up twice. The
 *  hand-edited PROMPT is not kept: that one is about this quiz. */
function onQuizUpdate(next: QuizSetup): void {
  quizDraft.value = next
  ui.setQuizSetup(next)
  applyQuizScope()
}

const quiz = useQuizStore()
const quizHistory = useQuizHistoryStore()
const { noteText: quizNoteText } = useQuizNote()

/** Play a quiz from the history again: no request, the same questions. */
function replayFromHistory(record: QuizRecord): void {
  quizOpen.value = false
  quiz.replay(props.book.id, record.quiz, props.book.modelId ?? null, props.placeLabel ?? null)
}

/** Carry on a quiz left half-way, from its first unanswered question. */
function resumeFromHistory(record: QuizRecord): void {
  quizOpen.value = false
  quiz.resume(props.book.id, record, props.book.modelId ?? null)
}

/** Keep a quiz from the history in the notes, as the end of a quiz does. */
async function keepFromHistory(record: QuizRecord): Promise<void> {
  const text = quizNoteText(record.quiz.questions, record.marks, record.points, record.out)
  await keepQuizResult(text, record.quiz, record.id)
}
/** A quiz on screen — being written, played, or showing its score. */
const quizActive = computed(() => quiz.phase !== 'idle' || quiz.failure !== null)
// Opening the setup, or playing a quiz, grows the drawer, and the drawer's
// size comes out of the book's pane — so the reader is told in the same tick,
// as with focus mode. The room is given back when the quiz ends.
watch([quizOpen, quizActive], () => emit('resized'))

/** The quiz is priced as what it is: one request, no conversation, a longer reply. */
const quizEstimate = computed(() =>
  estimateFor(
    quizDraft.value.scope,
    composeQuizRequest(quizDraft.value),
    quizTypicalReplyTokens(quizDraft.value.count),
    false,
  ),
)
const quizEstimateLabel = computed(() =>
  formatEstimate(quizEstimate.value, language.code, t('chat.tokens')),
)

/** Write the quiz: the book text goes out with this request and no other. */
/** The model a quiz or deck would be asked of: the book's, or the app's. */
const structuredModel = computed(() => (props.book.modelId ?? settings.modelId).trim())

async function startQuiz(modelOverride?: string): Promise<void> {
  const setup = quizDraft.value
  quizOpen.value = false
  applyQuizScope()
  if (!configured.value) {
    ui.toggleOverlay('settings')
    return
  }
  if (bookTextMissing(setup.scope)) {
    contextWarning.value = unreadable.value ? t('chat.unreadable') : t('chat.noTextHere')
    return
  }
  contextWarning.value = null
  const references = await collectReferences(setup.scope).catch(() => [] as Reference[])
  await quiz.start(
    props.book.id,
    { title: props.book.title, author: props.book.author },
    setup,
    references,
    modelOverride ?? props.book.modelId ?? null,
    props.placeLabel ?? null,
  )
}

/* ————————————————————————— flashcards ————————————————————————— */

const cards = useCardsStore()
const cardsOpen = ref(false)
const cardsDraft = ref<CardsSetup>({ ...ui.cardsSetup })
function openCards(): void {
  void cards.load()
  cardsDraft.value = { ...ui.cardsSetup }
  contextChoice.value = cardsDraft.value.scope
  quizOpen.value = false
  cardsOpen.value = true
}
function onCardsUpdate(next: CardsSetup): void {
  cardsDraft.value = next
  ui.setCardsSetup(next)
  contextChoice.value = next.scope
}
watch(cardsOpen, () => emit('resized'))
/** Priced as what it is: one request, a reply of about 90 tokens a card. */
const cardsEstimate = computed(() =>
  estimateFor(
    cardsDraft.value.scope,
    composeCardsRequest(cardsDraft.value),
    cardsTypicalReplyTokens(cardsDraft.value.count),
    false,
  ),
)
const cardsEstimateLabel = computed(() =>
  formatEstimate(cardsEstimate.value, language.code, t('chat.tokens')),
)
/** Write the deck: the book text goes out with this request and no other. */
async function writeCards(modelOverride?: string): Promise<void> {
  const setup = cardsDraft.value
  contextChoice.value = setup.scope
  if (!configured.value) {
    ui.toggleOverlay('settings')
    return
  }
  if (bookTextMissing(setup.scope)) {
    contextWarning.value = unreadable.value ? t('chat.unreadable') : t('chat.noTextHere')
    cardsOpen.value = false
    return
  }
  contextWarning.value = null
  const references = await collectReferences(setup.scope).catch(() => [] as Reference[])
  await cards.write(
    props.book.id,
    { title: props.book.title, author: props.book.author },
    setup,
    references,
    modelOverride ?? props.book.modelId ?? null,
    props.placeLabel ?? null,
  )
}

/** A model that cannot write the quiz as data can still run one in the chat. */
async function quizInChat(): Promise<void> {
  const setup = quiz.setup ?? quizDraft.value
  quiz.close()
  await submit({ text: composeQuizPrompt(setup), scope: setup.scope })
}

/** The result, with the book's other notes. */
async function keepQuizResult(
  text: string,
  kept: KeptQuiz | null,
  recordId: string | null = quiz.historyId,
): Promise<void> {
  const position = props.book.position ?? String(Math.max(1, props.currentSectionIndex + 1))
  const label =
    props.placeLabel && props.placeLabel.length > 0
      ? t('quiz.noteLabel', { place: props.placeLabel })
      : t('quiz.title')
  // The quiz itself goes with the note, so it can be played again from there.
  const noteId = await annotations.add(
    props.book.id,
    'note',
    position,
    label,
    text,
    null,
    kept ? { quiz: kept } : {},
  )
  // The history remembers which note holds it, so it shows as kept there.
  if (noteId && recordId) await quizHistory.markKept(props.book.id, recordId, noteId)
}

function quizAgain(): void {
  quiz.close()
  openQuiz()
}

/* ————————————————————— keeping and clearing ————————————————————— */

async function keepAnswer(index: number): Promise<void> {
  const message = messages.value[index]
  // Kept once: the mark is stored with the answer, so a reload cannot make a
  // second note of it (BUG-11).
  if (!message || message.content.length === 0 || message.keptAt != null) return
  if (!(await chat.markKept(props.book.id, index))) return
  const label =
    props.placeLabel && props.placeLabel.length > 0 ? props.placeLabel : t('chat.keptAnswer')
  const position = props.book.position ?? String(Math.max(1, props.currentSectionIndex + 1))
  await annotations.add(props.book.id, 'note', position, label, message.content)
}

function copyAnswer(index: number): void {
  const content = messages.value[index]?.content ?? ''
  void navigator.clipboard?.writeText(content).catch(() => {})
}

async function clearAll(): Promise<void> {
  await chat.clearConversation(props.book.id)
}

/** The sources an answer at `index` may cite: those stored with the question before it. */
function sourcesFor(index: number): CitationSource[] {
  return messages.value[index - 1]?.sources ?? []
}

/* ————————————————————— the shared edge ————————————————————— */

const rootRef = ref<HTMLDivElement | null>(null)
// Opened with the panel already showing, there is never a plate — and the
// watcher above, which only hears CHANGES, never said so: the row kept its
// fallback reservation and the pager arrow sat a plate's width from the edge.
watch(
  rootRef,
  (root) => {
    if (root && !toggleRef.value) publishPlateRoom(null)
  },
  { flush: 'post' },
)
// Dragging, or arrow-keying, the edge the book and the assistant share.
const { dragging, size, onGripDown, onGripKey } = useResizableDock(rootRef)

// New words should not scroll away from someone reading further up, so only
// follow the stream when they are already at the bottom.
let pinned = true
function onScroll(): void {
  const el = scrollRef.value
  if (!el) return
  pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 40
}
watch(
  () => messages.value.map((message) => message.content.length).join(),
  async () => {
    if (!pinned) return
    await nextTick()
    const el = scrollRef.value
    if (el) el.scrollTop = el.scrollHeight
  },
)

onBeforeUnmount(() => {
  if (chat.sending) chat.stop()
  // A quiz belongs to the book it was written from.
  quiz.close()
  plateWatcher?.disconnect()
  coarse?.removeEventListener('change', readPointer)
})

defineExpose({ openPanel, returnRecap, awayFor, recapPrice, askRecap })
</script>

<template>
  <div
    ref="rootRef"
    class="chat-root"
    :class="[
      open ? `dock-${ui.chatDock}` : 'closed',
      {
        dragging,
        'quiz-open': quizOpen || quizActive || cardsOpen,
        'under-overlay': ui.overlay !== null,
        'needs-setup': setupNeeded !== null,
      },
    ]"
    :style="open ? { '--chat-size': `${size}%` } : undefined"
    :data-dock="open ? ui.chatDock : 'closed'"
  >
    <button
      v-if="!open"
      ref="toggleRef"
      type="button"
      class="chat-toggle"
      data-testid="chat-toggle"
      @click="openPanel"
    >
      {{ t('chat.open') }}
    </button>

    <template v-else>
      <!-- The edge between book and conversation, dragged to divide them. -->
      <div
        class="grip"
        role="separator"
        tabindex="0"
        :aria-orientation="ui.chatDock === 'drawer' ? 'horizontal' : 'vertical'"
        :aria-label="t('chat.resize')"
        :aria-valuenow="Math.round(size)"
        :aria-valuemin="CHAT_SIZE_MIN"
        :aria-valuemax="CHAT_SIZE_MAX"
        data-testid="chat-grip"
        @pointerdown="onGripDown"
        @keydown="onGripKey"
      >
        <i aria-hidden="true"></i>
      </div>

      <aside class="chat-panel" data-testid="chat-panel" :aria-label="t('chat.panelLabel')">
        <!-- Setting up a quiz takes the whole panel: for those few seconds it
             IS the panel's job, and a form squeezed under the conversation
             would be a worse version of both. It rises over the conversation
             rather than replacing it in one frame, so it reads as something
             laid on top and taken away again. -->
        <Transition name="panel-rise">
          <QuizSheet
            v-if="quizOpen"
            :setup="quizDraft"
            :estimate-label="quizEstimateLabel"
            :estimate-over="quizEstimate.overBudget"
            :busy="chat.sending || quiz.phase === 'writing'"
            :book-id="book.id"
            :history="quizHistory.recordsFor(book.id)"
            :model="structuredModel"
            @update:setup="onQuizUpdate"
            @close="quizOpen = false"
            @start="startQuiz"
            @replay="replayFromHistory"
            @resume="resumeFromHistory"
            @clear="quizHistory.clear(book.id)"
            @keep="keepFromHistory"
            @remove="(record) => quizHistory.remove(book.id, record.id)"
          />
        </Transition>
        <Transition name="panel-rise">
          <CardsSheet
            v-if="cardsOpen"
            :setup="cardsDraft"
            :estimate-label="cardsEstimateLabel"
            :estimate-over="cardsEstimate.overBudget"
            :busy="chat.sending || cards.phase === 'writing'"
            :book-id="book.id"
            :model="structuredModel"
            @update:setup="onCardsUpdate"
            @close="cardsOpen = false"
            @write="writeCards"
            @review="ui.openReview(book.id)"
          />
        </Transition>

        <ChatHeader
          :place-label="placeLabel"
          :visit-spend-label="visitSpend.count > 0 ? visitSpendLabel : null"
          :spoilers-allowed="spoilersAllowed"
          :has-messages="messages.length > 0"
          :sending="chat.sending"
          :dock="ui.chatDock"
          @save="saveConversation"
          @clear="clearAll"
          @toggle-dock="ui.toggleChatDock()"
          @close="open = false"
        />

        <!-- Not set up yet is a failure like any other: it says what is
             missing and offers the one place that fixes it, over the book
             rather than instead of it. -->
        <AssistantTrouble v-if="setupNeeded" :failure="setupNeeded" class="trouble-block" />

        <!-- While a quiz runs it takes the conversation's place; the
             conversation is untouched underneath and comes back after. -->
        <QuizRunner
          v-if="quizActive"
          @jump="(position: string, quote?: string | null) => emit('jump', position, quote)"
          @keep="keepQuizResult"
          @again="quizAgain"
          @in-chat="quizInChat"
          @retry-writing="startQuiz"
        />
        <div v-else ref="scrollRef" class="messages" data-testid="chat-messages" @scroll="onScroll">
          <div v-if="messages.length === 0" class="opener">
            <p class="opener-lede">{{ t('chat.lede') }}</p>
          </div>
          <ChatMessage
            v-for="(message, index) in messages"
            :key="index"
            :role="message.role"
            :content="message.content"
            :reference-labels="message.referenceLabels"
            :sources="sourcesFor(index)"
            :streaming="
              chat.sending && index === messages.length - 1 && message.role === 'assistant'
            "
            :kept="message.keptAt != null"
            :interrupted="message.interrupted === true"
            :display="message.role === 'user' ? openingLabel(message.openingId) : undefined"
            :cost-label="message.role === 'assistant' ? costLabelFor(message.cost) : undefined"
            @jump="
              (position: string, quote?: string | null, claim?: string | null) =>
                emit('jump', position, quote, claim)
            "
            @keep="keepAnswer(index)"
            @copy="copyAnswer(index)"
          />
        </div>

        <AssistantTrouble
          v-if="chat.failure"
          :failure="chat.failure"
          class="trouble-block"
          @retry="chat.retry()"
        />
        <p
          v-if="unreadable && contextWarning !== t('chat.unreadable')"
          class="warning"
          data-testid="no-book-text"
        >
          {{ t('chat.unreadable') }}
        </p>
        <p v-if="contextWarning" class="warning" data-testid="context-warning">
          {{ contextWarning }}
        </p>
        <p v-if="historyNote" class="history-note" data-testid="history-trimmed">
          {{ historyNote }}
        </p>

        <!-- Openings: an empty box is the hardest thing to answer — and
             "Where was I?" or "Quiz me" are wanted mid-conversation just as
             much as at the start, so the row stays.

             It stays before there is a key, too. Hiding it left the lede
             above offering "one of these" over an empty panel, which reads as
             a row that has gone missing rather than one that is waiting.
             Pressed before there is a key, a button opens the settings where
             one goes.

             Each says what it would cost: an opening can send more of the
             book than the menu below is set to ("Where was I?" sends
             everything read so far), so its price is its own, and the menu
             is left as the reader set it. -->
        <div v-if="!quizActive" class="openings" data-testid="chat-openings">
          <button
            v-for="opening in availableOpenings"
            :key="opening.id"
            type="button"
            class="opening"
            :class="{ armed: armed === opening.id }"
            :disabled="chat.sending"
            :data-testid="`opening-${opening.id}`"
            @click="useOpening(opening)"
          >
            <span class="opening-label">{{ t(opening.labelKey as MessageKey) }}</span>
            <span
              v-if="configured && openingPrice(opening)"
              class="opening-price"
              :data-testid="`opening-price-${opening.id}`"
              >{{ openingPrice(opening) }}</span
            >
          </button>
        </div>

        <ChatComposer
          v-if="!quizActive"
          ref="composerRef"
          v-model:question="question"
          v-model:context-choice="contextChoice"
          v-model:book-model-choice="bookModelChoice"
          v-model:with-notes="withNotes"
          :notes-count="notesCount"
          :selection="selection"
          :scope-options="scopeOptions"
          :over-budget="estimate.overBudget"
          :estimate-label="estimateLabel"
          :estimate-title="estimateTitle"
          :sending="chat.sending"
          :configured="configured"
          :armed="armed"
          :send-label="sendLabel"
          :typed-on="typedOn"
          @submit="sendTyped()"
          @stop="chat.stop()"
          @clear-selection="emit('clearSelection')"
          @composer-keydown="onComposerKeydown"
        />
      </aside>
    </template>
  </div>
</template>

<style scoped>
/* ————— closed: the invitation —————
   Closed, the root must take NO room and cover nothing: it is a flex child of
   the same box that lays out the book, and an empty item that still owns a
   corner is an empty item sitting on the pager. */
.chat-root.closed {
  position: absolute;
  /* Pinned to the END of the row, which is the right in English and the left
     in Arabic — logical, so the plate lands on the reader's own side. */
  inset-block: auto 0;
  inset-inline: auto 0;
  width: 0;
  height: 0;
}
.chat-toggle {
  position: absolute;
  z-index: 30;
  background: var(--gold);
  color: var(--gold-ink);
  border: 1px solid var(--gold);
}
.chat-toggle:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
  border-color: var(--gold-mid);
  box-shadow:
    inset 0 0 0 3px var(--gold-mid),
    inset 0 0 0 4px rgba(23, 18, 8, 0.55),
    0 8px 26px rgba(0, 0, 0, 0.4);
}
/* The plate never floats over the page — at ANY width. A square hanging in the
   bottom-right corner sits on the last words of the page and they can never be
   read: measured, it covered text at 1440px just as surely as at 390px, and
   the only thing that changed with the screen was how often a reader noticed.
   It lives at the right end of the pager row instead, where the stage leaves
   it the width (see ReaderView). One line, not three: the "square" was never
   designed — it was this button wrapping inside a zero-width box.

   It is a member of that row, so it is built like one: the same type and the
   same padding as the contents trigger beside it, sitting on the row's own
   vertical padding. Matching the row's tallest control and its inset is what
   puts the plate's middle on the row's middle — anything hand-tuned drifts the
   moment the type changes. */
.chat-toggle {
  inset-inline-end: 0.9rem;
  /* The row's own vertical padding, and the row's own control height: the
     plate is a member of that row even though it is drawn from another
     component, so it stands the same height on the same line. */
  bottom: 0.5rem;
  height: var(--pager-control-h);
  display: inline-flex;
  align-items: center;
  padding: 0 0.9em;
  font-size: 0.68rem;
  white-space: nowrap;
  box-shadow:
    inset 0 0 0 2px var(--gold),
    inset 0 0 0 3px rgba(23, 18, 8, 0.55);
}

/* ————— open: a share of the reading stage —————
   The stage lays book and assistant out; this root only claims its share, so
   the book is resized rather than covered. */
.chat-root.dock-drawer,
.chat-root.dock-side {
  --chat-gap: 0.7rem;
  display: flex;
  min-height: 0;
  min-width: 0;
  background: var(--bg-panel);
}
.chat-root.dock-drawer {
  flex-direction: column;
  /* A hand's width of stage between the book's last line and the edge the
     reader drags. Without it the page ends ON the grip, and a line of type
     touching a control reads as a mistake in both themes. The gap comes OUT
     of the panel's own share rather than being added to it — a margin on a
     percentage height is a panel 11px bigger than it agreed to be, which on a
     phone is 11px of it off the screen. */
  height: calc(var(--chat-size) - var(--chat-gap));
  margin-block-start: var(--chat-gap);
  width: 100%;
  border-top: 1px solid var(--hair-soft);
}
/* The quiz sheet asks for the room it needs and gives it back on close — the
   drawer's remembered size is a reading preference, not a form's budget. */
.chat-root.dock-drawer.quiz-open {
  height: calc(max(var(--chat-size), 64%) - var(--chat-gap));
}
/* A short touch screen: every control is a finger tall, and 64% of a 740px
   phone left the quiz's questions a 65px window. The sheet is the task there;
   the book keeps a sliver above it and has it all back on close. */
@media (pointer: coarse) and (max-height: 900px) {
  /* :not(.closed) only to outrank the setup notice's 56%, drawn later. */
  .chat-root.dock-drawer.quiz-open:not(.closed) {
    height: calc(max(var(--chat-size), 88%) - var(--chat-gap));
  }
}
.chat-root.dock-side {
  flex-direction: row;
  width: calc(var(--chat-size) - var(--chat-gap));
  margin-inline-start: var(--chat-gap);
  height: 100%;
  border-left: 1px solid var(--hair-soft);
}

/* ————— the grip between them ————— */
.grip {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: none;
  border: none;
  /* THE line that makes this draggable with a finger. Without it the browser
     claims the gesture as a scroll a few pixels in and sends pointercancel:
     the edge moves 18px of the 150 you dragged and then stops dead, which
     reads as "the slider does not work". */
  touch-action: none;
}
.dock-drawer .grip {
  height: 0.85rem;
  width: 100%;
  cursor: row-resize;
  margin-top: -0.42rem;
}
.dock-side .grip {
  width: 0.85rem;
  height: 100%;
  cursor: col-resize;
  margin-inline-start: -0.42rem;
}
.grip i {
  display: block;
  background: var(--hair-soft);
  border-radius: 2px;
  transition:
    background 0.2s ease,
    transform 0.2s ease;
}
/* A 13px edge is a mouse's target, not a thumb's. Where the pointer is coarse
   the grip is thick enough to find without looking, and the negative margin
   grows with it so the line it draws does not move. */
@media (pointer: coarse) {
  .dock-drawer .grip {
    height: 1.7rem;
    margin-top: -0.85rem;
  }
  .dock-side .grip {
    width: 1.7rem;
    margin-inline-start: -0.85rem;
  }
}
.dock-drawer .grip i {
  width: 3.2rem;
  height: 2px;
}
.dock-side .grip i {
  width: 2px;
  height: 3.2rem;
}
.grip:hover i,
.grip:focus-visible i,
.dragging .grip i {
  background: var(--gold);
  transform: scale(1.1);
}
.grip:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: -2px;
}

/* ————— the panel ————— */
.chat-panel {
  /* The quiz sheet lays over this panel, so it must be the containing block. */
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  /* No `overflow: hidden` here, however tempting: the model picker's sheet
     hangs out of the panel by design, and clipping it leaves half a menu with
     the book's iframe swallowing the clicks. What keeps the composer on the
     screen is the flex arithmetic below — the conversation yields first, and
     the composer does not yield at all. */
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.2rem 1rem 0.9rem;
}
.ghost {
  border-color: transparent;
  color: var(--text-faint);
  font-size: 0.55rem;
  padding: 0.35em 0.7em;
}
.ghost:hover:not(:disabled) {
  border-color: var(--hair-soft);
}
.icon-btn {
  display: grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border-color: transparent;
  border-radius: 50%;
  color: var(--text-faint);
}
.icon-btn:hover:not(:disabled) {
  color: var(--gold);
  border-color: var(--hair-soft);
}
.ctl-icon {
  width: 14px;
  height: 14px;
  display: block;
}

/* ————— the conversation ————— */
.messages {
  /* The conversation ASKS for a readable amount of room (7rem) and takes any
     that is going spare — but it yields when there is none. It used to demand
     those 7rem outright, and a short drawer with a setup notice in it had no
     way to pay: the panel's content grew past the panel, and what hung out of
     the bottom, off the screen, was the composer and the model picker. The
     thing you type in is the last thing that should be pushed out of a panel
     for talking. So it takes the room left over (basis 0, grow 1) instead of
     claiming a share the panel may not have. */
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  /* A comfortable measure even when the drawer is as wide as the book. */
  padding-inline-end: 0.4rem;
}
.messages > * {
  max-width: 46rem;
}
.opener-lede {
  margin: 0.6rem 0 0;
  color: var(--text-faint);
  font-size: 0.9rem;
  max-width: 40rem;
}

/* ————— openings —————
   One row, always. Wrapped, four priced buttons stood three rows deep on a
   phone and took the conversation's room; a row that scrolls sideways costs
   one button's height wherever it is. */
.openings {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  flex-shrink: 0;
  /* Room for a focus ring, which the scroll box would otherwise clip. */
  padding: 3px 3px 4px;
  margin: -3px -3px -4px;
}
/* Where there is room, six openings in two full rows: each grows to share
   its row, so the rows end flush rather than ragged. */
.opening {
  flex: 1 1 auto;
}
/* A phone: one row that scrolls sideways — every row of buttons is a row of
   the conversation hidden. */
@media (max-width: 640px) {
  .openings {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .opening {
    flex: none;
  }
}
/* A button with a question on it, not a control label: set in the book's
   serif at reading size, sentence case — the old 9px mono capitals read as
   fine print. The price sits under it in the mono the app counts in. */
.opening {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  /* Centred top to bottom when a touch tablet makes it a finger tall (main.css). */
  justify-content: center;
  gap: 0.1rem;
  min-height: 2.25rem;
  padding: 0.35rem 0.8rem;
  font-family: var(--font-serif);
  font-size: 0.95rem;
  letter-spacing: normal;
  text-transform: none;
  line-height: 1.2;
  color: var(--text);
  border-color: var(--hair-soft);
  border-radius: 6px;
  text-align: start;
}
.opening:hover:not(:disabled) {
  color: var(--gold);
  border-color: var(--hair);
}
.opening-price {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}
/* Over the reader's limit, pressed once: the price is the question now. */
.opening.armed {
  border-color: var(--gold);
  color: var(--gold);
}
.opening.armed .opening-price {
  color: var(--gold);
}

.history-note {
  margin: 0.2rem 0 0;
  font-size: 0.78rem;
  font-style: italic;
  color: var(--text-faint);
}
.trouble-block {
  margin: 0.2rem 0;
  /* It can be read by scrolling; it cannot push the composer off the panel. */
  min-height: 0;
  overflow-y: auto;
}
.warning {
  color: var(--gold-mid);
  margin: 0;
  font-size: 0.82rem;
}

/* ————— the two docks on a phone —————
   A phone has no room to put the book and the assistant side by side, so the
   side dock means something else there: the WHOLE screen. It leaves the flow
   entirely (fixed, above everything) rather than taking a share of a row that
   has none to give — which is what used to squeeze the book to nothing and let
   the lamp and the dog-ear draw over the conversation. The drawer keeps its
   share of the height, so the two docks stay two genuinely different things:
   a glance at the book while you talk, or the talk alone. */
@media (max-width: 46rem) {
  .chat-root.dock-side {
    position: fixed;
    inset: 0;
    /* The whole screen means the whole screen: there is no book beside it to
       keep clear of, so the gap goes to nothing rather than pushing the panel
       11px off the edge. */
    --chat-gap: 0px;
    width: 100%;
    height: 100%;
    /* Over the lamp (20), the dog-ear (15) and the menus (45). */
    z-index: 90;
    flex-direction: column;
    border-left: none;
  }
  /* Nothing to resize when it owns the screen. */
  .dock-side .grip {
    display: none;
  }
  /* A drawer with the setup notice in it is a drawer whose whole content is
     that notice: there is no conversation yet, and the words that say why are
     the reason to open the panel at all. So it asks for the room to show them
     — as a MINIMUM, so a reader who has dragged it larger keeps their size,
     and it goes back to normal the moment there is a key. */
  .chat-root.dock-drawer.needs-setup {
    height: calc(max(var(--chat-size), 56%) - var(--chat-gap));
  }
  /* Full screen, this panel is drawn OVER the reader, so it has to stand
     aside when something app-wide opens over both — the settings the setup
     notice sends you to used to open behind it, which reads as a link that
     does nothing. */
  .chat-root.dock-side.under-overlay {
    z-index: 10;
  }
  .chat-panel {
    padding-top: 0.6rem;
    /* Clear of the phone's own furniture at both ends, and clear of the very
       bottom edge: a button flush against it is a button a thumb has to be
       precise about, on the one device where precision is hardest. */
    padding-bottom: max(1.35rem, calc(env(safe-area-inset-bottom) + 0.6rem));
  }
  .model {
    margin-inline-start: 0;
  }
}
</style>
