<script setup lang="ts">
/**
 * "Last opened 3 weeks ago — Remind me where I was" (FEAT-01). Shown above
 * the page to a reader back after a week or more (lib/openings
 * offerReturnRecap). It only offers: nothing is sent, and nothing is spent,
 * until the button is pressed — and then it is the assistant's own
 * "Where was I?", at the price printed on it.
 */
import { useI18n } from '@/i18n'
import IconClose from '@/components/icons/IconClose.vue'

defineProps<{
  /** "3 weeks ago" */
  when: string
  /** "≈ $0.0031", or empty when there is nothing to price it with. */
  price: string
}>()
const emit = defineEmits<{ ask: []; dismiss: [] }>()
const { t } = useI18n()
</script>

<template>
  <aside class="return-card" data-testid="return-card" :aria-label="t('return.label')">
    <p class="lead">{{ t('return.lead', { when }) }}</p>
    <button type="button" class="ask" data-testid="return-ask" @click="emit('ask')">
      <span>{{ t('return.ask') }}</span>
      <span v-if="price" class="price">{{ price }}</span>
    </button>
    <button
      type="button"
      class="dismiss"
      data-testid="return-dismiss"
      :aria-label="t('return.dismiss')"
      :title="t('return.dismiss')"
      @click="emit('dismiss')"
    >
      <IconClose aria-hidden="true" />
    </button>
  </aside>
</template>

<style scoped>
/* On the page, under the rail the lamp hangs from (--page-top, set by the
   reader's stage), not over the reader's own header. */
.return-card {
  position: absolute;
  inset-block-start: calc(var(--page-top, 0px) + 0.9rem);
  inset-inline: 0;
  margin-inline: auto;
  width: max-content;
  max-width: calc(100% - 2rem);
  z-index: 12;
  display: grid;
  grid-template-columns: auto auto auto;
  align-items: center;
  gap: 0.35rem 0.9rem;
  padding: 0.55rem 0.45rem 0.55rem 1rem;
  background: var(--bg-panel);
  border: 1px solid var(--gold-deep, var(--gold-mid));
  border-radius: 6px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
  animation: card-in 320ms ease-out both;
}
.lead {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--text-faint);
  white-space: nowrap;
}
.ask {
  display: inline-flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.7rem;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--gold-mid);
  border-radius: 4px;
  font-family: var(--font-serif);
  font-size: 1.02rem;
  letter-spacing: normal;
  text-transform: none;
  color: var(--text);
}
.ask:hover:not(:disabled) {
  border-color: var(--gold);
  color: var(--text);
  background: color-mix(in srgb, var(--gold) 12%, transparent);
}
.price {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.08em;
  color: var(--gold-mid);
  white-space: nowrap;
}
.dismiss {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: none;
  color: var(--text-faint);
}
.dismiss svg {
  width: 0.8rem;
  height: 0.8rem;
}
/* A phone: the line on top beside the ✕, the button the full width under it. */
@media (max-width: 46rem) {
  .return-card {
    width: auto;
    inset-inline: 1rem;
    max-width: none;
    margin-inline: 0;
    grid-template-columns: 1fr auto;
    padding: 0.45rem 0.35rem 0.75rem 0.9rem;
  }
  .lead {
    grid-row: 1;
    grid-column: 1;
  }
  .dismiss {
    grid-row: 1;
    grid-column: 2;
  }
  .ask {
    grid-row: 2;
    grid-column: 1 / -1;
    margin-inline-end: 0.55rem;
  }
}
@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .return-card {
    animation: none;
  }
}
</style>
