<script setup lang="ts">
/**
 * The language, said quietly on the landing page (DES-13).
 *
 * A first visit used to open on a modal asking for a language, over the film
 * that is supposed to make the case for the app. The browser's language is
 * almost always right, so it is simply used, and this pill says so: "Reading
 * in English · Change". Change opens the chooser; the × keeps the guess, which
 * counts as an answer. Ignore it and walk into the app, and the chooser asks
 * there, where a question is not in the way of anything.
 */
import { computed } from 'vue'
import { languageName } from '@/lib/language'
import { useLanguageStore } from '@/stores/language'
import { useI18n } from '@/i18n'

const emit = defineEmits<{ change: []; keep: [] }>()
const language = useLanguageStore()
const { t } = useI18n()
const name = computed(() => languageName(language.code))
</script>

<template>
  <aside class="language-pill" data-testid="language-pill" :aria-label="t('language.pillLabel')">
    <span class="reading">{{ t('language.pillReading', { language: name }) }}</span>
    <span class="dot" aria-hidden="true">·</span>
    <button type="button" class="change" data-testid="language-pill-change" @click="emit('change')">
      {{ t('language.pillChange') }}
    </button>
    <button
      type="button"
      class="keep"
      data-testid="language-pill-keep"
      :aria-label="t('language.pillKeep', { language: name })"
      :title="t('language.pillKeep', { language: name })"
      @click="emit('keep')"
    >
      <span aria-hidden="true">×</span>
    </button>
  </aside>
</template>

<style scoped>
.language-pill {
  position: fixed;
  z-index: 40;
  top: 1rem;
  inset-inline-end: 1rem;
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.35rem 0.3rem 0.85rem;
  background: rgba(13, 13, 17, 0.82);
  backdrop-filter: blur(6px);
  border: 1px solid var(--hair);
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  color: var(--text-dim);
}
.dot {
  color: var(--text-faint);
}
.change,
.keep {
  background: none;
  border: 0;
  padding: 0.2rem 0.35rem;
  font: inherit;
  cursor: pointer;
}
.change {
  color: var(--gold);
  text-decoration: underline;
  text-decoration-color: var(--gold-deep);
  text-underline-offset: 0.2em;
}
.keep {
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 50%;
  color: var(--text-faint);
  font-size: 1rem;
  line-height: 1;
}
.change:hover,
.change:focus-visible,
.keep:hover,
.keep:focus-visible {
  color: var(--text);
}
</style>
