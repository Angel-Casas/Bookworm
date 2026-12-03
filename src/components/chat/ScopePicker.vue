<script setup lang="ts">
/**
 * What travels with the question, as a row of choices you can see at once,
 * each with its own price under it (DES-18). It was a native <select> in the
 * middle of an ornate drawer, with the price for whichever was chosen sitting
 * apart from it on the right; comparing "this chapter" with "everything I've
 * read" meant opening the menu twice and remembering a number.
 *
 * A radio group: arrow keys move the choice (mirrored in right-to-left
 * languages, Home and End go to the ends), Tab leaves it. The whole book is
 * set in amber, because it is the one that spoils.
 */
import { computed, nextTick, ref } from 'vue'

export interface ScopeOption {
  value: string
  /** Short, for the segment. */
  label: string
  /** In full, for the tooltip and the name read aloud. */
  title: string
  /** "$0.0004", or '' when the model has no price. */
  price: string
  disabled?: boolean
  /** Would not fit in the model's context. */
  over?: boolean
  /** The one that spoils. */
  risky?: boolean
}

const props = defineProps<{ modelValue: string; options: ScopeOption[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLElement | null>(null)
/** An unavailable choice (no passage chosen) is left out, unless it is the one set. */
const shown = computed(() =>
  props.options.filter((option) => !option.disabled || option.value === props.modelValue),
)

function pick(value: string): void {
  emit('update:modelValue', value)
}

function onKey(event: KeyboardEvent): void {
  const enabled = props.options.filter((option) => !option.disabled)
  const at = enabled.findIndex((option) => option.value === props.modelValue)
  const rtl = getComputedStyle(root.value ?? document.documentElement).direction === 'rtl'
  let next = -1
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
    next = at + (rtl && event.key === 'ArrowRight' ? -1 : 1)
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
    next = at + (rtl && event.key === 'ArrowLeft' ? 1 : -1)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = enabled.length - 1
  else return
  event.preventDefault()
  const target = enabled[(next + enabled.length) % enabled.length]
  if (!target) return
  pick(target.value)
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-scope="${target.value}"]`)?.focus(),
  )
}
</script>

<template>
  <div
    ref="root"
    class="scope"
    role="radiogroup"
    :aria-label="label"
    data-testid="context-choice"
    :data-value="modelValue"
    @keydown="onKey"
  >
    <button
      v-for="option in shown"
      :key="option.value"
      type="button"
      role="radio"
      class="seg"
      :class="{ on: option.value === modelValue, risky: option.risky, over: option.over }"
      :aria-checked="option.value === modelValue"
      :aria-label="option.price ? `${option.title} · ${option.price}` : option.title"
      :title="option.title"
      :tabindex="option.value === modelValue ? 0 : -1"
      :disabled="option.disabled"
      :data-scope="option.value"
      :data-testid="`scope-${option.value}`"
      @click="pick(option.value)"
    >
      <span class="seg-label">{{ option.label }}</span>
      <span v-if="option.price" class="seg-price">{{ option.price }}</span>
    </button>
  </div>
</template>

<style scoped>
.scope {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  border: 1px solid var(--hair);
  border-radius: 3px;
  overflow: hidden;
  min-width: 0;
}
.seg {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.32rem 0.6rem 0.28rem;
  border: 0;
  border-inline-start: 1px solid var(--hair-soft);
  border-radius: 0;
  background: transparent;
  font-family: var(--font-serif);
  font-size: 0.82rem;
  font-style: normal;
  letter-spacing: 0;
  text-transform: none;
  color: var(--text-dim);
  cursor: pointer;
  transition:
    background 0.18s ease,
    color 0.18s ease;
}
.seg:first-child {
  border-inline-start: 0;
}
.seg:hover:not(:disabled):not(.on) {
  color: var(--text);
  background: color-mix(in srgb, var(--gold) 6%, transparent);
}
.seg:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: -3px;
}
.seg-label {
  white-space: nowrap;
}
.seg-price {
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.06em;
  color: var(--text-faint);
}
.seg.on {
  color: var(--bg);
  background: var(--gold);
}
.seg.on .seg-price {
  color: color-mix(in srgb, var(--bg) 75%, transparent);
}
/* The whole book spoils: amber, chosen or not. */
.seg.risky:not(.on) .seg-label {
  color: #e0a03c;
}
.seg.risky.on {
  background: #d9862b;
}
.seg.over .seg-price {
  text-decoration: line-through;
}
.seg:disabled {
  opacity: 0.4;
  cursor: default;
}
/* Narrow (a phone, a slim side panel): two by two, the hairlines drawn by
   the gap rather than by each segment's edge. */
@container (max-width: 27rem) {
  .scope {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    background: var(--hair-soft);
  }
  /* One line each — the label and its price side by side — so two rows cost
     about what the old menu did, and the composer keeps its footroom. */
  .seg {
    flex-direction: row;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.22rem 0.55rem;
    border-inline-start: 0;
    background: var(--bg-panel);
    font-size: 0.78rem;
  }
  .seg:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .seg {
    transition: none;
  }
}
</style>
