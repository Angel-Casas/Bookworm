<script setup lang="ts">
/**
 * A page turn, engraved (DES-15): a long fine stroke, a barbed head and a
 * lozenge at the tail — the arrow a printer's ornament would draw, not a form
 * control's. Drawn pointing to the reading direction's END for "next" and its
 * START for "back"; in a right-to-left language the pair mirrors with the page.
 */
defineProps<{ dir: 'back' | 'next' }>()
</script>

<template>
  <svg class="pager-glyph" :class="dir" viewBox="0 0 44 16" fill="none" aria-hidden="true">
    <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <path d="M8.5 8H39" stroke-width="1.3" />
      <path d="M33.2 3.2 39.6 8l-6.4 4.8" stroke-width="1.5" />
      <path d="M36 8h-2.6" stroke-width="2.2" opacity="0.55" />
      <path d="M4.2 8 6.6 5.6 9 8 6.6 10.4Z" stroke-width="1.2" />
    </g>
  </svg>
</template>

<style scoped>
.pager-glyph {
  width: 2.6rem;
  height: auto;
  display: block;
  transition: transform 0.22s var(--ease-wipe);
}
.pager-glyph.back {
  transform: scaleX(-1);
}
[dir='rtl'] .pager-glyph.next {
  transform: scaleX(-1);
}
[dir='rtl'] .pager-glyph.back {
  transform: none;
}
</style>
