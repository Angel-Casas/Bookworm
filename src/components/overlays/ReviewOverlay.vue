<script setup lang="ts">
/**
 * Going through the flashcards that are due (lib/cards, lib/srs): one book's,
 * from inside it, or every book's, from the library.
 *
 * The question first; the answer when the reader asks for it, with the
 * sentence it rests on and a way to open the book there; then four honest
 * answers, each showing when the card would come back. "Again" brings it
 * back before this sitting ends. Keys: space shows the answer, 1–4 answer.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import OverlayShell from './OverlayShell.vue'
import { useI18n, type MessageKey } from '@/i18n'
import { GRADES, gapUnit, preview, type Grade } from '@/lib/srs'
import type { Flashcard } from '@/lib/cards'
import { formatCount } from '@/lib/format'
import { useCardsStore } from '@/stores/cards'
import { useLibraryStore } from '@/stores/library'
import { useLanguageStore } from '@/stores/language'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const cards = useCardsStore()
const library = useLibraryStore()
const language = useLanguageStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

/** Whose cards: taken once, when the sheet opens. */
const bookId = ui.reviewBook
/** The sitting's queue, by id: fixed when it starts, so a card that falls due
 *  half-way through waits for the next sitting rather than moving the count. */
const queue = ref<string[]>([])
const total = ref(0)
const reviewed = ref(0)
const showing = ref(false)
const started = ref(false)

