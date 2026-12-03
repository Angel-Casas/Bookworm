<script setup lang="ts">
/**
 * A gloss in the margin: one word, the sentence it came from, and two lines
 * saying what it means there.
 *
 * It shares the side slot with Bookmarks and Search because it is the same
 * kind of thing — something the reader summoned, which stays until dismissed
 * — and because that slot is already the one place in the reader where a panel
 * is allowed to sit.
 */
import { useLookupStore } from '@/stores/lookup'
import AssistantTrouble from '@/components/chat/AssistantTrouble.vue'
import WaitLine from '@/components/ui/WaitLine.vue'
import IconClose from '@/components/icons/IconClose.vue'
import IconGloss from '@/components/icons/IconGloss.vue'
import IconTranslate from '@/components/icons/IconTranslate.vue'
import { useI18n } from '@/i18n'
import { computed } from 'vue'

const emit = defineEmits<{ ask: [text: string]; close: [] }>()

const lookup = useLookupStore()
const { t } = useI18n()

/** A translation (FEAT-11) uses the same card: the passage where the sentence
 *  goes, "Into English" where the word goes — always the reader's language. */
const translating = computed(() => lookup.mode === 'translate')
const heading = computed(() => (translating.value ? t('lookup.into') : (lookup.term ?? '')))
const quoted = computed(() => (translating.value ? (lookup.term ?? '') : lookup.sentence))
</script>

<template>
  <aside
    class="lookup-card"
    data-testid="lookup-card"
    :data-mode="lookup.mode"
    :aria-label="translating ? heading : t('lookup.of', { word: lookup.term ?? '' })"
  >
    <header>
      <IconTranslate v-if="translating" class="gloss-mark" aria-hidden="true" />
      <IconGloss v-else class="gloss-mark" aria-hidden="true" />
      <strong class="term" data-testid="lookup-term">{{ heading }}</strong>
      <button
        type="button"
        class="x-btn"
        data-testid="lookup-close"
        :aria-label="t('lookup.close')"
        :title="t('lookup.close')"
        @click="emit('close')"
      >
        <IconClose class="x-icon" aria-hidden="true" />
      </button>
    </header>

    <!-- The sentence the answer was given about, so a wrong answer is legible
         as an answer to the wrong sentence. -->
    <p
      v-if="quoted"
      class="sentence"
      :class="{ passage: translating }"
      data-testid="lookup-sentence"
      :title="translating ? quoted : undefined"
    >
      {{ quoted }}
    </p>

    <AssistantTrouble
      v-if="lookup.failure"
      :failure="lookup.failure"
      data-testid="lookup-error"
      @retry="lookup.retry()"
    />
    <WaitLine
      v-else-if="lookup.pending && lookup.answer.length === 0"
      class="waiting"
      data-testid="lookup-waiting"
      :label="t('lookup.working')"
    />
    <p v-else class="gloss" data-testid="lookup-answer">{{ lookup.answer }}</p>

    <footer v-if="!lookup.failure">
      <button
        type="button"
        class="more"
        data-testid="lookup-ask-more"
        @click="
          emit('ask', translating ? (lookup.term ?? '') : lookup.sentence || (lookup.term ?? ''))
        "
      >
        {{ t('lookup.askMore') }}
      </button>
    </footer>
  </aside>
</template>

<style scoped>
.lookup-card {
  width: 100%;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--bg-panel);
  padding: 0.75rem 0.85rem 0.7rem;
  box-shadow: var(--shadow);
}
header {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.35rem;
}
.gloss-mark {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  color: var(--gold-mid);
}
.term {
  flex: 1;
  min-width: 0;
  font-family: var(--font-display, inherit);
  font-size: 0.98rem;
  letter-spacing: 0.02em;
  color: var(--text);
  overflow-wrap: anywhere;
}
.x-btn {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 50%;
  background: none;
  color: var(--text-faint);
}
.x-btn:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
  background: none;
}
.x-icon {
  width: 13px;
  height: 13px;
  display: block;
}
/* The sentence is quoted material: quieter than the answer, folded when it
   runs long, and set as a book sets a quotation — indented, its opening mark
   hung in the margin, no rule down the side (LESSONS, "The stripe down the
   side"). */
.sentence {
  position: relative;
  margin: 0 0 0.5rem;
  /* Room for the hung mark inside the box: the box folds long sentences
     with overflow hidden, which would cut off a mark outside it. */
  padding-inline-start: 0.6em;
  quotes: '“' '”' '‘' '’';
  color: var(--text-faint);
  font-size: 0.76rem;
  line-height: 1.5;
  font-style: italic;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.sentence::after {
  content: close-quote;
  font-style: normal;
  color: var(--gold-mid);
}
.sentence::before {
  content: open-quote;
  position: absolute;
  inset-inline-start: 0;
  font-style: normal;
  color: var(--gold-mid);
}
.gloss {
  margin: 0;
  color: var(--text);
  font-size: 0.88rem;
  line-height: 1.55;
  white-space: pre-wrap;
}
.waiting {
  margin: 0.2rem 0 0.1rem;
}
footer {
  margin-top: 0.55rem;
}
/* A quiet nudge, not a button — the same voice as the marks panel's crossover. */
.more {
  padding: 0;
  border: none;
  background: none;
  color: var(--gold);
  font-size: 0.68rem;
}
.more:hover {
  border: none;
  text-decoration: underline;
}
/* A passage can be a paragraph: four lines of it say which one, the rest is
   on the page beside the card. */
.sentence.passage {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
[data-mode='translate'] .gloss {
  white-space: pre-line;
}
</style>
