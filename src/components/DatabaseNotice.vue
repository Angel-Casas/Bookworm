<script setup lang="ts">
/**
 * The library is shared with another Bookworm tab (BUG-16).
 *
 * Waiting: this page needs a newer database and an older tab still holds the
 * current one — it says which to close, and clears itself once that happens.
 * Superseded: a newer Bookworm took the database; nothing here would be saved
 * any more, so this one sits above everything and offers the reload.
 */
import { useI18n } from '@/i18n'
import { useDatabaseStore } from '@/stores/database'

const { t } = useI18n()
const database = useDatabaseStore()
</script>

<template>
  <Transition name="notice-rise">
    <div
      v-if="database.notice !== 'none'"
      class="notice"
      :class="database.notice"
      :role="database.notice === 'superseded' ? 'alert' : 'status'"
      data-testid="database-notice"
      :data-notice="database.notice"
    >
      <p class="words">
        {{ database.notice === 'waiting' ? t('database.waiting') : t('database.superseded') }}
      </p>
      <button
        v-if="database.notice === 'superseded'"
        type="button"
        class="take"
        data-testid="database-reload"
        @click="database.reload()"
      >
        {{ t('database.reload') }}
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.notice {
  position: fixed;
  inset-inline: 0;
  top: 4.2rem;
  margin-inline: auto;
  width: fit-content;
  max-width: min(36rem, calc(100vw - 1.5rem));
  display: flex;
  align-items: center;
  gap: 0.9rem;
  padding: 0.7rem 0.7rem 0.7rem 1rem;
  background: var(--bg-panel);
  border: 1px solid var(--gold-deep);
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.5);
  z-index: 40;
}
/* Nothing can be saved any more: above every overlay, not under them. */
.notice.superseded {
  z-index: 90;
  border-color: var(--gold);
}
.words {
  margin: 0;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 0.92rem;
  line-height: 1.4;
}
.take {
  flex: none;
}
.notice-rise-enter-active,
.notice-rise-leave-active {
  transition:
    opacity 240ms ease,
    transform 240ms cubic-bezier(0.2, 0.7, 0.2, 1);
}
.notice-rise-enter-from,
.notice-rise-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
@media (prefers-reduced-motion: reduce) {
  .notice-rise-enter-active,
  .notice-rise-leave-active {
    transition: opacity 120ms linear;
  }
  .notice-rise-enter-from,
  .notice-rise-leave-to {
    transform: none;
  }
}
</style>
