<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatDuration } from '@/lib/format'
import { formatBytes } from '@/lib/metadata'
import { formatProgress } from '@/lib/pagination'
import { useStatsStore } from '@/stores/stats'
import { useLanguageStore } from '@/stores/language'
import IconClose from '@/components/icons/IconClose.vue'
import IconMedallion from '@/components/icons/IconMedallion.vue'
import IconShelf from '@/components/icons/IconShelf.vue'
import { useI18n } from '@/i18n'
import { durationWordsIn } from '@/i18n/bundles'
import type { BookMeta } from '@/lib/types'
import { clothCover, stampSize } from '@/lib/spine'

const props = defineProps<{ book: BookMeta; view?: 'big' | 'compact' }>()
defineEmits<{ remove: [id: string]; toggleFinished: [id: string]; shelves: [id: string] }>()

const statsStore = useStatsStore()
/** Every number below is shaped for the reader's own language. */
const language = useLanguageStore()
const { t } = useI18n()
const durationWords = computed(() => durationWordsIn(language.code))
const stats = computed(() => statsStore.statsFor(props.book.id))

/**
 * How far in, 0 to 1 — or null for a book nobody has opened yet. An unread
 * book gets NO rail rather than an empty one: an empty bar is a claim about
 * the reader, and a shelf of them would read as a shelf of failures.
 */
const progress = computed(() => {
  const value = props.book.progress
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null
  return Math.min(1, value)
})
const progressLabel = computed(() => formatProgress(progress.value, language.code))

/** Drawn width only — it sweeps to the value on arrival, the way the band at
 *  the top of the shelf does. The number itself is never animated. */
const drawn = ref(0)
onMounted(() => {
  requestAnimationFrame(() => {
    drawn.value = progress.value ?? 0
  })
})
watch(progress, () => {
  drawn.value = progress.value ?? 0
})

/** A coverless book is bound in cloth: its spine's colour, its title stamped (DES-10). */
const cloth = computed(() => {
  const c = clothCover(props.book.id)
  return {
    '--cloth': c.ground,
    '--cloth-deep': c.deep,
    '--foil': c.foil,
    '--foil-rule': c.rule,
    '--stamp': `${stampSize(props.book.title)}cqi`,
  }
})

const coverUrl = computed(() =>
  props.book.coverBlob ? URL.createObjectURL(props.book.coverBlob) : null,
)

onBeforeUnmount(() => {
  if (coverUrl.value) URL.revokeObjectURL(coverUrl.value)
})
</script>

