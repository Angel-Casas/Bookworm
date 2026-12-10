<script setup lang="ts">
/** An annotation's ink card, small, in the marks panel (ADR-055). Looking only. */
import { computed } from 'vue'
import { CARD_HEIGHT, CARD_WIDTH, strokePath } from '@/lib/ink'
import { useInkStore } from '@/stores/ink'
import { useI18n } from '@/i18n'

const props = defineProps<{ bookId: string; card: string }>()
const ink = useInkStore()
const { t } = useI18n()

const paths = computed(() =>
  ink.strokesFor({ bookId: props.bookId, card: props.card }).map((stroke) => ({
    id: stroke.id,
    color: stroke.color,
    d: strokePath(stroke, CARD_WIDTH, CARD_HEIGHT),
  })),
)
</script>

<template>
  <svg
    v-if="paths.length > 0"
    class="ink-thumb"
    data-testid="ink-thumb"
    role="img"
    :aria-label="t('marks.sketch')"
    :viewBox="`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`"
  >
    <path v-for="stroke in paths" :key="stroke.id" :d="stroke.d" :fill="stroke.color" />
  </svg>
</template>

<style scoped>
.ink-thumb {
  display: block;
  width: min(100%, 12rem);
  aspect-ratio: 4 / 3;
  margin-top: 0.3rem;
  background: #fffdf8;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
}
</style>
