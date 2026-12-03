<script setup lang="ts">
/** Read aloud: a page's corner and, beside it, the voice — three arcs that
 *  move while it is speaking. */
defineProps<{ speaking?: boolean }>()
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" :class="{ speaking }">
    <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4.2 4.6Q8.6 4.3 12.4 4.7Q12.7 12 12.3 19.3Q8.4 19.6 4.3 19.3Q3.9 12 4.2 4.6Z" />
      <path d="M6.6 8.4H10M6.6 11.4H10.2M6.6 14.4H9.2" />
      <path class="arc a1" d="M15.2 9.6Q16.6 12 15.2 14.4" />
      <path class="arc a2" d="M17.4 7.8Q20 12 17.4 16.2" />
      <path class="arc a3" d="M19.6 6Q23 12 19.6 18" />
    </g>
  </svg>
</template>

<style scoped>
.speaking .arc {
  animation: voice 1.2s ease-in-out infinite;
}
.speaking .a2 {
  animation-delay: 0.15s;
}
.speaking .a3 {
  animation-delay: 0.3s;
}
@keyframes voice {
  50% {
    opacity: 0.25;
  }
}
@media (prefers-reduced-motion: reduce) {
  .speaking .arc {
    animation: none;
  }
}
</style>
