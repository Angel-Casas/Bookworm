<script setup lang="ts">
/**
 * Writing — and drawing — in the margin (ADR-053, ADR-055).
 *
 * It shares the side slot with Bookmarks, Search and the gloss: something the
 * reader summoned, which stays until it is saved or put away. Not a popover
 * over the words — a box you type into for a minute cannot sit on the text
 * you are writing about, and a phone's keyboard would bury it anyway.
 *
 * Two pages to it: Write, the words; Draw, an ink card — a small sheet with
 * the same pens as a PDF page, which is how an EPUB (whose pages re-flow) is
 * drawn in at all. The drawing is kept as it is drawn; the words when saved.
 *
 * It only edits. What it is attached to (a passage, a highlight, a page) is
 * the reader view's business.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import IconAnnotate from '@/components/icons/IconAnnotate.vue'
import IconClose from '@/components/icons/IconClose.vue'
import InkLayer from '@/components/reader/InkLayer.vue'
import InkToolbar from '@/components/reader/InkToolbar.vue'
import { MAX_COMMENT_LENGTH } from '@/lib/annotate'
import { CARD_HEIGHT, CARD_WIDTH, type InkWhere } from '@/lib/ink'
import { useI18n } from '@/i18n'
import { useHandwritingStore } from '@/stores/handwriting'
import { useInkStore } from '@/stores/ink'
import { useSettingsStore } from '@/stores/settings'

const props = defineProps<{
  /** The book's words this is about, if a passage was chosen. */
  quote: string | null
  /** Where it is: "Page 12", a section's name. */
  place: string
  /** What was written before, when rewriting. */
  initial: string
  /** Rewriting something kept: offer to rub it out. */
  canDelete: boolean
  /** The ink card. */
  where: InkWhere
  /** Open on Draw rather than Write. */
  startDrawing?: boolean
  /** The book's own model, tried first for reading handwriting. */
  bookModelId?: string | null
}>()
const emit = defineEmits<{ save: [text: string]; remove: []; close: [] }>()

const { t } = useI18n()
const draft = ref(props.initial)
const field = ref<HTMLTextAreaElement | null>(null)
const mode = ref<'write' | 'draw'>(props.startDrawing ? 'draw' : 'write')
const ink = useInkStore()
const handwriting = useHandwritingStore()
const settings = useSettingsStore()
const hasDrawing = computed(() => ink.strokesFor(props.where).length > 0)

/**
 * Read the card into words (ADR-056): one paid request to a model that reads
 * images. The words join what is on the Write page, for the reader to check;
 * nothing is saved until they press Save.
 */
async function readHandwriting(): Promise<void> {
  const text = await handwriting.read(props.where.bookId, ink.strokesFor(props.where))
  if (!text) return
  draft.value = draft.value.trim().length > 0 ? `${draft.value.trimEnd()}\n\n${text}` : text
  show('write')
}

onBeforeUnmount(() => {
  handwriting.cancel()
  handwriting.failure = null
})

function focusField(): void {
  // The reader came here to write: put the caret at the end of what is there.
  void nextTick(() => {
    const box = field.value
    if (!box) return
    box.focus({ preventScroll: true })
    box.setSelectionRange(box.value.length, box.value.length)
  })
}

onMounted(() => {
  if (mode.value === 'write') focusField()
  handwriting.bookModelId = props.bookModelId ?? null
  // Which models read images comes from the model list: fetch it here rather
  // than trust that Settings was opened first (LESSONS 2026-09-01).
  void settings.loadModels()
})

function show(next: 'write' | 'draw'): void {
  mode.value = next
  if (next === 'write') focusField()
}

function onKeydown(event: KeyboardEvent): void {
  // These belong to the sheet, not to the reader behind it (Esc would otherwise
  // peel back the reader's own layers too).
  if (event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
  } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    event.stopPropagation()
    emit('save', draft.value)
  }
}
</script>