<template>
  <article class="book-card" :class="view ?? 'compact'">
    <RouterLink
      :to="{ name: 'reader', params: { id: book.id } }"
      class="cover-link"
      :title="view === 'big' ? book.title : undefined"
    >
      <img
        v-if="coverUrl"
        :src="coverUrl"
        :alt="t('card.cover', { title: book.title })"
        class="cover"
      />
      <div
        v-else
        class="cover cover-placeholder"
        :style="cloth"
        data-testid="cloth-cover"
        aria-hidden="true"
      >
        <span class="ph-frame"></span>
        <span class="ph-title">{{ book.title }}</span>
        <IconMedallion class="ph-knot" />
        <span v-if="book.author" class="ph-author">{{ book.author }}</span>
      </div>
      <span
        v-if="book.finishedAt != null"
        class="seal"
        data-testid="finished-seal"
        :title="t('card.finished')"
      >
        <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M2.5 6.4 5 8.8 9.6 3.4"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span class="sr-only">{{ t('card.finished') }}</span>
      </span>
    </RouterLink>
    <template v-if="view !== 'big'">
      <h3 class="title">{{ book.title }}</h3>
      <p v-if="book.author" class="author">{{ book.author }}</p>
      <p class="details">
        <span class="format">{{ book.format.toUpperCase() }}</span> ·
        {{ formatBytes(book.fileSize) }}
      </p>
      <!-- Only where there are already words under the cover: the gallery view
           is covers and nothing else, on purpose. -->
      <p
        v-if="progress !== null"
        class="progress"
        data-testid="card-progress"
        role="progressbar"
        :aria-label="t('card.progressOf', { title: book.title })"
        :aria-valuenow="Math.round(progress * 100)"
        :aria-valuemin="0"
        :aria-valuemax="100"
        :aria-valuetext="progressLabel"
      >
        <span class="rail"><span class="fill" :style="{ width: `${drawn * 100}%` }"></span></span>
        <span class="pct">{{ progressLabel }}</span>
      </p>
      <p v-if="stats" class="details" data-testid="book-stats">
        {{
          t('card.read', {
            duration: formatDuration(stats.readingSeconds, language.code, durationWords),
          })
        }}
        ·
        {{ t('card.pageTurns', { count: stats.pageTurns }) }}
      </p>
      <p v-if="book.topics && book.topics.length > 0" class="topics" data-testid="card-topics">
        {{ book.topics.join(' · ') }}
      </p>
      <!-- A colophon: the three things to do with a book, set under a gilt
           rule like the note at the end of one — each a small gilt mark over
           its word, nothing hidden, nothing boxed. -->
      <div class="card-actions">
        <button
          type="button"
          class="act shelves"
          data-testid="card-shelves"
          @click="$emit('shelves', book.id)"
        >
          <IconShelf class="act-icon" />
          <span class="act-word">{{ t('card.shelves') }}</span>
        </button>
        <span class="lozenge" aria-hidden="true"></span>
        <button
          type="button"
          class="act finish"
          data-testid="toggle-finished"
          :aria-pressed="book.finishedAt != null"
          @click="$emit('toggleFinished', book.id)"
        >
          <IconMedallion class="act-icon" />
          <!-- One word for both states: it is a toggle, and aria-pressed (and
               the gold) says which way it is set. "Mark finished" wrapped on
               every card, and broke mid-word in German. -->
          <span class="act-word">{{ t('card.finished') }}</span>
        </button>
        <span class="lozenge" aria-hidden="true"></span>
        <button type="button" class="act remove" @click="$emit('remove', book.id)">
          <IconClose class="act-icon" />
          <span class="act-word">{{ t('card.remove') }}</span>
        </button>
      </div>
    </template>
  </article>
</template>

<style scoped>
.book-card {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  /*
   * The card measures itself, so what is drawn INSIDE a coverless cover can be
   * sized against the card rather than against the page. Six to a row on a
   * desk and four on a phone are wildly different widths for the same box, and
   * a title set in rem is either enormous in one or unreadable in the other.
   */
  container-type: inline-size;
}
.cover-link {
  display: block;
  position: relative;
  text-decoration: none;
}
.cover {
  width: 100%;
  aspect-ratio: 2 / 3;
  object-fit: cover;
  display: block;
  border: 1px solid var(--hair-soft);
  border-radius: 2px;
  background: var(--bg-raise);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.35);
  transition:
    transform 0.3s var(--ease-wipe),
    border-color 0.25s ease,
    box-shadow 0.3s ease;
}
.cover-link:hover .cover,
.cover-link:focus-visible .cover {
  transform: translateY(-4px);
  border-color: var(--hair);
  box-shadow: 0 14px 30px rgba(0, 0, 0, 0.45);
}
/* Reached by keyboard, a cover says so plainly: the lift and the hairline
   above are a hover's whisper, too faint to find your place by. The link
   itself draws nothing — the ring goes round the book. */
