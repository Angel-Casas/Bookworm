<script setup lang="ts">
/**
 * Before a restore: what this backup will do here, in numbers (BUG-17).
 * Lines with nothing to say are left out; the promise underneath — nothing
 * newer is replaced, nothing is removed — is what makes "Restore" safe to press.
 */
import { computed } from 'vue'
import { formatDate } from '@/lib/format'
import { useI18n, type MessageKey } from '@/i18n'
import { useLanguageStore } from '@/stores/language'
import type { PendingRestore } from '@/stores/backup'
import OverlayShell from './OverlayShell.vue'

const props = defineProps<{ pending: PendingRestore; restoring: boolean }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useI18n()
const language = useLanguageStore()

const made = computed(() =>
  t('restore.made', { date: formatDate(props.pending.plan.exportedAt, language.code) }),
)

const lines = computed(() => {
  const { plan } = props.pending
  const chats = plan.chats.add.length + plan.chats.replace.length
  const all: { id: string; count: number; key: MessageKey }[] = [
    { id: 'books-new', count: plan.books.add.length, key: 'restore.booksNew' },
    { id: 'books-newer', count: plan.books.replace.length, key: 'restore.booksNewer' },
    { id: 'marks', count: plan.annotations.add.length, key: 'restore.marks' },
    { id: 'chats', count: chats, key: 'restore.chats' },
    { id: 'kept', count: plan.books.keep.length, key: 'restore.keptHere' },
  ]
  return all.filter((line) => line.count > 0)
})

function close(): void {
  if (!props.restoring) emit('cancel')
}
</script>

<template>
  <OverlayShell :title="t('restore.title')" @close="close">
    <div class="restore" data-testid="restore-confirm" :aria-busy="restoring">
      <p class="made" data-testid="restore-made">
        {{ made }} <span class="file">{{ pending.fileName }}</span>
      </p>

      <p v-if="pending.changesNothing" class="nothing" data-testid="restore-nothing">
        {{ t('restore.nothing') }}
      </p>
      <template v-else>
        <ul class="plan">
          <li
            v-for="(line, index) in lines"
            :key="line.id"
            :class="{ kept: line.id === 'kept' }"
            :style="{ '--i': index }"
            :data-testid="`restore-${line.id}`"
            :data-count="line.count"
          >
            {{ t(line.key, { count: line.count }) }}
          </li>
        </ul>
        <p class="promise">{{ t('restore.promise') }}</p>
      </template>

      <div class="actions">
        <template v-if="pending.changesNothing">
          <button type="button" class="btn-gold" data-testid="restore-close" @click="close">
            {{ t('restore.close') }}
          </button>
        </template>
        <template v-else>
          <button type="button" :disabled="restoring" data-testid="restore-cancel" @click="close">
            {{ t('restore.cancel') }}
          </button>
          <button
            type="button"
            class="btn-gold"
            :disabled="restoring"
            data-testid="restore-go"
            @click="emit('confirm')"
          >
            {{ restoring ? t('restore.working') : t('restore.confirm') }}
          </button>
        </template>
      </div>
    </div>
  </OverlayShell>
</template>

<style scoped>
.restore {
  display: grid;
  gap: 0.9rem;
}
.made {
  margin: 0;
  text-align: center;
  color: var(--text-dim);
}
.file {
  display: block;
  font-size: 0.85em;
  opacity: 0.75;
  overflow-wrap: anywhere;
}
.plan {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0;
}
/* A ledger: one ruled row per kind of thing coming back. */
.plan li {
  padding: 0.45rem 0;
  border-block-end: 1px solid var(--hair-soft);
  animation: line-in 380ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
  animation-delay: calc(var(--i) * 70ms + 60ms);
}
.plan li:first-child {
  border-block-start: 1px solid var(--hair-soft);
}
.plan li.kept {
  color: var(--text-dim);
}
.promise,
.nothing {
  margin: 0;
  font-style: italic;
  color: var(--text-dim);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
}
@keyframes line-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .plan li {
    animation: none;
  }
}
</style>
