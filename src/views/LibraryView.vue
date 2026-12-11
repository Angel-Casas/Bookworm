<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatUsd } from '@/lib/cost'
import { useLanguageStore } from '@/stores/language'
import { isFullLibrary, LIBRARY_SORT_OPTIONS, type LibrarySort } from '@/lib/librarySort'
import { shiftIntoView } from '@/lib/popover'
import { useBackupStore } from '@/stores/backup'
import { useBalanceStore } from '@/stores/balance'
import { UNDO_WINDOW_MS, useLibraryStore } from '@/stores/library'
import { useSafekeepingStore } from '@/stores/safekeeping'
import { formatDate } from '@/lib/format'
import UndoToast from '@/components/ui/UndoToast.vue'
import { useSettingsStore } from '@/stores/settings'
import { useSpendStore } from '@/stores/spend'
import { useStatsStore } from '@/stores/stats'
import BookCard from '@/components/BookCard.vue'
import ReadingShelf from '@/components/bookshelf/ReadingShelf.vue'
import IconGrid from '@/components/icons/IconGrid.vue'
import IconChoose from '@/components/icons/IconChoose.vue'
import SelectionBar from '@/components/bookshelf/SelectionBar.vue'
import IconRank from '@/components/icons/IconRank.vue'
import IconPlus from '@/components/icons/IconPlus.vue'
import IconArchive from '@/components/icons/IconArchive.vue'
import IconTally from '@/components/icons/IconTally.vue'
import IconCards from '@/components/icons/IconCards.vue'
import { useCardsStore } from '@/stores/cards'
import IconSearch from '@/components/icons/IconSearch.vue'
import IconShelf from '@/components/icons/IconShelf.vue'
import ShelfHeading from '@/components/shelves/ShelfHeading.vue'
import ShelfEditor, { type ShelfTarget } from '@/components/overlays/ShelfEditor.vue'
import RestoreConfirm from '@/components/overlays/RestoreConfirm.vue'
import { useTopicsStore } from '@/stores/topics'
import { useI18n } from '@/i18n'
import { useUiStore } from '@/stores/ui'

const library = useLibraryStore()
/**
 * The empty shelf's engraving: a reader at work among his books, in gold
 * (Angel's, 2026-12-03; public/landing/EmptyLibrary.png is the source, the
 * page shows a 1120 px WebP made from it — 0.5 MB against 1.8).
 */
const libraryPlate = computed(
  () =>
    // On the dark page the engraving is printed in negative: its dark lines
    // in gold, its paper left clear — as the paper-coloured gaps of the
    // original read on black as a muddy positive, and its title not at all.
    `${import.meta.env.BASE_URL}landing/${ui.theme === 'dark' ? 'EmptyLibrary-dark' : 'EmptyLibrary'}.webp`,
)
const language = useLanguageStore()
const ui = useUiStore()
const { t } = useI18n()
const spend = useSpendStore()
const stats = useStatsStore()
const settings = useSettingsStore()
const balance = useBalanceStore()
const topics = useTopicsStore()
const safekeeping = useSafekeepingStore()

/** What the backup suggestion says, when it says anything. */
const nudgeLine = computed(() =>
  safekeeping.nudge === 'stale'
    ? t('backup.nudgeStale', { date: formatDate(safekeeping.lastBackupAt, language.code) })
    : t('backup.nudgeNever'),
)

/** The shelf panel, and what it was opened on. Null when it is shut. */
const editing = ref<ShelfTarget | null>(null)

/**
 * The shelf button. With no shelves yet it makes the first one — grouping a
 * shelf by topics it does not have would only show one shelf called "not on a
 * shelf". After that it switches between shelves and everything together.
 */
function onArrange(): void {
  if (topics.topics.length === 0) editing.value = { kind: 'new' }
  else topics.setArrange(topics.grouped ? 'all' : 'topics')
}
const arrangeLabel = computed(() => {
  if (topics.topics.length === 0) return t('library.newShelfFirst')
  return topics.grouped ? t('library.arrangeAll') : t('library.arrangeTopics')
})

/** Spent is what the books have cost; balance is what is left to spend with.
 *  The second only exists once there is a key to ask with. */
const hasKey = computed(() => settings.apiKey.trim().length > 0)
const fileInput = ref<HTMLInputElement | null>(null)
const backupInput = ref<HTMLInputElement | null>(null)
const backup = useBackupStore()
const backupBusy = computed(() => backup.busy || backup.restoring)

