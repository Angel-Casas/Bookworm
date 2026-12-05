<script setup lang="ts">
/**
 * The rail the lamp hangs from, over the page: the book's name, where the
 * reader is in it (with a hairline for how far), and what it has cost. Quiet
 * enough to ignore while reading, and it costs no height — the strip was
 * already there to hang the lamp in. Split out of ReaderView (ARC §D, item 29).
 *
 * Positioned by the reader stage's own variables (`--page-inset`,
 * `--page-top`), which it inherits.
 */
import { useI18n } from '@/i18n'

defineProps<{
  title: string
  /** "2 / 14", or '' until the pages are counted. */
  pageCountLabel: string
  /** 0–1, or null until the pages are counted. */
  readFraction: number | null
  spendLabel: string
  spendEstimated: boolean
  /** Bumped on every jump: plays the sweep once (DES-22). */
  cue?: number
  /** The header has spread over the rail (the ink palette is open on a wide
   *  screen): the place and the cost step aside rather than show half. */
  quiet?: boolean
}>()

const { t } = useI18n()
</script>

<template>
  <div class="page-rail" :class="{ quiet }">
    <!-- How far through: a gold hairline along the top of the page, read
         without reading anything (DES-16). -->
    <i v-if="readFraction !== null" class="rail-progress" aria-hidden="true"
      ><i :style="{ inlineSize: `${readFraction * 100}%` }"></i
    ></i>
    <i v-if="cue" :key="cue" class="rail-sweep" aria-hidden="true"></i>
    <span class="rail-title" :title="title">{{ title }}</span>
    <p class="rail-line">
      <span v-show="pageCountLabel" class="page-count" data-testid="page-count">
        <span class="sr-only">{{ t('reader.page') }}</span
        ><!-- Isolated left to right: inside Arabic text, bidi reordering
             turned "1 / 3" into "3 / 1". --><bdi dir="ltr">{{ pageCountLabel }}</bdi>
      </span>
      <span
        class="rail-spend"
        data-testid="book-spend"
        :title="spendEstimated ? t('spend.estimated') : undefined"
        >{{ spendEstimated ? '≈' : '' }}{{ spendLabel }}</span
      >
    </p>
  </div>
</template>

<style scoped>
/* ————— the rail: the book's name, its place, its cost —————
   Wide, all three sit on ONE line across the top of the page, with the place
   centred on the page however long the title is — a three-column grid, so the
   title cannot shove the middle sideways. `display: contents` on the pair
   hands the place and the cost straight to that grid. */
.page-rail {
  position: absolute;
  top: 0.4rem;
  /* Spanning the PAGE, not the stage: a single page keeps its details over
     itself rather than over the margin beside it. */
  inset-inline-start: var(--page-inset, 0px);
  inset-inline-end: var(--page-inset, 0px);
  z-index: 20;
  height: 1.4rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 0.8rem;
  pointer-events: none;
}
/* ————— the rail: the book's name, its place, its cost —————
   One line across the top of the page, sharing the strip the lamp hangs in.
   The place stays exactly centred over the page — it is read at a glance and
   a glance goes to the middle — so it is centred absolutely rather than by
   the flow, which the title's length would otherwise shift. */
.rail-title {
  /* Clear of the lamp, which hangs at the rail's left end. The lamp's own
     offset cannot be reused here: a percentage on a GRID ITEM's margin
     resolves against its grid area, not against the rail, so it is expressed
     against the viewport instead and checked at both ends. */
  margin-inline-start: clamp(3.6rem, 5vw + 2.4rem, 5.1rem);
  min-width: 0;
  font-family: var(--font-serif);
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--text-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The page counter shares the lamp's rail, centred over the page. */
.rail-line {
  display: contents;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.14em;
}
/* Read at a glance, so legible at a glance (DES-16): 12 px, and the dim
   ink rather than the faint one — 4.5:1 or better on both grounds. */
.page-count {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  color: var(--text-dim);
  white-space: nowrap;
}
/* The hairline along the top edge of the page: how far through. */
.rail-progress {
  position: absolute;
  inset-inline: 0;
  top: calc(var(--page-top) - 0.4rem - 3px);
  height: 2px;
  background: var(--hair-soft);
  overflow: hidden;
  border-radius: 1px;
}
.rail-progress > i {
  display: block;
  height: 100%;
  background: linear-gradient(to var(--rail-end, right), var(--gold-deep), var(--gold));
  transition: inline-size 0.35s var(--ease-wipe);
}
[dir='rtl'] .rail-progress > i {
  --rail-end: left;
}
.rail-spend {
  justify-self: end;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.1em;
  color: var(--gold);
  white-space: nowrap;
}
/* Narrow, one line will not hold all three without the title shrinking to
   nothing — so the title takes its own line above, centred, and the place and
   the cost share the one beneath it. */
@media (max-width: 640px) {
  .page-rail {
    top: 0.15rem;
    height: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.05rem;
  }
  .rail-title {
    /* Centred now, and kept narrow enough that it cannot grow out to the lamp. */
    margin-inline-start: 0;
    max-width: calc(100% - 9rem);
  }
  .rail-line {
    display: flex;
    align-items: baseline;
    gap: 0.9rem;
    margin: 0;
  }
}
.page-count .sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (min-width: 900px) {
  /* The place stays exactly centred on the page — it is what a glance looks
     for — and the cost hangs just after it, out of the centring. */
  .reader:not(:has(.chat-side [data-dock='side'])) .rail-line {
    position: relative;
    display: flex;
    justify-content: center;
    margin: 0;
  }
  .reader:not(:has(.chat-side [data-dock='side'])) .rail-spend {
    position: absolute;
    inset-inline-start: 100%;
    top: 50%;
    translate: 0 -50%;
    margin-inline-start: 0.9rem;
  }
}
/* A jump: a gold underline sweeps the top edge of the page, then goes. */
.rail-sweep {
  position: absolute;
  inset-inline: 0;
  top: calc(var(--page-top) - 0.4rem - 4px);
  height: 4px;
  pointer-events: none;
  background: linear-gradient(
    to var(--rail-end, right),
    transparent,
    var(--gold) 45%,
    #ffe39a 50%,
    var(--gold) 55%,
    transparent
  );
  background-size: 40% 100%;
  background-repeat: no-repeat;
  opacity: 0;
  animation: rail-sweep 600ms var(--ease-wipe) forwards;
}
[dir='rtl'] .rail-sweep {
  --rail-end: left;
  animation-name: rail-sweep-rtl;
}
@keyframes rail-sweep {
  0% {
    opacity: 1;
    background-position: -40% 0;
  }
  80% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: 140% 0;
  }
}
@keyframes rail-sweep-rtl {
  0% {
    opacity: 1;
    background-position: 140% 0;
  }
  80% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    background-position: -40% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rail-sweep {
    animation: none;
  }
}
/* Wide, the ink palette stretches the one-row header across the middle of
   the rail; the place and the cost fade rather than show cut in half ("2 / 1"). */
.page-count,
.rail-spend {
  transition: opacity 0.18s ease-out;
}
/* Only where the tools share the rail's row (a wide screen with a pointer). */
@media (min-width: 900px) and (pointer: fine) {
  .page-rail.quiet .page-count,
  .page-rail.quiet .rail-spend {
    opacity: 0;
  }
}
</style>