onMounted(async () => {
  await cards.load()
  queue.value = cards.dueFor(bookId).map((card) => card.id)
  total.value = queue.value.length
  started.value = true
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const current = computed<Flashcard | null>(
  () => cards.cards.find((card) => card.id === queue.value[0]) ?? null,
)
const bookTitle = computed(() =>
  current.value
    ? (library.books.find((book) => book.id === current.value?.bookId)?.title ?? null)
    : null,
)
const title = computed(() =>
  bookId
    ? (library.books.find((book) => book.id === bookId)?.title ?? t('review.title'))
    : t('review.title'),
)

const GRADE_KEYS: Record<Grade, MessageKey> = {
  again: 'review.again',
  hard: 'review.hard',
  good: 'review.good',
  easy: 'review.easy',
}
const UNIT_KEYS = {
  minutes: 'review.inMinutes',
  days: 'review.inDays',
  months: 'review.inMonths',
  years: 'review.inYears',
} as const
const gaps = computed(() => {
  if (!current.value) return null
  const next = preview(current.value.schedule)
  return Object.fromEntries(
    GRADES.map((grade) => {
      const { n, unit } = gapUnit(next[grade])
      return [grade, t(UNIT_KEYS[unit], { n: formatCount(n, language.code) })]
    }),
  ) as Record<Grade, string>
})

async function answer(grade: Grade): Promise<void> {
  const card = current.value
  if (!card || !showing.value) return
  await cards.grade(card.id, grade)
  const [, ...rest] = queue.value
  // Forgotten: back at the end of this sitting.
  queue.value = grade === 'again' ? [...rest, card.id] : rest
  if (grade !== 'again') reviewed.value += 1
  showing.value = false
}

async function removeCurrent(): Promise<void> {
  const card = current.value
  if (!card) return
  await cards.remove(card.id)
  queue.value = queue.value.slice(1)
  total.value = Math.max(0, total.value - 1)
  showing.value = false
}

/** Open the book at the card's passage: turned to in place when it is open. */
function openInBook(): void {
  const card = current.value
  if (!card?.position) return
  emit('close')
  if (route.name === 'reader' && route.params.id === card.bookId) {
    ui.jumpRequest = { bookId: card.bookId, position: card.position, quote: card.quote }
  } else {
    void router.push({ name: 'reader', params: { id: card.bookId }, query: { at: card.position } })
  }
}

function onKey(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select')) return
  if (!current.value) return
  if (!showing.value && (event.key === ' ' || event.key === 'Enter')) {
    event.preventDefault()
    showing.value = true
    return
  }
  const index = ['1', '2', '3', '4'].indexOf(event.key)
  if (showing.value && index !== -1) {
    event.preventDefault()
    void answer(GRADES[index]!)
  }
}
</script>

<template>
  <OverlayShell :title="title" wide @close="emit('close')">
    <div class="review" data-testid="review">
      <template v-if="current">
        <p class="where">
          <span data-testid="review-count">{{
            t('review.of', {
              at: formatCount(Math.min(total, reviewed + 1), language.code),
              out: formatCount(total, language.code),
            })
          }}</span>
          <span v-if="!bookId && bookTitle" class="book">{{ bookTitle }}</span>
          <span v-if="current.place" class="place">{{ current.place }}</span>
        </p>
        <article class="card" :class="{ turned: showing }">
          <p class="front" data-testid="review-front">{{ current.front }}</p>
          <template v-if="showing">
            <hr />
            <p class="back" data-testid="review-back">{{ current.back }}</p>
            <blockquote v-if="current.quote" class="quote">{{ current.quote }}</blockquote>
          </template>
        </article>
        <div v-if="!showing" class="actions">
          <button type="button" class="start" data-testid="review-show" @click="showing = true">
            {{ t('review.show') }}
          </button>
        </div>
        <!-- Answered as a question about the reader's memory, not a grade
             of the reader (Angel, 2026-12-03): how well did you know it? -->
        <p v-if="showing" id="review-ask" class="ask">{{ t('review.howWell') }}</p>
        <div v-if="showing" class="grades" role="group" aria-labelledby="review-ask">
          <button
            v-for="(grade, index) in GRADES"
            :key="grade"
            type="button"
            class="grade"
            :class="grade"
            :data-testid="`review-${grade}`"
            :title="`${index + 1}`"
            @click="answer(grade)"
          >
            <span class="grade-name">{{ t(GRADE_KEYS[grade]) }}</span>
            <span class="grade-gap">{{ gaps?.[grade] }}</span>
          </button>
        </div>
        <p class="aside">
          <button
            v-if="current.position"
            type="button"
            class="linky"
            data-testid="review-open"
            @click="openInBook"
          >
            {{ t('review.openBook') }}
          </button>
          <button type="button" class="linky" data-testid="review-remove" @click="removeCurrent">
            {{ t('review.remove') }}
          </button>
        </p>
      </template>
      <p v-else-if="started" class="done" data-testid="review-done">
        {{
          total > 0
            ? t('review.done', { n: formatCount(reviewed, language.code) })
            : t('review.nothing')
        }}
      </p>
    </div>
  </OverlayShell>
</template>

<style scoped>
.review {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-height: 18rem;
}
.where {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1rem;
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.where .book {
  color: var(--gold);
}
/* An index card: ruled, on the panel, the question set large. */
.card {
  padding: 1.4rem 1.6rem;
  border: 1px solid var(--hair);
  border-radius: 4px;
  background: var(--bg-raise);
  box-shadow: var(--shadow);
}
.front {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.35rem;
  line-height: 1.35;
  color: var(--text);
}
.card hr {
  border: none;
  border-top: 1px solid var(--hair-soft);
  margin: 1rem 0;
}
.back {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.15rem;
  color: var(--gold);
}
/* The sentence the card rests on, set as the quiz sets it: indented, italic,
   its opening mark hung in the margin as a printed book would — no rule
   down the side (LESSONS, "The stripe down the side"). */
.quote {
  position: relative;
  margin: 0.8rem 0 0;
  margin-inline-start: 0.75em;
  font-family: var(--font-serif);
  font-style: italic;
  line-height: 1.5;
  color: var(--text-dim);
  text-wrap: pretty;
  quotes: '“' '”' '‘' '’';
}
.quote:lang(fr) {
  quotes: '« ' ' »';
}
.quote:lang(de) {
  quotes: '„' '“';
}
.quote::before,
.quote::after {
  font-style: normal;
  color: var(--gold);
}
.quote::before {
  content: open-quote;
  position: absolute;
  inset-inline-end: 100%;
  padding-inline-end: 0.06em;
}
.quote::after {
  content: close-quote;
}
.actions {
  display: flex;
  justify-content: center;
}
.ask {
  margin: 0 0 -0.4rem;
  text-align: center;
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
}
.grades {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
}
.grade {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.6rem 0.4rem;
}
.grade-name {
  font-size: 0.7rem;
}
.grade-gap {
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.04em;
  text-transform: none;
  color: var(--text-faint);
}
.grade.again {
  color: var(--danger);
}
.grade.good {
  color: var(--gold);
  border-color: var(--gold-deep);
}
.aside {
  display: flex;
  justify-content: center;
  gap: 1.4rem;
  margin: 0;
}
.linky {
  border: none;
  padding: 0;
  background: none;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.14em;
}
.linky:hover {
  border: none;
  color: var(--gold);
  text-decoration: underline;
}
.done {
  margin: auto;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 1.1rem;
  color: var(--text-dim);
  text-align: center;
}
.start {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}
.start:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
}
@media (max-width: 560px) {
  .grades {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .front {
    font-size: 1.15rem;
  }
}
</style>