const sortOpen = ref(false)
const sortWrap = ref<HTMLDivElement | null>(null)
const sortMenu = ref<HTMLDivElement | null>(null)
/**
 * How far the menu has to slide to stay on screen. It hangs from its BUTTON —
 * a menu that appears somewhere else on the page is a menu you have to hunt
 * for — and only moves as far as the edge forces it to.
 */
const sortShift = ref(0)

function toggleSort(): void {
  sortOpen.value = !sortOpen.value
  if (!sortOpen.value) return
  // Measured after it renders, with the old shift cleared, so what comes back
  // is where it would land on its own.
  sortShift.value = 0
  void nextTick(() => {
    const box = sortMenu.value?.getBoundingClientRect()
    if (box) sortShift.value = shiftIntoView(box, window.innerWidth)
  })
}

function pickSort(value: LibrarySort): void {
  library.setSort(value)
  sortOpen.value = false
}

/** The archive button's menu: save a backup, or restore one. Same hanging rule as sort. */
const backupOpen = ref(false)
const backupWrap = ref<HTMLDivElement | null>(null)
const backupMenu = ref<HTMLDivElement | null>(null)
const backupShift = ref(0)

function toggleBackup(): void {
  backupOpen.value = !backupOpen.value
  if (!backupOpen.value) return
  backupShift.value = 0
  void nextTick(() => {
    const box = backupMenu.value?.getBoundingClientRect()
    if (box) backupShift.value = shiftIntoView(box, window.innerWidth)
  })
}

function pickBackup(kind: 'save' | 'restore'): void {
  backupOpen.value = false
  if (kind === 'save') void onExport()
  else backupInput.value?.click()
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target as Node
  if (sortOpen.value && !sortWrap.value?.contains(target)) sortOpen.value = false
  if (backupOpen.value && !backupWrap.value?.contains(target)) backupOpen.value = false
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (selecting.value && !sortOpen.value && !backupOpen.value && !editing.value) stopSelecting()
  sortOpen.value = false
  backupOpen.value = false
}

onMounted(() => {
  if (!library.loaded) void library.load()
  void topics.load()
  void spend.load()
  void stats.load()
  // Cached for a minute in the store, so walking in and out of a book does not
  // ask NanoGPT the same question five times.
  void balance.refresh()
  void safekeeping.check()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  // The Undo lives on this page; leaving it settles the removal.
  void library.commitRemoval()
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})

function openFilePicker(): void {
  fileInput.value?.click()
}

/** No books, or too few for a grid (DES-09): the shelf stands alone. */
const empty = computed(() => library.loaded && library.books.length === 0)
/** Flashcards due across every book: the library is where a daily review starts. */
const cards = useCardsStore()
void cards.load()
const cardsDue = computed(() => cards.dueFor(null).length)
const reviewLabel = computed(() =>
  cardsDue.value > 0 ? t('library.reviewDue', { n: cardsDue.value }) : t('library.review'),
)
const full = computed(() => isFullLibrary(library.books.length))
/** Nothing spent is not a figure worth showing a new reader (DES-08). */
const anySpend = computed(() => spend.totalUsd > 0 || spend.hasUnpriced || spend.hasEstimated)

/**
 * Books can be dropped anywhere on the library, not only on the empty shelf's
 * drop zone: dragging a file from a folder is how a lot of people add things,
 * and a target that only exists when the shelf is empty is a target learnt once
 * and then lost. Only files count — a dragged link or image from the page is
 * not a book.
 */
const dropping = ref(false)
let dragDepth = 0
function carriesFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}
function onDragEnter(event: DragEvent): void {
  if (!carriesFiles(event)) return
  dragDepth += 1
  dropping.value = true
}
function onDragOver(event: DragEvent): void {
  if (!carriesFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}
function onDragLeave(event: DragEvent): void {
  if (!carriesFiles(event)) return
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dropping.value = false
}
async function onDrop(event: DragEvent): Promise<void> {
  if (!carriesFiles(event)) return
  event.preventDefault()
  dragDepth = 0
  dropping.value = false
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length > 0) await library.importFiles(files)
}

const sampleFailed = ref(false)
async function trySample(): Promise<void> {
  sampleFailed.value = (await library.addSampleBook()) === null
}

async function onFilesSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    await library.importFiles(Array.from(input.files))
  }
  input.value = ''
}

async function onRemove(id: string): Promise<void> {
  await library.removeBook(id)
}

/**
 * Choosing several books at once — to remove them in one go. Started by the
 * header's Select button, by a cover's corner ring on hover, or by a long
 * press on a cover on a touch screen. While it lasts, a press on a cover
 * picks the book rather than opening it.
 */
