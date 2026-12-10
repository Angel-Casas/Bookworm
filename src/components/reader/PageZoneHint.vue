<script setup lang="ts">
/**
 * The first time a book is opened, the two page-turning bands glow twice and
 * fade, so a new reader learns that the edges of the page turn it.
 *
 * Purely a picture: it takes no clicks (taps fall through to the page) and is
 * hidden from assistive tech, which turns pages with the pager buttons and the
 * arrow keys instead. Drawn over the reader's own pane, measured live, so the
 * bands sit exactly where the taps are counted (lib/tapZone).
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { TURN_BAND } from '@/lib/tapZone'

const props = defineProps<{
  pane: HTMLElement
  /** The PAGE's light or dark, not the app's: bright gold vanishes on cream
   *  paper (1.7:1), so a light page draws the bands in deep amber instead. */
  pageTheme: 'light' | 'dark'
}>()
const emit = defineEmits<{ done: [] }>()

const box = ref<{ top: number; left: number; width: number; height: number } | null>(null)
let observer: ResizeObserver | null = null
let fallback = 0

function measure(): void {
  const rect = props.pane.getBoundingClientRect()
  box.value = { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
}

onMounted(() => {
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(props.pane)
  window.addEventListener('resize', measure)
  // animationend never comes if the bands are never painted (a hidden tab):
  // the hint still counts as shown and gets out of the way.
  fallback = window.setTimeout(() => emit('done'), 4000)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
  window.clearTimeout(fallback)
})
</script>

<template>
  <div
    v-if="box && box.width > 0"
    class="zone-hint"
    :class="{ 'on-light': pageTheme !== 'dark' }"
    aria-hidden="true"
    data-testid="page-zone-hint"
    :style="{
      top: `${box.top}px`,
      left: `${box.left}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      '--band': `${TURN_BAND * 100}%`,
    }"
  >
    <div class="band band-left" @animationend="emit('done')">
      <svg class="chevron" viewBox="0 0 24 24"><path d="M15 5 8 12l7 7" /></svg>
    </div>
    <div class="band band-right">
      <svg class="chevron" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7" /></svg>
    </div>
  </div>
</template>

<style scoped>
.zone-hint {
  /* Dark page: bright gold reads at ~9.5:1 against it. */
  --zone-ink: var(--gold);
  --zone-wash: var(--gold);
  --zone-wash-strength: 30%;
  --zone-line: color-mix(in srgb, var(--gold) 55%, transparent);
  --zone-halo: color-mix(in srgb, var(--gold) 50%, transparent);
  position: fixed;
  z-index: 30;
  pointer-events: none;
  overflow: hidden;
}

.band {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--band);
  display: flex;
  align-items: center;
  opacity: 0;
  animation: zone-pulse 2.4s ease-in-out 0.45s 1 both;
}
.band-left {
  left: 0;
  justify-content: flex-start;
  padding-left: 6%;
  background: linear-gradient(
    to right,
    color-mix(in srgb, var(--zone-wash) var(--zone-wash-strength), transparent),
    color-mix(in srgb, var(--zone-wash) 6%, transparent)
  );
  border-right: 1px dashed var(--zone-line);
}
.band-right {
  right: 0;
  justify-content: flex-end;
  padding-right: 6%;
  background: linear-gradient(
    to left,
    color-mix(in srgb, var(--zone-wash) var(--zone-wash-strength), transparent),
    color-mix(in srgb, var(--zone-wash) 6%, transparent)
  );
  border-left: 1px dashed var(--zone-line);
}

.chevron {
  width: clamp(1.6rem, 4vw, 2.4rem);
  height: auto;
  fill: none;
  stroke: var(--zone-ink);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 6px var(--zone-halo));
}

/* Light (cream) page: deep amber ink, ≥5:1 against the paper, a warmer and
   stronger wash so the band itself shows, and a paper-coloured halo that
   lifts the arrow off the text behind it instead of a glow that blurs it. */
.zone-hint.on-light {
  --zone-ink: var(--gold-deep);
  --zone-wash: var(--gold-mid);
  --zone-wash-strength: 34%;
  --zone-line: color-mix(in srgb, var(--gold-deep) 75%, transparent);
  --zone-halo: var(--paper-light);
}
.zone-hint.on-light .chevron {
  stroke-width: 2.5;
}

/* Two beats, then gone: up, down to a trace, up again, and a slow fade. */
@keyframes zone-pulse {
  0% {
    opacity: 0;
  }
  14% {
    opacity: 1;
  }
  32% {
    opacity: 0.2;
  }
  50% {
    opacity: 1;
  }
  72% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* No pulsing: one quiet appearance, held long enough to read, then gone. */
@media (prefers-reduced-motion: reduce) {
  .band {
    animation-name: zone-show;
  }
  @keyframes zone-show {
    0% {
      opacity: 0;
    }
    15%,
    75% {
      opacity: 0.9;
    }
    100% {
      opacity: 0;
    }
  }
}
</style>
