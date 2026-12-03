<script setup lang="ts">
/**
 * The assistant's top row: its name, where the reader is, what this visit
 * has cost and whether spoilers are on — and save, clear, dock and close.
 * Split out of ChatOverlay (internal tidying, 2026-12-02); it holds no state
 * of its own, only what the panel hands it.
 */
import IconClose from '@/components/icons/IconClose.vue'
import IconDetach from '@/components/icons/IconDetach.vue'
import { useI18n } from '@/i18n'

defineProps<{
  placeLabel?: string | null
  /** "$0.0040" this visit, or null before the first answer of the visit. */
  visitSpendLabel: string | null
  spoilersAllowed: boolean
  hasMessages: boolean
  sending: boolean
  dock: 'drawer' | 'side'
}>()

const emit = defineEmits<{
  save: []
  clear: []
  toggleDock: []
  close: []
}>()

const { t } = useI18n()
</script>

<template>
  <header class="chat-header">
    <strong>Bookworm</strong>
    <!-- The labels wrap among themselves; the buttons never leave the row. -->
    <div class="header-meta">
      <span v-if="placeLabel" class="place" data-testid="chat-place">{{ placeLabel }}</span>
      <span
        v-if="visitSpendLabel"
        class="visit-spend"
        data-testid="visit-spend"
        :title="t('chat.visitSpendTitle')"
        >{{ t('chat.visitSpend', { amount: visitSpendLabel }) }}</span
      >
      <span class="spoiler-state" :data-safe="!spoilersAllowed">
        {{ spoilersAllowed ? t('chat.spoilersOn') : t('chat.spoilerSafe') }}
      </span>
    </div>
    <div class="header-actions">
      <button
        v-if="hasMessages"
        type="button"
        class="ghost"
        data-testid="chat-save"
        :disabled="sending"
        :title="t('chat.saveTitle')"
        @click="emit('save')"
      >
        {{ t('chat.save') }}
      </button>
      <button
        v-if="hasMessages"
        type="button"
        class="ghost"
        data-testid="chat-clear"
        :title="t('chat.clearTitle')"
        @click="emit('clear')"
      >
        {{ t('chat.clear') }}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-testid="chat-dock-toggle"
        :aria-pressed="dock === 'side'"
        :title="dock === 'drawer' ? t('chat.toSide') : t('chat.toBottom')"
        :aria-label="dock === 'drawer' ? t('chat.toSide') : t('chat.toBottom')"
        @click="emit('toggleDock')"
      >
        <IconDetach :dock="dock" class="ctl-icon" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon-btn"
        data-testid="chat-close"
        :aria-label="t('chat.close')"
        :title="t('overlay.close')"
        @click="emit('close')"
      >
        <IconClose class="ctl-icon" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.chat-header {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--hair-soft);
}
.header-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.7rem;
  row-gap: 0.2rem;
}
.chat-header strong {
  font-family: var(--font-mono);
  font-weight: 400;
  font-size: 0.62rem;
  letter-spacing: 0.24em;
  text-transform: uppercase;
  color: var(--gold);
}
.place,
.visit-spend,
.spoiler-state {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.14em;
  color: var(--text-faint);
  white-space: nowrap;
}
.visit-spend {
  color: var(--gold-mid);
}
.spoiler-state[data-safe='false'] {
  color: var(--gold-mid);
}
.header-actions {
  flex: none;
  margin-inline-start: auto;
  display: flex;
  align-items: center;
  gap: 0.35rem;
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
/* Too narrow for the labels and the buttons in one row: the buttons stay up
   with the name, the labels take a row of their own beneath. */
@media (max-width: 46rem) {
  .chat-header {
    flex-wrap: wrap;
    row-gap: 0.3rem;
  }
  .header-meta {
    order: 3;
    flex-basis: 100%;
  }
}
</style>
