<script setup lang="ts">
/**
 * What to do with the books chosen on the shelf: how many, all or none, and
 * the three things the compact view offers under every book — Shelves,
 * Finished, Remove — for all of them at once. Remove is one act behind one
 * Undo. It sits where the Undo toast sits, and the two never show together:
 * removing ends the choosing, and the toast takes its place.
 */
import { computed } from 'vue'
import IconClose from '@/components/icons/IconClose.vue'
import IconMedallion from '@/components/icons/IconMedallion.vue'
import IconShelf from '@/components/icons/IconShelf.vue'
import { useI18n } from '@/i18n'

const props = defineProps<{
  count: number
  total: number
  /** Every chosen book is finished: the Finished toggle shows pressed. */
  allFinished: boolean
}>()
const emit = defineEmits<{
  all: []
  shelves: []
  finished: []
  remove: []
  done: []
}>()
const { t } = useI18n()

const allChosen = computed(() => props.total > 0 && props.count >= props.total)
const countLine = computed(() =>
  props.count === 0 ? t('library.selectPrompt') : t('library.selected', { count: props.count }),
)
</script>

<template>
  <div
    class="selection-bar"
    role="toolbar"
    :aria-label="t('library.select')"
    data-testid="selection-bar"
  >
    <div class="top">
      <p class="count" aria-live="polite" data-testid="selection-count">{{ countLine }}</p>
      <button type="button" class="quiet" data-testid="select-all" @click="emit('all')">
        {{ allChosen ? t('library.selectNone') : t('library.selectAll') }}
      </button>
      <button
        type="button"
        class="done"
        data-testid="select-done"
        :aria-label="t('library.selectDone')"
        :title="t('library.selectDone')"
        @click="emit('done')"
      >
        {{ t('library.selectDoneShort') }}
      </button>
    </div>
    <!-- The same colophon as under a book in the compact view. -->
    <div class="acts">
      <button
        type="button"
        class="act"
        data-testid="selected-shelves"
        :disabled="count === 0"
        @click="emit('shelves')"
      >
        <IconShelf class="act-icon" aria-hidden="true" />
        <span>{{ t('card.shelves') }}</span>
      </button>
      <span class="lozenge" aria-hidden="true"></span>
      <button
        type="button"
        class="act finish"
        data-testid="selected-finished"
        :disabled="count === 0"
        :aria-pressed="count > 0 && allFinished"
        @click="emit('finished')"
      >
        <IconMedallion class="act-icon" aria-hidden="true" />
        <span>{{ t('card.finished') }}</span>
      </button>
      <span class="lozenge" aria-hidden="true"></span>
      <button
        type="button"
        class="act remove"
        data-testid="remove-selected"
        :disabled="count === 0"
        @click="emit('remove')"
      >
        <IconClose class="act-icon" aria-hidden="true" />
        <span>{{ t('card.remove') }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.selection-bar {
  position: fixed;
  z-index: 55;
  inset-block-end: max(1.25rem, env(safe-area-inset-bottom));
  inset-inline: 0;
  margin-inline: auto;
  width: min(34rem, calc(100vw - 2rem));
  box-sizing: border-box;
  padding: 0.7rem 0.9rem 0.6rem 1.2rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 2px;
  box-shadow: var(--shadow);
}
.top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.count {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.05rem;
  color: var(--text);
}
.top button {
  flex: none;
  min-height: 2.2rem;
  white-space: nowrap;
}
.done {
  color: var(--gold);
  border-color: var(--hair);
}
.acts {
  display: grid;
  grid-template-columns: 1fr auto 1fr auto 1fr;
  align-items: start;
  margin-top: 0.6rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--hair-soft);
}
.act {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  min-width: 0;
  min-height: 2.75rem;
  padding: 0.15rem 0.1rem;
  border: 0;
  background: none;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: 0.9rem;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-dim);
}
.act-icon {
  width: 1.1rem;
  height: 1.1rem;
  color: var(--gold);
}
.act:hover:not(:disabled),
.act:focus-visible {
  color: var(--gold);
}
.finish[aria-pressed='true'] {
  color: var(--gold);
}
.finish:not([aria-pressed='true']) .act-icon {
  opacity: 0.55;
}
.remove,
.remove .act-icon {
  color: var(--text-faint);
}
.remove:hover:not(:disabled),
.remove:hover:not(:disabled) .act-icon,
.remove:focus-visible,
.remove:focus-visible .act-icon {
  color: var(--danger);
}
.lozenge {
  width: 5px;
  height: 5px;
  margin-top: 0.6rem;
  border: 1px solid var(--gold);
  transform: rotate(45deg);
  opacity: 0.8;
}
</style>
