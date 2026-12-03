<script setup lang="ts">
/**
 * A short notice with one way back: "Removed “Emma”. — Undo".
 *
 * It does not keep time itself; whoever shows it owns the deadline and takes
 * it away. `duration` only draws the hairline that runs out with that
 * deadline, so the reader can see how long Undo is on offer. It announces
 * itself politely to screen readers and never takes focus — a toast that
 * grabbed the keyboard would interrupt the very thing being undone.
 */
defineProps<{
  message: string
  /** A second, quieter line: what else goes with it. */
  detail?: string
  actionLabel: string
  /** Milliseconds the action stays on offer. */
  duration: number
}>()

const emit = defineEmits<{ action: [] }>()
</script>

<template>
  <div class="toast" role="status" aria-live="polite">
    <div class="words">
      <p class="message">{{ message }}</p>
      <p v-if="detail" class="detail">{{ detail }}</p>
    </div>
    <button
      type="button"
      class="btn-gold action"
      data-testid="toast-action"
      @click="emit('action')"
    >
      {{ actionLabel }}
    </button>
    <i class="fuse" aria-hidden="true" :style="{ animationDuration: `${duration}ms` }"></i>
  </div>
</template>

<style scoped>
.toast {
  position: fixed;
  z-index: 55;
  inset-block-end: max(1.25rem, env(safe-area-inset-bottom));
  inset-inline: 0;
  margin-inline: auto;
  width: min(34rem, calc(100vw - 2rem));
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.85rem 1rem 0.95rem 1.2rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 2px;
  box-shadow: var(--shadow);
  overflow: hidden;
}
.words {
  flex: 1;
  min-width: 0;
}
.message {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.05rem;
  color: var(--text);
  overflow-wrap: anywhere;
}
.detail {
  margin: 0.15rem 0 0;
  font-family: var(--font-body);
  font-style: italic;
  font-size: 0.88rem;
  color: var(--text-dim);
}
.action {
  flex: none;
}
/* The time left, burning down along the bottom edge. */
.fuse {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  height: 2px;
  background: var(--gold);
  transform-origin: left;
  animation: burn linear forwards;
}
:dir(rtl) .fuse {
  transform-origin: right;
}
@keyframes burn {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>
