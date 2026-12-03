<script setup lang="ts">
/**
 * The player for reading aloud (FEAT-10): back a sentence, pause or go on,
 * forward a sentence, how fast, which voice, stop. It floats at the foot of
 * the page while the book is being read, and says so plainly when it could
 * not read.
 */
import { computed } from 'vue'
import { useI18n } from '@/i18n'
import { RATES, voicesFor } from '@/lib/speech'
import { useLanguageStore } from '@/stores/language'
import { useReadAloudStore } from '@/stores/readAloud'
import IconClose from '@/components/icons/IconClose.vue'

const { t } = useI18n()
const language = useLanguageStore()
const player = useReadAloudStore()

const voices = computed(() => voicesFor(player.voices, player.lang))
const playing = computed(() => player.status === 'playing' || player.status === 'starting')
const speed = (rate: number): string =>
  `${new Intl.NumberFormat(language.code, { maximumFractionDigits: 1 }).format(rate)}×`

function onRate(event: Event): void {
  player.setRate(Number((event.target as HTMLSelectElement).value))
}
function onVoice(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  player.setVoice(value === '' ? null : value)
}
function dismiss(): void {
  player.stop()
  player.problem = null
}
</script>

<template>
  <div
    class="read-aloud"
    data-testid="read-aloud-bar"
    role="group"
    :aria-label="t('reader.readAloud')"
  >
    <p
      v-if="player.status === 'idle' && player.problem"
      class="problem"
      data-testid="read-aloud-problem"
      role="status"
    >
      {{ player.problem === 'nothing' ? t('readAloud.nothing') : t('readAloud.failed') }}
    </p>
    <template v-else>
      <button
        type="button"
        class="step"
        data-testid="read-aloud-back"
        :aria-label="t('readAloud.back')"
        :title="t('readAloud.back')"
        @click="player.step(-1)"
      >
        ‹
      </button>
      <button
        type="button"
        class="play"
        data-testid="read-aloud-play"
        :aria-label="playing ? t('readAloud.pause') : t('readAloud.resume')"
        :title="playing ? t('readAloud.pause') : t('readAloud.resume')"
        @click="playing ? player.pause() : player.resume()"
      >
        <svg v-if="playing" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="4" y="3" width="2.6" height="10" rx="0.6" />
          <rect x="9.4" y="3" width="2.6" height="10" rx="0.6" />
        </svg>
        <svg v-else viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2L12.6 8L5 12.8Z" /></svg>
      </button>
      <button
        type="button"
        class="step"
        data-testid="read-aloud-forward"
        :aria-label="t('readAloud.forward')"
        :title="t('readAloud.forward')"
        @click="player.step(1)"
      >
        ›
      </button>
      <label class="pick">
        <span class="sr-only">{{ t('readAloud.speed') }}</span>
        <select
          data-testid="read-aloud-rate"
          :value="player.rate"
          :title="t('readAloud.speed')"
          @change="onRate"
        >
          <option v-for="rate in RATES" :key="rate" :value="rate">{{ speed(rate) }}</option>
        </select>
      </label>
      <label v-if="voices.length > 1" class="pick voice">
        <span class="sr-only">{{ t('readAloud.voice') }}</span>
        <select
          data-testid="read-aloud-voice"
          :value="player.voiceName ?? ''"
          :title="t('readAloud.voice')"
          @change="onVoice"
        >
          <option value="">{{ t('readAloud.voiceAuto') }}</option>
          <option v-for="voice in voices" :key="voice.name" :value="voice.name">
            {{ voice.name }}
          </option>
        </select>
      </label>
    </template>
    <button
      type="button"
      class="stop"
      data-testid="read-aloud-stop"
      :aria-label="t('readAloud.stop')"
      :title="t('readAloud.stop')"
      @click="dismiss"
    >
      <IconClose aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
/* At the foot of the page, clear of the row of pagers and buttons under it. */
.read-aloud {
  position: absolute;
  inset-block-end: calc(var(--pager-control-h, 2.5rem) + 1.6rem);
  inset-inline: 0;
  margin-inline: auto;
  width: max-content;
  max-width: calc(100% - 1.5rem);
  z-index: 13;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.4rem;
  background: var(--bg-panel);
  border: 1px solid var(--gold-deep, var(--gold-mid));
  border-radius: 999px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
}
button {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  padding: 0;
  border-radius: 50%;
  font-family: var(--font-serif);
  font-size: 1.3rem;
  letter-spacing: normal;
  text-transform: none;
  line-height: 1;
}
.step {
  border-color: transparent;
}
.play {
  width: 2.4rem;
  height: 2.4rem;
  background: var(--gold);
  border-color: var(--gold);
  color: var(--bg);
}
.play:hover:not(:disabled) {
  color: var(--bg);
  background: var(--gold-mid);
}
.play svg {
  width: 1rem;
  height: 1rem;
  fill: currentColor;
}
.stop {
  border-color: transparent;
  color: var(--text-faint);
}
.stop svg {
  width: 0.8rem;
  height: 0.8rem;
}
.pick select {
  font-family: var(--font-mono);
  font-size: 0.65rem;
  padding: 0.3rem 0.4rem;
  max-width: 9rem;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.problem {
  margin: 0 0.6rem;
  font-size: 0.9rem;
  color: var(--text-dim);
}
@media (max-width: 46rem) {
  .voice {
    display: none;
  }
}
/* A phone: down into the row under the page, which ReaderView empties while
   the voice reads, so no line of the page is covered. */
@media (max-width: 640px) {
  .read-aloud {
    inset-block-end: 0;
    padding-block: 0.15rem;
  }
}
</style>
