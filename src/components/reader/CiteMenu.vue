<script setup lang="ts">
/**
 * "Copy as citation": one button, a short list of styles, and the passage on
 * the clipboard with where it came from (lib/cite). Used in the reader's row
 * for a passage just chosen, and under a highlight in the marks panel.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  CITATION_STYLES,
  type Citation,
  type CitationDetails,
  type CitationStyle,
} from '@/lib/cite'
import { copyRich } from '@/services/clipboard'
import { useI18n } from '@/i18n'
import IconCite from '@/components/icons/IconCite.vue'

const props = defineProps<{
  /** Build the citation in a style; null when there is nothing to cite. */
  make: (style: CitationStyle) => Promise<Citation | null>
  /** A text button (the marks panel) rather than an icon (the reader's row). */
  plain?: boolean
  /** The book's details as they are cited now, for the form to start from. */
  loadDetails?: () => Promise<CitationDetails>
  /** Keep what the reader filled in, for every citation of this book. */
  saveDetails?: (details: CitationDetails) => Promise<void>
}>()

const { t } = useI18n()
const open = ref(false)
const state = ref<'idle' | 'copied' | 'failed'>('idle')
const root = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null

const NAMES: Record<CitationStyle, string> = {
  chicago: 'Chicago',
  mla: 'MLA',
  apa: 'APA',
  bibtex: 'BibTeX',
}

/* ————— the book's details, when the file is silent or wrong ————— */
const editing = ref(false)
const form = ref({ publisher: '', year: '', edition: '' })
async function editDetails(): Promise<void> {
  const now = (await props.loadDetails?.().catch(() => null)) ?? {}
  form.value = {
    publisher: now.publisher ?? '',
    year: now.year ?? '',
    edition: now.edition ?? '',
  }
  editing.value = true
}
async function keepDetails(): Promise<void> {
  await props.saveDetails?.({
    publisher: form.value.publisher.trim() || null,
    year: form.value.year.trim() || null,
    edition: form.value.edition.trim() || null,
  })
  editing.value = false
}

async function choose(style: CitationStyle): Promise<void> {
  open.value = false
  const citation = await props.make(style).catch(() => null)
  const ok = citation !== null && (await copyRich(citation.text, citation.html))
  state.value = ok ? 'copied' : 'failed'
  if (timer !== null) clearTimeout(timer)
  timer = setTimeout(() => {
    state.value = 'idle'
    timer = null
  }, 1600)
}

function onPointer(event: PointerEvent): void {
  if (open.value && !root.value?.contains(event.target as Node)) close()
}
function onKey(event: KeyboardEvent): void {
  if (open.value && event.key === 'Escape') close()
}
function close(): void {
  open.value = false
  editing.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointer)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointer)
  document.removeEventListener('keydown', onKey)
  if (timer !== null) clearTimeout(timer)
})

const label = (): string =>
  state.value === 'copied'
    ? t('cite.copied')
    : state.value === 'failed'
      ? t('cite.failed')
      : t('cite.button')
</script>

<template>
  <div ref="root" class="cite-menu" :class="{ plain }">
    <button
      type="button"
      :class="plain ? 'cite-text' : 'page-theme-btn'"
      data-testid="cite-open"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="label()"
      :title="label()"
      @click="open ? close() : (open = true)"
    >
      <template v-if="plain">{{ label() }}</template>
      <IconCite v-else class="ctl-fixed" :class="{ done: state === 'copied' }" aria-hidden="true" />
    </button>
    <span v-if="!plain" class="cite-status" role="status">{{
      state === 'idle' ? '' : label()
    }}</span>
    <Transition name="pop-fade">
      <form
        v-if="open && editing"
        class="cite-list cite-form"
        data-testid="cite-form"
        @submit.prevent="keepDetails"
      >
        <p class="form-note">{{ t('cite.detailsNote') }}</p>
        <label>
          <span>{{ t('cite.publisher') }}</span>
          <input v-model="form.publisher" type="text" data-testid="cite-publisher" />
        </label>
        <label>
          <span>{{ t('cite.year') }}</span>
          <input v-model="form.year" type="text" inputmode="numeric" data-testid="cite-year" />
        </label>
        <label>
          <span>{{ t('cite.edition') }}</span>
          <input
            v-model="form.edition"
            type="text"
            :placeholder="t('cite.editionPlaceholder')"
            data-testid="cite-edition"
          />
        </label>
        <span class="form-actions">
          <button type="button" class="ghost" @click="editing = false">
            {{ t('cards.cancel') }}
          </button>
          <button type="submit" class="keep" data-testid="cite-save">{{ t('cite.save') }}</button>
        </span>
      </form>
      <div v-else-if="open" class="cite-list" role="menu" :aria-label="t('cite.button')">
        <button
          v-for="style in CITATION_STYLES"
          :key="style"
          type="button"
          role="menuitem"
          :data-testid="`cite-${style}`"
          @click="choose(style)"
        >
          {{ NAMES[style] }}
        </button>
        <button
          v-if="saveDetails"
          type="button"
          role="menuitem"
          class="details-item"
          data-testid="cite-details"
          @click="editDetails"
        >
          {{ t('cite.details') }}
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.cite-menu {
  position: relative;
  display: flex;
}
.ctl-fixed.done {
  color: var(--gold);
}
.cite-status {
  position: absolute;
  top: calc(100% + 0.3rem);
  left: 50%;
  translate: -50% 0;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  color: var(--gold);
  pointer-events: none;
}
.cite-list {
  position: absolute;
  top: calc(100% + 0.45rem);
  inset-inline-end: 0;
  z-index: 75;
  min-width: 9rem;
  padding: 0.3rem;
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.4);
}
.plain .cite-list {
  inset-inline-end: auto;
  inset-inline-start: 0;
}
.cite-menu .cite-list button {
  width: 100%;
  padding: 0.45rem 0.6rem;
  border: 0;
  border-radius: 2px;
  background: none;
  text-align: start;
  font-family: var(--font-serif);
  font-size: 0.92rem;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text);
}
.cite-menu .cite-list button:hover,
.cite-menu .cite-list button:focus-visible {
  background: var(--bg-raise);
  color: var(--gold);
}
.cite-menu .cite-list .details-item {
  margin-top: 0.25rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--hair-soft);
  border-radius: 0;
  font-size: 0.82rem;
  color: var(--text-dim);
}
.cite-form {
  min-width: 15rem;
  gap: 0.5rem;
  padding: 0.7rem;
}
.form-note {
  margin: 0;
  font-size: 0.78rem;
  color: var(--text-faint);
}
.cite-form label {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.cite-form input {
  font-family: var(--font-serif);
  font-size: 0.9rem;
  letter-spacing: 0;
  text-transform: none;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
  margin-top: 0.2rem;
}
.cite-menu .cite-form .form-actions button {
  width: auto;
  padding: 0.35rem 0.7rem;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.cite-menu .cite-form .keep {
  color: var(--gold-ink);
  background: var(--gold);
  border: 1px solid var(--gold);
}
.cite-menu .cite-form .ghost {
  border: 1px solid transparent;
  background: none;
  color: var(--text-faint);
}
</style>
