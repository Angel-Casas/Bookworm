<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { EXPLAIN_STYLES } from '@/lib/prompt'
import {
  DEFAULT_MODEL_ID,
  NANOGPT_API_KEYS_URL,
  NANOGPT_SIGNUP_URL,
  TYPICAL_PROMPT_TOKENS,
  TYPICAL_REPLY_TOKENS,
} from '@/config'
import { formatUsd, typicalQuestion } from '@/lib/cost'
import { formatCount, formatWholeMoney } from '@/lib/format'
import { SPINE_MODELS } from '@/lib/spineArt'
import { useLanguageStore } from '@/stores/language'
import { useBalanceStore } from '@/stores/balance'
import { useInstallStore } from '@/stores/install'
import { useSettingsStore } from '@/stores/settings'
import { useSpinesStore } from '@/stores/spines'
import ModelPicker from '@/components/ModelPicker.vue'
import LinkedText from '@/components/ui/LinkedText.vue'
import { useTourStore } from '@/stores/tour'
import { useUiStore } from '@/stores/ui'
import { useI18n } from '@/i18n'

/** Set at build time (vite.config.ts): what a problem report starts with. */
const APP_VERSION = __APP_VERSION__
const APP_COMMIT = __APP_COMMIT__
const settings = useSettingsStore()
const language = useLanguageStore()
/** The same balance the shelf shows — asked for once, in one place. */
const balance = useBalanceStore()
/** The note under the nav is said once; this is where it lives afterwards. */
const install = useInstallStore()
const { t } = useI18n()
const tour = useTourStore()
const ui = useUiStore()
const spines = useSpinesStore()

/** What a painted spine costs with the chosen model: what was last paid, or the list price. */
watch(
  () => settings.spineModelId,
  (id) => spines.ensurePrice(id),
  { immediate: true },
)
const spinePrice = computed(() => spines.priceOfOne(settings.spineModelId))

/** Settings is over the app; the tour needs the app itself, so this closes
 *  the overlay on its way out. */
function runTour(): void {
  ui.closeOverlay()
  void tour.start()
}
const showKey = ref(false)

const keyPresent = computed(() => settings.apiKey.trim().length > 0)

/**
 * What is in the box, which is not yet the key. A key is kept, and tried, only
 * when the reader presses Save (or Enter): pasting is not a decision, and a
 * reader setting up should see one clear moment where the key was accepted.
 */
const draft = ref(settings.apiKey)
/** The kept key can change elsewhere (a restored backup, another tab). */
watch(
  () => settings.apiKey,
  (kept) => {
    draft.value = kept
  },
)
const dirty = computed(() => draft.value.trim() !== settings.apiKey.trim())

/**
 * Keep what is in the box, and try it against the balance — the one request
 * that proves a key works without spending anything — so a mistyped key is
 * caught here, next to the box, not in the middle of a question inside a book.
 * An emptied box removes the key. A new key is a new account: whatever figure
 * is held belongs to the old one.
 */
function saveKey(): void {
  const key = draft.value.trim()
  settings.apiKey = key
  draft.value = key
  balance.forget()
  if (key.length > 0) void balance.refresh(true)
}

/** What the line under the box says: nothing kept yet, typed but not saved,
 *  being tried, tried and working, refused, or kept but not confirmed (the
 *  check could not get through). */
const keyState = computed<'none' | 'unsaved' | 'checking' | 'works' | 'refused' | 'saved'>(() => {
  if (dirty.value) return 'unsaved'
  if (!keyPresent.value) return 'none'
  if (balance.loading) return 'checking'
  if (balance.failure?.kind === 'bad-key') return 'refused'
  if (balance.usd !== null) return 'works'
  return 'saved'
})

/** What an ordinary question costs with the model chosen — said in questions
 *  per dollar, the unit a reader deciding whether to top up thinks in. */
const questionPrice = computed(() => {
  const model = settings.selectedModel()
  const typical = typicalQuestion(model, TYPICAL_PROMPT_TOKENS, TYPICAL_REPLY_TOKENS)
  if (typical === null) return null
  if (typical.perDollar === null) return t('settings.questionFree')
  return t('settings.questionPrice', {
    amount: formatUsd(typical.usd, language.code),
    dollar: formatWholeMoney(1, language.code),
    count: typical.perDollar,
    questions: formatCount(typical.perDollar, language.code),
  })
})
const onDefaultModel = computed(() => settings.modelId === DEFAULT_MODEL_ID)

