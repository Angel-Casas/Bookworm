<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useFocusTrap } from '@/composables/useFocusTrap'
import OrnateFrame from '@/components/ui/OrnateFrame.vue'

defineProps<{ title: string; wide?: boolean; widest?: boolean }>()
const emit = defineEmits<{ close: [] }>()

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => window.addEventListener('keydown', onKey))

/** Keyboard stays in the dialog; the nav's ✕ that closes it counts as inside. */
const rootRef = ref<HTMLElement | null>(null)
useFocusTrap(rootRef, { outside: '[data-testid^="nav-"][aria-expanded="true"]' })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    ref="rootRef"
    class="overlay-root"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    tabindex="-1"
  >
    <div class="overlay-scrim" @click="emit('close')"></div>
    <OrnateFrame class="overlay-panel" :class="{ wide, widest }">
      <header class="overlay-head">
        <h1 class="overlay-title">{{ title }}</h1>
        <i class="head-rule" aria-hidden="true"></i>
      </header>
      <div class="overlay-body">
        <slot />
      </div>
    </OrnateFrame>
  </div>
</template>

<style scoped>
/* Focused only as a last resort (useFocusTrap) — a ring round the whole
   dialog would point at nothing. */
.overlay-root:focus {
  outline: none;
}
.overlay-root {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: clamp(3.6rem, 9vh, 6rem) 1rem 2rem;
  overflow-y: auto;
}
.overlay-scrim {
  position: fixed;
  inset: 0;
  background: var(--scrim);
  backdrop-filter: blur(2px);
}
.overlay-panel {
  position: relative;
  width: min(34rem, 100%);
  padding: 1.6rem 1.8rem 1.8rem;
}
.overlay-panel.wide {
  width: min(44rem, 100%);
}
/* Two panes side by side — the shelf search, on a screen wide enough. */
.overlay-panel.widest {
  width: min(62rem, 100%);
}
.overlay-head {
  text-align: center;
  margin-bottom: 1.1rem;
}
.overlay-title {
  font-family: var(--font-display);
  font-weight: 500;
  font-size: 1.3rem;
  letter-spacing: 0.24em;
  text-indent: 0.24em;
  text-transform: uppercase;
  margin: 0;
}
.head-rule {
  display: block;
  height: 1px;
  width: 9rem;
  margin: 0.8rem auto 0;
  background: linear-gradient(to right, transparent, var(--hair), transparent);
}
</style>