const selecting = ref(false)
const selected = ref<Set<string>>(new Set())
function onSelect(id: string): void {
  selecting.value = true
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
function toggleSelecting(): void {
  if (selecting.value) stopSelecting()
  else selecting.value = true
}
function stopSelecting(): void {
  selecting.value = false
  selected.value = new Set()
}
function selectAll(): void {
  const all = library.books.map((book) => book.id)
  selected.value = selected.value.size >= all.length ? new Set() : new Set(all)
}
/** Every chosen book is already finished: the bar's Finished shows pressed. */
const selectedAllFinished = computed(
  () =>
    selected.value.size > 0 &&
    library.books.every((book) => !selected.value.has(book.id) || book.finishedAt != null),
)
/** Finished for all of them — or, when all of them already are, for none. */
async function finishSelected(): Promise<void> {
  await library.setFinished(selected.value, !selectedAllFinished.value)
}
function shelveSelected(): void {
  if (selected.value.size > 0) editing.value = { kind: 'books', bookIds: [...selected.value] }
}
async function removeSelected(): Promise<void> {
  const ids = [...selected.value]
  stopSelecting()
  if (ids.length > 0) await library.removeBooks(ids)
}
// A book that leaves the shelf some other way is no longer chosen; a shelf
// too small for the grid has nothing to choose from.
watch(
  () => library.books,
  (books) => {
    if (selected.value.size === 0) return
    const present = new Set(books.map((book) => book.id))
    const kept = [...selected.value].filter((id) => present.has(id))
    if (kept.length !== selected.value.size) selected.value = new Set(kept)
  },
)
watch(
  () => full.value,
  (isFull) => {
    if (!isFull) stopSelecting()
  },
)

const removedLine = computed(() => {
  const pending = library.pendingRemoval
  if (!pending) return ''
  const only = pending.taken.length === 1 ? pending.taken[0] : undefined
  return only
    ? t('library.removed', { title: only.item.title })
    : t('library.removedMany', { count: pending.taken.length })
})
const removedDetail = computed(() => {
  const pending = library.pendingRemoval
  if (!pending?.carriesWork) return undefined
  return pending.taken.length === 1 ? t('library.removedWork') : t('library.removedWorkMany')
})

async function onExport(): Promise<void> {
  await backup.save(t('library.exportFailed'))
}

/** A backup is opened and planned, never applied, until the reader says so. */
async function onImportBackup(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await backup.choose(file, t('library.importFailed'))
}

async function onConfirmRestore(): Promise<void> {
  // Stores cache per-book state; a reload is the honest way to refresh everything.
  if (await backup.confirm(t('library.importFailed'))) window.location.reload()
}
</script>

<template>
  <section
    class="library"
    :class="{ dropping, selecting }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <!-- No rule under the header while the shelf stands below it: the shelf's
         own heading already opens the section, and two lines read as a fence. -->
    <header class="library-header" :class="{ 'over-shelf': library.shelf.length > 0 }">
      <div class="heading">
        <h1 class="page-title">{{ t('library.title') }}</h1>
        <!-- Two halves of the same sentence: what the reading has cost, and
             what is left to read with. The balance is a button because the
             only thing anyone wants from a number like that is a fresher
             one. -->
        <div class="ledger">
          <p
            v-if="anySpend"
            class="spend"
            data-testid="library-spend"
            :title="spend.hasEstimated ? t('spend.estimated') : undefined"
          >
            {{
              t('library.totalSpent', {
                amount: `${spend.hasEstimated ? '≈' : ''}${formatUsd(spend.totalUsd, language.code)}`,
              })
            }}<span v-if="spend.hasUnpriced">+</span>
          </p>
          <template v-if="hasKey">
            <span v-if="anySpend" class="ledger-dot" aria-hidden="true">·</span>
            <button
              type="button"
              class="balance"
              data-testid="library-balance"
              :disabled="balance.loading"
              :title="balance.failure ? balance.failure.message : t('library.balanceRefresh')"
              @click="balance.refresh(true)"
            >
              <template v-if="balance.usd !== null">{{
                t('library.balance', { amount: formatUsd(balance.usd, language.code) })
              }}</template>
              <template v-else-if="balance.loading">{{ t('library.balanceLoading') }}</template>
              <template v-else>{{ t('library.balanceUnknown') }}</template>
            </button>
          </template>
        </div>
      </div>
      <div class="header-actions">
        <!-- Adding books comes first and comes biggest: on an empty shelf it is
             the only thing to do, and on a full one it is still the thing
             reached for most. The rest are icons of one size beside it, and
             the row centres them against it. -->
        <button
          type="button"
          class="icon-btn add-btn"
          data-testid="add-books"
          :disabled="library.importing"
          :aria-label="library.importing ? t('library.adding') : t('library.add')"
          :title="library.importing ? t('library.addingShort') : t('library.add')"
          @click="openFilePicker"
        >
          <IconPlus class="add-icon" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="icon-btn"
          data-testid="view-toggle"
          :disabled="!full"
          :aria-label="library.view === 'big' ? t('library.viewCompact') : t('library.viewBig')"
          :title="
            library.view === 'big' ? t('library.viewCompactShort') : t('library.viewBigShort')
          "
          @click="library.toggleView()"
        >
          <span class="morph-stack" aria-hidden="true">
            <IconGrid :cells="2" class="ctl-icon" :class="{ off: library.view !== 'big' }" />
            <IconGrid :cells="3" class="ctl-icon" :class="{ off: library.view !== 'compact' }" />
          </span>
        </button>
        <button
          type="button"
          class="icon-btn"
          data-testid="select-toggle"
          :disabled="!full"
          :aria-pressed="selecting"
          :aria-label="t('library.select')"
          :title="t('library.selectShort')"
          @click="toggleSelecting"
        >
          <IconChoose class="ctl-icon-fixed" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="icon-btn"
          data-testid="arrange-toggle"
          :disabled="!full"
          :aria-pressed="topics.grouped"
          :aria-label="arrangeLabel"
          :title="arrangeLabel"
          @click="onArrange"
        >
          <IconShelf class="ctl-icon-fixed" aria-hidden="true" />
        </button>
        <!-- Flashcards, every book's: shown once there are any. -->
        <button
          v-if="cards.cards.length > 0"
          type="button"
          class="icon-btn review-btn"
          data-testid="review-open"
          :aria-label="reviewLabel"
          :title="reviewLabel"
          @click="ui.openReview(null)"
        >
          <IconCards class="ctl-icon-fixed" aria-hidden="true" />
          <span v-if="cardsDue > 0" class="due-badge" data-testid="review-due">{{
            cardsDue > 99 ? '99+' : cardsDue
          }}</span>
        </button>
        <!-- One question the shelf could not answer until now: "which book
             was that sentence in?" -->
        <button
          type="button"
          class="icon-btn"
          data-testid="stats-open"
          :disabled="empty"
          :aria-label="t('library.stats')"
          :title="t('library.stats')"
          @click="ui.toggleOverlay('stats')"
        >
          <IconTally class="ctl-icon-fixed" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="icon-btn"
          data-testid="shelf-search"
          :disabled="empty"
          :aria-label="t('library.search')"
          :title="t('library.searchShort')"
          @click="ui.toggleOverlay('shelf')"
        >
          <IconSearch class="ctl-icon-fixed" aria-hidden="true" />
        </button>
        <div ref="sortWrap" class="sort-wrap">
          <button
            type="button"
            class="icon-btn"
            data-testid="sort-button"
            :disabled="!full"
            aria-haspopup="menu"
            :aria-expanded="sortOpen"
            :aria-label="t('library.sort')"
            :title="t('library.sort')"
            @click="toggleSort"
          >
            <IconRank class="ctl-icon-fixed" aria-hidden="true" />
          </button>
          <Transition name="pop-fade">
            <div
              v-if="sortOpen"
              ref="sortMenu"
              class="sort-menu"
              role="menu"
              :aria-label="t('library.sortBy')"
              :style="{ transform: `translateX(${sortShift}px)` }"
            >
              <button
                v-for="option in LIBRARY_SORT_OPTIONS"
                :key="option.id"
                type="button"
                role="menuitemradio"
                class="sort-option"
                :aria-checked="library.sort === option.id"
                :data-testid="`sort-option-${option.id}`"
                @click="pickSort(option.id)"
              >
                <span class="sort-tick" aria-hidden="true">{{
                  library.sort === option.id ? '◆' : ''
                }}</span>
                {{ t(option.labelKey) }}
              </button>
            </div>
          </Transition>
        </div>
        <!-- Saving and restoring share one archive button, opening into two
             worded choices: their two icons (a tray up, a tray down) could not
             be told apart, and neither is something done every day (DES-11). -->
        <div ref="backupWrap" class="sort-wrap">
          <button
            type="button"
            class="icon-btn"
            data-testid="backup-menu"
            :disabled="backupBusy"
            :aria-expanded="backupOpen"
            aria-haspopup="menu"
            :aria-label="t('library.backup')"
            :title="t('library.backup')"
            @click="toggleBackup"
          >
            <IconArchive dir="out" class="ctl-icon-fixed" aria-hidden="true" />
          </button>
          <Transition name="pop-fade">
            <div
              v-if="backupOpen"
              ref="backupMenu"
              class="sort-menu"
              role="menu"
              :aria-label="t('library.backup')"
              :style="{ transform: `translateX(${backupShift}px)` }"
            >
              <button
                type="button"
                role="menuitem"
                class="sort-option"
                data-testid="export-library"
                :disabled="backupBusy || empty"
                @click="pickBackup('save')"
              >
                <IconArchive dir="out" class="menu-icon" aria-hidden="true" />
                {{ t('library.export') }}
              </button>
              <button
                type="button"
                role="menuitem"
                class="sort-option"
                data-testid="import-backup"
                :disabled="backupBusy"
                @click="pickBackup('restore')"
              >
                <IconArchive dir="in" class="menu-icon" aria-hidden="true" />
                {{ t('library.import') }}
              </button>
            </div>
          </Transition>
        </div>
        <input
          ref="backupInput"
          type="file"
          accept=".zip,application/zip"
          hidden
          data-testid="backup-file-input"
          @change="onImportBackup"
        />
      </div>
      <input
        ref="fileInput"
        type="file"
        accept=".pdf,.epub,.txt,.md,.markdown,application/pdf,application/epub+zip,text/plain,text/markdown"
        multiple
        hidden
        data-testid="book-file-input"
        @change="onFilesSelected"
      />
    </header>

    <Transition name="panel-rise">
      <aside v-if="safekeeping.nudge !== 'none'" class="safekeeping" data-testid="backup-nudge">
        <p class="safekeeping-line">{{ nudgeLine }}</p>
        <div class="safekeeping-actions">
          <button
            type="button"
            class="btn-gold"
            data-testid="backup-nudge-save"
            :disabled="backupBusy"
            @click="onExport"
          >
            {{ t('backup.save') }}
          </button>
          <button type="button" data-testid="backup-nudge-later" @click="safekeeping.dismiss()">
            {{ t('backup.later') }}
          </button>
        </div>
      </aside>
    </Transition>
    <Transition name="panel-rise">
      <aside v-if="backup.ready" class="safekeeping" data-testid="backup-ready">
        <p class="safekeeping-line">{{ t('backup.ready') }}</p>
        <div class="safekeeping-actions">
          <button
            type="button"
            class="btn-gold"
            data-testid="backup-ready-save"
            @click="backup.handOver()"
          >
            {{ t('backup.readySave') }}
          </button>
        </div>
      </aside>
    </Transition>
    <Transition name="panel-rise">
      <p v-if="backup.error" class="errors" role="alert">{{ backup.error }}</p>
    </Transition>
    <Transition name="panel-rise">
      <aside
        v-if="library.duplicates.length > 0"
        class="safekeeping"
        role="status"
        data-testid="duplicate-notice"
      >
        <ul class="safekeeping-line duplicates">
          <li v-for="copy in library.duplicates" :key="copy.fileName + copy.bookId">
            {{ t('library.duplicate', { title: copy.title }) }}
            <RouterLink :to="`/book/${copy.bookId}`" data-testid="duplicate-open">{{
              t('library.duplicateOpen')
            }}</RouterLink>
          </li>
        </ul>
        <div class="safekeeping-actions">
          <button
            type="button"
            data-testid="duplicate-dismiss"
            @click="library.dismissDuplicates()"
          >
            {{ t('library.dismissErrors') }}
          </button>
        </div>
      </aside>
    </Transition>
    <Transition name="panel-rise">
      <div v-if="library.errors.length > 0" class="errors" role="alert">
        <p v-for="message in library.errors" :key="message">{{ message }}</p>
        <button type="button" @click="library.dismissErrors">
          {{ t('library.dismissErrors') }}
        </button>
      </div>
    </Transition>

    <Transition name="panel-rise">
      <div v-if="empty" class="empty" data-testid="library-empty">
        <img class="empty-plate" :src="libraryPlate" alt="" width="1120" height="630" />
        <h2 class="empty-line">{{ t('library.emptyTitle') }}</h2>
        <p class="empty-sub">{{ t('library.emptySub') }}</p>
        <!-- The drop zone is also the button: a click opens the same picker
             as the + above, so the biggest thing on the page does the one
             thing there is to do. -->
        <button
          type="button"
          class="drop-zone"
          :class="{ active: dropping }"
          data-testid="drop-zone"
          :disabled="library.importing"
          @click="openFilePicker"
        >
          <IconPlus class="drop-icon" aria-hidden="true" />
          <span class="drop-line">{{ t('library.dropLine') }}</span>
          <span class="drop-sub">{{ t('library.dropSub') }}</span>
        </button>
        <div class="empty-actions">
          <button
            type="button"
            data-testid="try-sample"
            :disabled="library.importing"
            @click="trySample"
          >
            {{ t('library.trySample') }}
          </button>
          <button
            type="button"
            data-testid="restore-backup"
            :disabled="backupBusy"
            @click="backupInput?.click()"
          >
            {{ t('library.restoreBackup') }}
          </button>
        </div>
        <p v-if="sampleFailed" class="errors" role="alert">{{ t('library.sampleFailed') }}</p>
      </div>
    </Transition>

    <!-- The book you left last, in front and turned to its cover; everything
         else on the go beside it, then the rest of the library, spine out. -->
    <Transition name="panel-rise">
      <ReadingShelf
        v-if="library.shelf.length > 0"
        :books="library.shelf"
        :full="full"
        @remove="onRemove"
        @toggle-finished="library.toggleFinished"
        @shelves="editing = { kind: 'book', bookId: $event }"
      />
    </Transition>

    <!-- A group rather than a plain list so a re-sort is something you can
         WATCH: each book keeps its identity and glides to its new place, which
         is the difference between "the shelf changed" and "these books moved". -->
    <!-- Shelves by topic: one labelled shelf per topic, a book on every shelf
         it belongs to, and the books on none at the end. -->
    <template v-if="full && topics.grouped">
      <section
        v-for="shelf in topics.shelves"
        :key="shelf.topic ?? '\u0000loose'"
        class="topic-shelf"
        data-testid="topic-shelf"
        :data-topic="shelf.topic ?? ''"
      >
        <ShelfHeading
          :topic="shelf.topic"
          :count="shelf.books.length"
          :folded="topics.isFolded(shelf.topic)"
          @fold="topics.toggleFold(shelf.topic)"
          @edit="editing = { kind: 'shelf', topic: shelf.topic ?? '' }"
        />
        <template v-if="!topics.isFolded(shelf.topic)">
          <p v-if="shelf.books.length === 0" class="shelf-empty">
            {{ t('shelves.empty') }}
            <button type="button" @click="editing = { kind: 'shelf', topic: shelf.topic ?? '' }">
              {{ t('shelves.fill') }}
            </button>
          </p>
          <TransitionGroup
            v-else
            tag="div"
            name="shelf-card"
            class="shelf on-topic"
            :class="library.view"
          >
            <BookCard
              v-for="book in shelf.books"
              :key="book.id"
              :book="book"
              :view="library.view"
              :selecting="selecting"
              :selected="selected.has(book.id)"
              @select="onSelect"
              @remove="onRemove"
              @toggle-finished="library.toggleFinished"
              @shelves="editing = { kind: 'book', bookId: $event }"
            />
          </TransitionGroup>
        </template>
      </section>
      <button
        type="button"
        class="new-shelf"
        data-testid="new-shelf"
        @click="editing = { kind: 'new' }"
      >
        + {{ t('shelves.new') }}
      </button>
    </template>
    <TransitionGroup
      v-else-if="full"
      tag="div"
      name="shelf-card"
      class="shelf"
      :class="library.view"
      data-testid="shelf"
    >
      <BookCard
        v-for="book in library.sortedBooks"
        :key="book.id"
        :book="book"
        :view="library.view"
        :selecting="selecting"
        :selected="selected.has(book.id)"
        @select="onSelect"
        @remove="onRemove"
        @toggle-finished="library.toggleFinished"
        @shelves="editing = { kind: 'book', bookId: $event }"
      />
    </TransitionGroup>
    <Transition name="veil-fade">
      <ShelfEditor v-if="editing" :target="editing" @close="editing = null" />
    </Transition>
    <Transition name="veil-fade">
      <RestoreConfirm
        v-if="backup.pending"
        :pending="backup.pending"
        :restoring="backup.restoring"
        @confirm="onConfirmRestore"
        @cancel="backup.cancel()"
      />
    </Transition>
    <Transition name="panel-rise">
      <SelectionBar
        v-if="selecting"
        :count="selected.size"
        :total="library.books.length"
        :all-finished="selectedAllFinished"
        @all="selectAll"
        @shelves="shelveSelected"
        @finished="finishSelected"
        @remove="removeSelected"
        @done="stopSelecting"
      />
    </Transition>
    <Transition name="panel-rise">
      <UndoToast
        v-if="library.pendingRemoval && !selecting"
        :key="library.pendingRemoval.taken.map((taken) => taken.item.id).join()"
        data-testid="undo-remove"
        :message="removedLine"
        :detail="removedDetail"
        :action-label="t('library.undo')"
        :duration="UNDO_WINDOW_MS"
        @action="library.undoRemove()"
      />
    </Transition>
  </section>
</template>

<style scoped>
.library {
  max-width: 68rem;
  margin: 2.2rem auto 4rem;
  padding: 0 clamp(1rem, 3vw, 2rem);
}
.library-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding-bottom: 1.1rem;
  border-bottom: 1px solid var(--hair-soft);
}
.library-header.over-shelf {
  border-bottom: 0;
}
.page-title {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.6rem;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  margin: 0;
}
.spend {
  margin: 0.35rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.ledger {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
}
.ledger-dot {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--text-faint);
}
/* A line of the same ledger, not a control that shouts: the type is the
   spend's own, and only the gold says it can be pressed. */