.cover-link:focus-visible {
  outline: none;
}
.cover-link:focus-visible .cover {
  outline: 2px solid var(--gold);
  outline-offset: 3px;
}
.cover-placeholder {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(0.3rem, 6cqi, 0.8rem);
  padding: clamp(0.6rem, 13cqi, 2rem) clamp(0.5rem, 11cqi, 1.5rem);
  text-align: center;
  overflow: hidden;
  /* Cloth: the binding's colour, a fine weave, the hinge in shadow on the
     left (on the right in RTL, where books open the other way) and a soft
     fall-off at the edges, as light falls on a board. */
  background:
    linear-gradient(to var(--hinge-side, right), var(--cloth-deep) 0, transparent 9%),
    radial-gradient(120% 90% at 50% 40%, transparent 55%, var(--cloth-deep) 130%),
    repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.035) 0 1px, transparent 1px 3px),
    repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.05) 0 1px, transparent 1px 3px), var(--cloth);
  border-color: color-mix(in srgb, var(--cloth-deep) 70%, transparent);
}
[dir='rtl'] .cover-placeholder {
  --hinge-side: left;
}
/* Two rules stamped into the board, the outer a little heavier. */
.ph-frame {
  position: absolute;
  inset: clamp(5px, 5cqi, 10px);
  border: 1px solid var(--foil-rule);
  outline: 1px solid var(--foil-rule);
  outline-offset: clamp(2px, 2cqi, 4px);
  opacity: 0.85;
  border-radius: 1px;
  pointer-events: none;
}
.ph-title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: clamp(0.5rem, var(--stamp, 9cqi), 1.55rem);
  line-height: 1.18;
  letter-spacing: 0.04em;
  text-wrap: balance;
  color: var(--foil);
  /* Stamped, not printed: a hair of shadow below, a hair of light above. */
  text-shadow:
    0 1px 0 rgba(0, 0, 0, 0.35),
    0 -1px 0 rgba(255, 255, 255, 0.08);
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
  /* Only a word longer than any title has: the size above keeps words whole. */
  overflow-wrap: break-word;
}
.ph-knot {
  width: 18%;
  max-width: 34px;
  color: var(--foil);
  opacity: 0.8;
}
.ph-author {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: clamp(0.55rem, 7cqi, 0.95rem);
  line-height: 1.2;
  color: var(--foil);
  opacity: 0.82;
  text-wrap: balance;
}
.title {
  margin: 0.55rem 0 0;
  font-family: var(--font-serif);
  font-weight: 600;
  font-size: 1rem;
  line-height: 1.25;
}
.author {
  margin: 0;
  font-style: italic;
  font-size: 0.85rem;
  color: var(--text-dim);
}
.details {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--text-faint);
}
/* The same gold rail the shelf's "Continue reading" band uses, at the size a
   card can spare: the two are the same fact about the same book. */
.progress {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0.15rem 0 0;
}
.rail {
  flex: 1 1 auto;
  min-width: 0;
  height: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text-faint) 30%, transparent);
  overflow: hidden;
}
.fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--gold-deep), var(--gold));
  transition: width 0.55s var(--ease-wipe);
}
.pct {
  flex: none;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}
.seal {
  position: absolute;
  top: clamp(0.25rem, 3cqi, 0.5rem);
  inset-inline-end: clamp(0.25rem, 3cqi, 0.5rem);
  display: grid;
  place-items: center;
  width: clamp(0.9rem, 10cqi, 1.45rem);
  height: clamp(0.9rem, 10cqi, 1.45rem);
  border-radius: 50%;
  background: var(--gold);
  color: var(--gold-ink);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.4);
  border: 1px solid color-mix(in srgb, var(--gold-ink) 25%, var(--gold));
}
.seal svg {
  width: 55%;
  height: 55%;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.card-actions {
  display: grid;
  grid-template-columns: 1fr auto 1fr auto 1fr;
  align-items: start;
  margin-top: 0.7rem;
  padding-top: 0.55rem;
  border-top: 1px solid var(--hair-soft);
}
/* Each action: a gilt mark over its word. Reset from the app's mono boxed
   buttons — this is a line of type, not a row of controls. */
.act {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.15rem 0.1rem;
  border: 0;
  border-radius: 0;
  background: none;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: 0.86rem;
  line-height: 1.15;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-dim);
  cursor: pointer;
}
.act-icon {
  width: 1.05rem;
  height: 1.05rem;
  color: var(--gold);
  transition: transform 0.2s ease;
}
.act-word {
  text-align: center;
  text-wrap: balance;
  hyphens: auto;
}
.act:hover,
.act:focus-visible {
  color: var(--gold);
}
.act:hover .act-icon {
  transform: translateY(-1px);
}
.finish {
  color: var(--text-faint);
}
.finish .act-icon {
  opacity: 0.55;
}
.finish[aria-pressed='true'] {
  color: var(--gold);
}
.finish[aria-pressed='true'] .act-icon,
.finish:hover .act-icon {
  opacity: 1;
}
/* Remove is the one that cannot be taken back: quieter until reached for. */
.remove,
.remove .act-icon {
  color: var(--text-faint);
}
.remove:hover,
.remove:hover .act-icon,
.remove:focus-visible,
.remove:focus-visible .act-icon {
  color: var(--danger);
}
.lozenge {
  width: 5px;
  height: 5px;
  margin-top: 0.55rem;
  border: 1px solid var(--gold);
  transform: rotate(45deg);
  opacity: 0.8;
}
.topics {
  margin: 0.15rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--gold-mid);
}
</style>
