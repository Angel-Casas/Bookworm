<script setup lang="ts">
/**
 * Back a page, on a page (DES-15). It was a boxed "← PREVIOUS" in mono
 * capitals, which read as a form's button in the middle of a book; now an
 * engraved arrow, with the words as its name and its tooltip. Shared by the
 * EPUB and the PDF reader so the two turn their pages the same way.
 */
import IconPager from '@/components/icons/IconPager.vue'

defineProps<{ dir: 'back' | 'next'; label: string; disabled?: boolean }>()
defineEmits<{ click: [] }>()
</script>

<template>
  <button
    type="button"
    class="pager"
    :class="dir"
    :disabled="disabled"
    :aria-label="label"
    :title="label"
    @click="$emit('click')"
  >
    <IconPager :dir="dir" />
  </button>
</template>

<style scoped>
.pager {
  display: grid;
  place-items: center;
  min-width: 3.6rem;
  padding: 0 0.6rem;
  border: 1px solid transparent;
  border-radius: 999px;
  background: none;
  color: var(--gold);
  cursor: pointer;
  transition:
    color 0.2s ease,
    border-color 0.2s ease,
    background 0.2s ease;
}
.pager:hover:not(:disabled),
.pager:focus-visible {
  border-color: var(--hair);
  background: color-mix(in srgb, var(--gold) 7%, transparent);
}
/* The arrow leans the way it goes: a nudge, not a bounce. */
.pager:hover:not(:disabled) :deep(.pager-glyph.next) {
  translate: 3px 0;
}
.pager:hover:not(:disabled) :deep(.pager-glyph.back) {
  translate: -3px 0;
}
[dir='rtl'] .pager:hover:not(:disabled) :deep(.pager-glyph.next) {
  translate: -3px 0;
}
[dir='rtl'] .pager:hover:not(:disabled) :deep(.pager-glyph.back) {
  translate: 3px 0;
}
.pager:disabled {
  color: var(--text-faint);
  opacity: 0.45;
  cursor: default;
}
@media (prefers-reduced-motion: reduce) {
  .pager :deep(.pager-glyph) {
    transition: none;
  }
}
</style>
