<script setup lang="ts">
/**
 * Waiting on the assistant, the one way it is shown everywhere (Angel,
 * 2026-12-03: the flashcards had a waiting state of their own): what is
 * happening, in words, in italics — "Writing your quiz…" — then three gold
 * dots breathing in turn, and Stop where the request can be stopped.
 *
 * Words, not a bare spinner, because a request to a model can take ten
 * seconds and the reader should know what it is for. Used for the quiz being
 * written or marked, flashcards being written, a word being looked up, the
 * cast list being read, and an answer before its first word arrives (after
 * that, the words themselves are the sign, with the cursor at their end).
 */
import { useI18n } from '@/i18n'

defineProps<{
  /** What is happening: "Writing your cards…". */
  label: string
  /** Offer a Stop button (emits `stop`). */
  stoppable?: boolean
  stopTestid?: string
}>()
const emit = defineEmits<{ stop: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="wait-line" role="status" aria-live="polite">
    <p class="wait-words">
      {{ label }}
      <span class="wait-dots" aria-hidden="true"><i></i><i></i><i></i></span>
    </p>
    <button
      v-if="stoppable"
      type="button"
      class="wait-stop"
      :data-testid="stopTestid"
      @click="emit('stop')"
    >
      {{ t('quiz.stop') }}
    </button>
  </div>
</template>

<style scoped>
.wait-line {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
}
.wait-words {
  margin: 0;
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--text-dim);
}
.wait-dots {
  display: inline-flex;
  gap: 0.25rem;
  margin-inline-start: 0.4rem;
  vertical-align: middle;
}
.wait-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--gold-mid);
  opacity: 0.3;
  animation: wait-breathe 1.1s ease-in-out infinite;
}
.wait-dots i:nth-child(2) {
  animation-delay: 0.16s;
}
.wait-dots i:nth-child(3) {
  animation-delay: 0.32s;
}
@keyframes wait-breathe {
  50% {
    opacity: 1;
  }
}
.wait-stop {
  border-color: transparent;
  color: var(--text-faint);
}
.wait-stop:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
@media (prefers-reduced-motion: reduce) {
  .wait-dots i {
    animation: none;
    opacity: 0.7;
  }
}
</style>