onMounted(() => {
  void settings.loadModels()
  // A key saved last week is tried again (unless the shelf just did): the
  // account behind it may have been emptied or the key revoked since.
  void balance.refresh()
})
</script>

<template>
  <section class="settings-panel" data-testid="settings-panel">
    <h2 class="section-title">{{ t('settings.keyTitle') }}</h2>
    <!-- One sentence with a link inside it. The link is placed by the
         translation's own {link} rather than by splicing English around it,
         which is how a sentence survives a language that puts it elsewhere. -->
    <p class="prose">
      <LinkedText :text="t('settings.keyIntro1')" :href="NANOGPT_SIGNUP_URL" label="NanoGPT" />
    </p>
    <!-- Three steps, numbered, in the order they have to happen. A reader
         with no key is not short of an explanation of what a key IS — they are
         short of knowing that there are exactly three things to do and that
         none of them takes long. The tour's quick walk ends pointing here. -->
    <!-- The steps, the box and the verdict, together: the tour's last stop
         points at all of it, so its card can stand beside the box rather
         than on it (DES-14). -->
    <div class="key-setup" data-testid="key-setup">
      <ol class="setup" :class="{ done: keyState === 'works' }">
        <li>
          <span class="step-no" aria-hidden="true">{{ keyState === 'works' ? '✓' : '1' }}</span>
          <span class="step-body">
            <strong class="step-title">{{ t('settings.setup1Title') }}</strong>
            <LinkedText
              :text="t('settings.setup1')"
              :href="NANOGPT_SIGNUP_URL"
              label="nano-gpt.com"
            />
          </span>
        </li>
        <li>
          <span class="step-no" aria-hidden="true">{{ keyState === 'works' ? '✓' : '2' }}</span>
          <span class="step-body">
            <strong class="step-title">{{ t('settings.setup2Title') }}</strong>
            {{ t('settings.setup2') }}
          </span>
        </li>
        <li>
          <span class="step-no" aria-hidden="true">{{ keyState === 'works' ? '✓' : '3' }}</span>
          <span class="step-body">
            <strong class="step-title">{{ t('settings.setup3Title') }}</strong>
            <LinkedText
              :text="t('settings.setup3')"
              :href="NANOGPT_API_KEYS_URL"
              label="nano-gpt.com/api"
            />
          </span>
        </li>
      </ol>
      <!-- The link above is an invitation. Saying so beside it — along with what
         it is worth to the reader — costs a line and is the difference between
         support and a quiet cut. -->
      <p class="referral">{{ t('settings.referral') }}</p>
      <form class="key-row" @submit.prevent="saveKey">
        <input
          v-model="draft"
          :type="showKey ? 'text' : 'password'"
          :placeholder="t('settings.keyPlaceholder')"
          autocomplete="off"
          :aria-label="t('settings.keyLabel')"
        />
        <button type="button" @click="showKey = !showKey">
          {{ showKey ? t('settings.hide') : t('settings.show') }}
        </button>
        <button type="submit" class="save-key" :disabled="!dirty" data-testid="save-key">
          {{ t('settings.saveKey') }}
        </button>
      </form>
      <!-- Polite, not assertive: the verdict on a key arrives a moment after
         Save, and a reader on a screen reader should hear it without being
         interrupted. A refusal is the exception. -->
      <p class="status" data-testid="key-status" :data-state="keyState" aria-live="polite">
        <template v-if="keyState === 'none'">{{ t('settings.noKey') }}</template>
        <template v-else-if="keyState === 'unsaved'">{{ t('settings.keyUnsaved') }}</template>
        <template v-else-if="keyState === 'checking'">{{ t('settings.keyChecking') }}</template>
        <span v-else-if="keyState === 'works'" class="key-works">
          <span aria-hidden="true">✓ </span>{{ t('settings.keyWorks') }} ·
          <span class="balance" data-testid="balance">{{
            t('settings.balance', { amount: formatUsd(balance.usd, language.code) })
          }}</span>
        </span>
        <span v-else-if="keyState === 'refused'" class="error-text" role="alert">{{
          balance.failure?.message
        }}</span>
        <template v-else>{{ t('settings.keySaved') }}</template>
      </p>

      <div
        v-if="keyPresent && keyState !== 'checking' && keyState !== 'unsaved'"
        class="balance-row"
      >
        <button type="button" :disabled="balance.loading" @click="balance.refresh(true)">
          {{ keyState === 'works' ? t('settings.checkBalance') : t('settings.checkKey') }}
        </button>
        <span v-if="balance.failure && keyState !== 'refused'" class="error-text" role="alert">{{
          balance.failure.message
        }}</span>
      </div>
    </div>

    <hr class="gold-rule" />

    <h2 class="section-title">{{ t('settings.modelTitle') }}</h2>
    <div class="model-row" data-testid="global-model">
      <ModelPicker
        v-model="settings.modelId"
        size="large"
        :label="t('settings.modelTitle')"
        :models="settings.models"
        :favourite-ids="settings.favoriteModelIds"
        :loading="settings.modelsLoading"
        :failure="settings.modelsFailure"
        @reload="settings.loadModels(true)"
        @toggle-favourite="settings.toggleFavorite"
      />
    </div>
    <p v-if="onDefaultModel" class="hint" data-testid="model-default">
      {{ t('settings.modelDefault') }}
    </p>
    <p v-if="questionPrice" class="price-line" data-testid="question-price">
      {{ questionPrice }}
    </p>
    <p class="hint">{{ t('settings.modelHint') }}</p>
    <label class="cap-row" data-testid="message-cap">
      <span>{{ t('settings.capLabel') }}</span>
      <span class="cap-input">
        <span aria-hidden="true">$</span>
        <input
          type="number"
          inputmode="decimal"
          min="0"
          step="0.01"
          :value="settings.messageCapUsd ?? ''"
          data-testid="message-cap-input"
          @change="settings.setMessageCap(($event.target as HTMLInputElement).value)"
        />
      </span>
    </label>
    <p class="hint">{{ t('settings.capHint') }}</p>
    <!-- How the assistant explains: two choices, no more (Angel, 2026-12-03). -->
    <div class="explain-row" role="radiogroup" :aria-label="t('settings.explainLabel')">
      <span>{{ t('settings.explainLabel') }}</span>
      <span class="explain-choices">
        <button
          v-for="style in EXPLAIN_STYLES"
          :key="style"
          type="button"
          role="radio"
          class="explain-choice"
          :aria-checked="settings.explainStyle === style"
          :data-testid="`explain-${style}`"
          @click="settings.explainStyle = style"
        >
          {{ style === 'simple' ? t('settings.explainSimple') : t('settings.explainDetailed') }}
        </button>
      </span>
    </div>
    <p class="hint">
      {{
        settings.explainStyle === 'simple'
          ? t('settings.explainSimpleHint')
          : t('settings.explainDetailedHint')
      }}
    </p>

    <hr class="gold-rule" />

    <!-- Painted spines cost money and are a pleasure, not a need: folded
         away under Extras until the reader goes looking (DES-17). -->
    <details class="extras" data-testid="settings-extras">
      <summary>
        <span class="section-title">{{ t('settings.extras') }}</span>
        <span class="extras-hint">{{ t('settings.spineTitle') }}</span>
      </summary>
      <h3 class="section-title sub">{{ t('settings.spineTitle') }}</h3>
      <select
        v-model="settings.spineModelId"
        class="spine-model"
        data-testid="spine-model"
        :aria-label="t('settings.spineTitle')"
      >
        <option v-for="model in SPINE_MODELS" :key="model.id" :value="model.id">
          {{ model.label }}
        </option>
      </select>
      <p class="hint">
        {{ t('settings.spineHint') }}
        <template v-if="spinePrice !== null">
          {{ t('settings.spineAbout', { amount: formatUsd(spinePrice, language.code) }) }}
        </template>
      </p>
    </details>

    <hr class="gold-rule" />

    <!-- The one-time note under the nav is gone by now, and a browser hides
         its own install control somewhere different every year. So the offer
         has a permanent home: the button when the browser has handed us one,
         and directions when it has not — which is every iPhone, where the
         only way in is the Share menu. -->
    <h2 class="section-title">{{ t('install.title') }}</h2>
    <p class="hint">{{ t('install.settingsHint') }}</p>
    <p v-if="install.installed" class="status" data-testid="install-status">
      {{ t('install.already') }}
    </p>
    <p v-else-if="install.offerable" class="tour-row">
      <button
        type="button"
        :disabled="install.asking"
        data-testid="install-now"
        @click="install.install()"
      >
        {{ t('install.action') }}
      </button>
    </p>
    <p v-else class="hint" data-testid="install-manual">{{ t('install.manual') }}</p>

    <hr class="gold-rule" />

    <h2 class="section-title">{{ t('tour.settingsTitle') }}</h2>
    <p class="hint">{{ t('tour.settingsHint') }}</p>
    <p class="tour-row">
      <button type="button" data-testid="run-tour" @click="runTour">
        {{ t('tour.settingsButton') }}
      </button>
    </p>
    <!-- Which Bookworm this is: what a problem report starts with (LAUNCH-05). -->
    <p class="version" data-testid="app-version">
      {{ t('settings.version', { version: APP_VERSION, commit: APP_COMMIT }) }}
    </p>
  </section>