.balance {
  margin: 0.35rem 0 0;
  padding: 0;
  border: none;
  background: none;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--gold);
  cursor: pointer;
}
.balance:hover:not(:disabled) {
  border: none;
  text-decoration: underline;
}
.balance:disabled {
  color: var(--text-faint);
  cursor: default;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.icon-btn {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  padding: 0;
  border-radius: 50%;
  color: var(--text-dim);
}
.icon-btn:hover:not(:disabled),
.icon-btn[aria-expanded='true'] {
  color: var(--gold);
  border-color: var(--hair);
}
/* How many cards are due, pinned to the cards' corner. */
.review-btn {
  position: relative;
}
.due-badge {
  position: absolute;
  top: -0.25rem;
  inset-inline-end: -0.3rem;
  min-width: 1.05rem;
  height: 1.05rem;
  padding: 0 0.25rem;
  border-radius: 0.6rem;
  background: var(--gold);
  color: var(--gold-ink);
  font-family: var(--font-mono);
  font-size: 0.55rem;
  line-height: 1.05rem;
  text-align: center;
}
/* The one action a shelf with no books on it needs: gold, like the plate in
   the reader, and half again the size of its neighbours so the row has an
   obvious first move. */
.add-btn {
  width: 3rem;
  height: 3rem;
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
  box-shadow: 0 6px 18px rgba(240, 174, 47, 0.18);
}
.add-icon {
  width: 24px;
  height: 24px;
  display: block;
}
.add-btn:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
  border-color: var(--gold-mid);
}
.add-btn:disabled {
  opacity: 0.6;
}
.morph-stack {
  position: relative;
  width: 18px;
  height: 18px;
  display: block;
}
.ctl-icon {
  position: absolute;
  inset: 0;
  width: 18px;
  height: 18px;
  display: block;
  transition:
    opacity 0.2s ease,
    transform 0.24s var(--ease-wipe);
}
.ctl-icon.off {
  opacity: 0;
  transform: rotate(-70deg) scale(0.7);
  pointer-events: none;
}
.ctl-icon-fixed {
  width: 18px;
  height: 18px;
  display: block;
}
.sort-wrap {
  position: relative;
}
.sort-menu {
  position: absolute;
  top: calc(100% + 0.45rem);
  inset-inline-end: 0;
  z-index: 30;
  min-width: 9.5rem;
  padding: 0.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.4);
}
.sort-option {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  border: 0;
  background: transparent;
  text-align: start;
  padding: 0.45em 0.7em;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--text-dim);
}
.sort-option:hover {
  color: var(--gold);
  background: color-mix(in srgb, var(--gold) 8%, transparent);
}
.sort-option[aria-checked='true'] {
  color: var(--gold);
}
.sort-option:disabled {
  opacity: 0.45;
  cursor: default;
  background: transparent;
  color: var(--text-dim);
}
.menu-icon {
  width: 14px;
  height: 14px;
  flex: none;
  color: var(--gold);
}
.sort-tick {
  width: 0.8em;
  font-size: 0.55rem;
  color: var(--gold);
}
/* The backup suggestion: a note pinned to the shelf, not an alarm. */
.safekeeping {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.8rem 1.4rem;
  margin: 1.2rem 0 1.4rem;
  padding: 0.85rem 1.1rem;
  /* A bookplate's double rule rather than a stripe down one side. */
  border: 1px solid var(--hair);
  outline: 1px solid var(--hair-soft);
  outline-offset: 3px;
  border-radius: 1px;
  background: var(--bg-panel);
}
.safekeeping-line {
  flex: 1 1 22rem;
  margin: 0;
  font-family: var(--font-body);
  font-size: 0.98rem;
  line-height: 1.45;
  color: var(--text);
}
.safekeeping-actions {
  display: flex;
  gap: 0.6rem;
}
.duplicates {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 0.25rem;
}
.duplicates a {
  margin-inline-start: 0.4em;
  color: var(--gold-ink);
}
.errors {
  border: 1px solid var(--danger);
  border-radius: 2px;
  color: var(--danger);
  padding: 0.5rem 1rem;
  margin: 1rem 0;
}
/* Room under the last row for the bar, so no book hides behind it. */
.library.selecting {
  padding-bottom: 6rem;
}
.shelf {
  display: grid;
  margin-top: 1.8rem;
  /* A card being removed leaves the flow (see .shelf-card-leave-active) and is
     positioned against this box while it goes. */
  position: relative;
}
/*
 * How many books to a row.
 *
 * Counted rather than fitted. `auto-fill` with a minimum track sounds like the
 * right tool and is the reason a phone was showing ONE cover the height of the
 * screen: a 11.5rem minimum simply does not fit twice into 358px, so the
 * shelf gave up and made one enormous column. A number of columns per
 * breakpoint is the promise actually being made — four on a phone, six on a
 * desk — and the covers take whatever width that leaves.
 *
 * The two views differ in the writing AND the size: the view with the words
 * shows a title, an author and a bar under each cover; the big-cover view
 * shows covers alone, and larger, fewer to the row.
 */