<template>
  <aside
    class="annotation-sheet"
    data-testid="annotation-sheet"
    :aria-label="t('annotate.title')"
    @keydown="onKeydown"
  >
    <header>
      <IconAnnotate class="sheet-mark" aria-hidden="true" />
      <strong class="place">{{ place || t('annotate.title') }}</strong>
      <button
        type="button"
        class="x-btn"
        data-testid="annotation-close"
        :aria-label="t('annotate.cancel')"
        :title="t('annotate.cancel')"
        @click="emit('close')"
      >
        <IconClose class="x-icon" aria-hidden="true" />
      </button>
    </header>
    <blockquote v-if="quote" class="quote" data-testid="annotation-quote">{{ quote }}</blockquote>
    <div class="modes" role="group" :aria-label="t('annotate.title')">
      <button
        type="button"
        data-testid="annotation-write"
        :class="{ active: mode === 'write' }"
        :aria-pressed="mode === 'write'"
        @click="show('write')"
      >
        {{ t('annotate.write') }}
      </button>
      <button
        type="button"
        data-testid="annotation-draw"
        :class="{ active: mode === 'draw' }"
        :aria-pressed="mode === 'draw'"
        @click="show('draw')"
      >
        {{ t('annotate.draw') }}
      </button>
    </div>
    <!-- Both stay mounted: switching to the drawing and back keeps the words
         being typed, and the other way round. -->
    <div v-show="mode === 'write'" class="write">
      <textarea
        ref="field"
        v-model="draft"
        class="field"
        data-testid="annotation-field"
        rows="6"
        :maxlength="MAX_COMMENT_LENGTH"
        :aria-label="t('annotate.field')"
        :placeholder="t('annotate.placeholder')"
      ></textarea>
    </div>
    <div v-if="mode === 'draw'" class="draw" data-testid="annotation-card">
      <InkToolbar :where="where" inline />
      <InkLayer :where="where" :width="CARD_WIDTH" :height="CARD_HEIGHT" card />
      <!-- Handwriting into words, by a model that reads images: offered once
           there is something drawn, and only with a model that can. -->
      <div v-if="hasDrawing" class="read-row">
        <button
          v-if="handwriting.model"
          type="button"
          class="read"
          data-testid="handwriting-read"
          :disabled="handwriting.pending"
          :title="t('annotate.readTitle')"
          @click="readHandwriting"
        >
          {{
            handwriting.pending
              ? t('annotate.reading')
              : t('annotate.readWith', { model: handwriting.model.name })
          }}
        </button>
        <p v-else class="hint" data-testid="handwriting-unavailable">
          {{ t('annotate.noVision') }}
        </p>
        <p
          v-if="handwriting.failure"
          class="trouble"
          role="alert"
          data-testid="handwriting-failure"
        >
          {{ handwriting.failure.message }}
        </p>
      </div>
    </div>
    <p class="hint">{{ mode === 'draw' ? t('annotate.drawHint') : t('annotate.hint') }}</p>
    <div class="actions">
      <button
        v-if="canDelete"
        type="button"
        class="remove"
        data-testid="annotation-delete"
        @click="emit('remove')"
      >
        {{ t('annotate.delete') }}
      </button>
      <span class="spacer"></span>
      <button type="button" data-testid="annotation-cancel" @click="emit('close')">
        {{ t('annotate.cancel') }}
      </button>
      <button type="button" class="save" data-testid="annotation-save" @click="emit('save', draft)">
        {{ t('annotate.save') }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.annotation-sheet {
  width: 100%;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--bg-panel);
  padding: 0.9rem;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
header {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.sheet-mark {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  color: var(--gold);
}
.place {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.x-btn {
  display: grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: none;
  color: var(--text-faint);
}
.x-icon {
  width: 15px;
  height: 15px;
  display: block;
}
.quote {
  margin: 0;
  max-height: 6.5em;
  overflow-y: auto;
  color: var(--text-faint);
  font-size: 0.82rem;
  line-height: 1.5;
  border-inline-start: 2px solid var(--hair);
  padding-inline-start: 0.6rem;
}
.modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.3rem;
}
.modes .active {
  font-weight: 700;
  text-decoration: underline;
  color: var(--gold);
}
.field {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  min-height: 7rem;
  font: inherit;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--text);
  background: var(--bg-raise, transparent);
  border: 1px solid var(--hair);
  border-radius: 3px;
  padding: 0.5rem 0.6rem;
}
.draw {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.read-row {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.read {
  align-self: flex-start;
}
.trouble {
  margin: 0;
  color: var(--danger);
  font-size: 0.75rem;
}
.hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 0.7rem;
}
.actions {
  display: flex;
  gap: 0.4rem;
  align-items: center;
}
.spacer {
  flex: 1;
}
.remove {
  color: var(--text-faint);
}
.save {
  font-weight: 700;
}
</style>