</template>

<style scoped>
.settings-panel {
  min-width: 0;
}
.section-title {
  font-size: 1.15rem;
  margin: 0 0 0.5rem;
}
/* Numbered in the markup rather than by the list's own counter: the number
   is a mark in gold beside the step, not a prefix to its first line. */
.setup {
  list-style: none;
  margin: 0 0 0.9rem;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.setup li {
  display: grid;
  grid-template-columns: 1.4rem 1fr;
  gap: 0.55rem;
  align-items: baseline;
}
.step-no {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  color: var(--gold);
  text-align: end;
}
/* A key that works means all three steps are done: each number becomes a tick. */
.setup.done .step-no {
  font-size: 0.8rem;
}
.setup.done .step-title {
  color: var(--text-dim);
}
.extras > summary {
  display: flex;
  align-items: baseline;
  gap: 0.8rem;
  cursor: pointer;
  list-style: none;
}
.extras > summary::-webkit-details-marker {
  display: none;
}
.extras > summary::before {
  content: '';
  width: 0.45rem;
  height: 0.45rem;
  border-inline-end: 1px solid var(--gold);
  border-bottom: 1px solid var(--gold);
  transform: rotate(-45deg);
  transition: transform 0.2s var(--ease-wipe);
  align-self: center;
}
[dir='rtl'] .extras > summary::before {
  transform: rotate(135deg);
}
.extras[open] > summary::before,
[dir='rtl'] .extras[open] > summary::before {
  transform: rotate(45deg);
}
.extras > summary .section-title {
  margin: 0;
}
.extras-hint {
  font-size: 0.8rem;
  color: var(--text-faint);
}
.extras[open] .extras-hint {
  display: none;
}
.section-title.sub {
  font-size: 0.95rem;
  margin-top: 0.8rem;
}
.step-body {
  color: var(--text-dim);
  font-size: 0.86rem;
  line-height: 1.5;
}
.step-title {
  display: block;
  font-weight: 500;
  color: var(--text);
}
.referral {
  margin: -0.35rem 0 0.9rem;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--text-faint);
}
.prose {
  margin: 0 0 0.9rem;
  color: var(--text-dim);
  font-size: 0.9rem;
}
.key-row {
  display: flex;
  gap: 0.5rem;
}
.key-row input {
  flex: 1;
  min-width: 0;
}
.status {
  color: var(--text-faint);
  font-size: 0.82rem;
}
.balance-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin-top: 0.5rem;
  flex-wrap: wrap;
}
.key-works {
  color: var(--text);
}
.price-line {
  margin: 0.4rem 0 0;
  font-size: 0.85rem;
  color: var(--text);
}
.balance {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--gold);
}
.model-row {
  max-width: 26rem;
}
.spine-model {
  max-width: 26rem;
  width: 100%;
}
.explain-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
  margin-top: 1.1rem;
  font-family: var(--font-body);
  color: var(--text);
}
.explain-choices {
  display: inline-flex;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
}
.explain-choice {
  padding: 0.35rem 0.9rem;
  border: 0;
  border-radius: 0;
  background: none;
  color: var(--text-dim);
}
.explain-choice + .explain-choice {
  border-inline-start: 1px solid var(--hair-soft);
}
.explain-choice[aria-checked='true'] {
  color: var(--gold-ink);
  background: var(--gold);
}
.cap-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
  margin-top: 1.1rem;
  font-family: var(--font-body);
  color: var(--text);
}
.cap-input {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-family: var(--font-mono);
  color: var(--text-dim);
}
.cap-input input {
  width: 6.5rem;
}
.hint {
  color: var(--text-faint);
  font-size: 0.8rem;
}
.tour-row {
  margin: 0.6rem 0 0;
}
.version {
  margin: 1.4rem 0 0;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}
</style>