.shelf.compact {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.5rem 0.9rem;
}
@media (min-width: 560px) {
  .shelf.compact {
    grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
    gap: 1.8rem 1.5rem;
  }
}
/* Big covers: nothing but the covers, and BIGGER than in the view with the
   words — the point of it is finding a book by its cover at a glance, as in
   any library app (Angel, 2026-12-03). It used to pack more to a row than
   the other view, so its covers were the smaller ones: 81px wide on a
   phone against 172. Now two to a row on a phone, three on a tablet, four
   on a desk. */
.shelf.big {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.1rem 0.9rem;
}
@media (min-width: 560px) {
  .shelf.big {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.6rem 1.4rem;
  }
}
@media (min-width: 900px) {
  .shelf.big {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1.9rem 1.8rem;
  }
}
/* On a topic shelf the heading already makes the gap above. */
.shelf.on-topic {
  margin-top: 0;
  padding-bottom: 1.4rem;
  border-bottom: 1px solid var(--hair-soft);
}
.shelf-empty {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
  margin: 0;
  padding-bottom: 1.4rem;
  border-bottom: 1px solid var(--hair-soft);
  color: var(--text-faint);
  font-style: italic;
}
.new-shelf {
  display: block;
  width: 100%;
  margin-top: 2rem;
  min-height: 2.75rem;
  border-style: dashed;
  border-color: var(--hair);
  color: var(--gold);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 1.5rem auto 0;
  max-width: 40rem;
  text-align: center;
}
.empty-plate {
  /* Wide, and wider than the words under it: the engraving is the welcome. */
  width: min(40rem, 92vw);
  height: auto;
  margin: 0 0 1.2rem;
  opacity: 0.94;
}
.empty-line {
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: 1.6rem;
  margin: 0 0 0.35rem;
}
.empty-sub {
  margin: 0 0 1.8rem;
  font-style: italic;
  color: var(--text-faint);
  font-size: 0.95rem;
}
.drop-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  padding: 2rem 1.5rem;
  background: transparent;
  border: 1px dashed var(--gold-deep);
  border-radius: 4px;
  color: var(--text);
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    background 0.2s ease;
}
.drop-zone:hover,
.drop-zone:focus-visible,
.drop-zone.active {
  border-color: var(--gold);
  border-style: solid;
  background: rgba(240, 174, 47, 0.06);
}
.drop-icon {
  width: 1.6rem;
  height: 1.6rem;
  color: var(--gold);
}
.drop-line {
  font-family: var(--font-serif);
  font-size: 1.15rem;
}
.drop-sub {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}
.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 1.2rem;
}
/* A file held over any part of the library: the page says it will take it. */
.library.dropping {
  outline: 1px dashed var(--gold);
  outline-offset: 0.6rem;
  border-radius: 4px;
}
</style>
