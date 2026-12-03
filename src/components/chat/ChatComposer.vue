<script setup lang="ts">
/**
 * Where a question is written: the passage it carries (a chip that can be
 * dropped), what travels with it and what that costs, the model, and the box
 * itself. Split out of ChatOverlay (internal tidying, 2026-12-02); the panel
 * owns the state and the sending — this is the form.
 */
import { ref } from 'vue'
import IconClose from '@/components/icons/IconClose.vue'
import ModelPicker from '@/components/ModelPicker.vue'
import ScopePicker, { type ScopeOption } from '@/components/chat/ScopePicker.vue'
import type { ContextChoice } from '@/composables/useChatScope'
import { useI18n } from '@/i18n'
import { useSettingsStore } from '@/stores/settings'

defineProps<{
  selection: string | null
  scopeOptions: ScopeOption[]
  overBudget: boolean
  estimateLabel: string
  estimateTitle: string
  sending: boolean
  configured: boolean
  /** Pressed once over the reader's limit: the next press sends. */
  armed: string | null
  sendLabel: string
  typedOn: 'keyboard' | 'touch'
}>()

const question = defineModel<string>('question', { required: true })
const contextChoice = defineModel<ContextChoice>('contextChoice', { required: true })
const bookModelChoice = defineModel<string>('bookModelChoice', { required: true })

const emit = defineEmits<{
  submit: []
  stop: []
  clearSelection: []
  composerKeydown: [event: KeyboardEvent]
}>()

const { t } = useI18n()
const settings = useSettingsStore()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
defineExpose({ focus: () => textareaRef.value?.focus() })
</script>

<template>
  <form class="composer" @submit.prevent="emit('submit')">
    <!-- The passage travels as a chip you can see and drop, not as a
         sentence of prose that is silently attached. -->
    <div v-if="selection" class="chip" data-testid="selection-chip">
      <span class="chip-quote"
        >“{{ selection.length > 140 ? selection.slice(0, 140) + '…' : selection }}”</span
      >
      <button
        type="button"
        class="chip-drop"
        :aria-label="t('chat.dropSelection')"
        :title="t('chat.remove')"
        data-testid="drop-selection"
        @click="emit('clearSelection')"
      >
        <IconClose class="chip-x" aria-hidden="true" />
      </button>
    </div>

    <div class="controls">
      <div class="control scope-control">
        <span class="control-label">{{ t('chat.sends') }}</span>
        <ScopePicker
          :model-value="contextChoice"
          :options="scopeOptions"
          :label="t('chat.sends')"
          @update:model-value="(value) => (contextChoice = value as ContextChoice)"
        />
      </div>
      <span
        class="estimate"
        :class="{ over: overBudget }"
        data-testid="scope-estimate"
        :title="estimateTitle"
      >
        {{ overBudget ? t('chat.wontFit') : '' }}{{ estimateLabel }}
      </span>
      <span class="control model" data-testid="book-model">
        <span class="control-label">{{ t('chat.model') }}</span>
        <ModelPicker
          v-model="bookModelChoice"
          size="small"
          :label="t('chat.modelForBook')"
          :models="settings.models"
          :favourite-ids="settings.favoriteModelIds"
          :loading="settings.modelsLoading"
          :failure="settings.modelsFailure"
          @reload="settings.loadModels(true)"
          :fallback-label="t('chat.modelDefault')"
          :fallback-detail="settings.modelId || t('chat.modelNoneYet')"
          @toggle-favourite="settings.toggleFavorite"
        />
      </span>
    </div>
    <div class="composer-row">
      <textarea
        ref="textareaRef"
        v-model="question"
        rows="2"
        :placeholder="t(typedOn === 'touch' ? 'chat.placeholderTouch' : 'chat.placeholder')"
        data-testid="chat-input"
        @keydown="emit('composerKeydown', $event)"
      ></textarea>
      <button
        v-if="sending"
        type="button"
        class="stop"
        data-testid="chat-stop"
        :title="t('chat.stopTitle')"
        @click="emit('stop')"
      >
        {{ t('chat.stop') }}
      </button>
      <button
        v-else
        type="submit"
        class="send"
        :class="{ armed: armed === 'send' }"
        :disabled="!configured"
        data-testid="chat-send"
      >
        {{ sendLabel }}
      </button>
    </div>
  </form>
</template>

<style scoped>
/* ————— the composer ————— */
/* Over the reader's limit, pressed once: the price is the question now. */
.send.armed {
  border-color: var(--gold);
  color: var(--gold);
}
.composer {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.chip {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.4rem 0.5rem 0.4rem 0.7rem;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--bg-raise);
}
.chip-quote {
  flex: 1;
  min-width: 0;
  font-size: 0.82rem;
  font-style: italic;
  color: var(--text-dim);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.chip-drop {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border-color: transparent;
  border-radius: 50%;
  color: var(--text-faint);
}
.chip-drop:hover {
  color: var(--gold);
  border-color: var(--hair-soft);
}
.chip-x {
  width: 10px;
  height: 10px;
  display: block;
}
.composer-row {
  display: flex;
  gap: 0.5rem;
  align-items: stretch;
}
.composer-row textarea {
  flex: 1;
  resize: none;
  min-height: 3.1rem;
  max-height: 40vh;
  font-size: 0.95rem;
  line-height: 1.5;
}
.send,
.stop {
  align-self: stretch;
  padding-inline: 1.3em;
  white-space: nowrap;
}
.send {
  color: var(--gold);
  border-color: var(--hair);
}
.send:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold);
}
.stop {
  color: var(--danger);
  border-color: rgba(224, 162, 162, 0.35);
}

/* ————— what travels with the question ————— */
/* ————— what the question carries, above the box it is typed in —————
   These two decide what a question COSTS, so they are read before it is
   written, not found underneath it after — and on a phone the picker at the
   bottom of the panel could be scrolled off the screen entirely.

   The panel is the container they answer to, not the window: detached to a
   narrow column on a wide screen it is as tight as a phone, and a media query
   would call it roomy. */
.composer {
  container-type: inline-size;
  /* Whatever else gives, the box you type in does not. */
  flex-shrink: 0;
}
.controls {
  display: flex;
  align-items: center;
  gap: 0.4rem 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.45rem;
}
/* Narrow: the two controls share the line and the price takes one of its own
   underneath, rather than each landing on a line of its own and spending three
   lines of a phone's height on two words and a number. */
@container (max-width: 27rem) {
  .controls {
    gap: 0.3rem 0.6rem;
    margin-bottom: 0.25rem;
  }

  .controls .control {
    flex: 1 1 0;
    min-width: 0;
  }
  .controls .control select {
    min-width: 0;
    width: 100%;
  }
  .controls .estimate {
    order: 3;
    flex-basis: 100%;
  }
  .controls .model {
    margin-inline-start: 0;
  }
  .controls .scope-control {
    flex-direction: column;
    align-items: stretch;
    gap: 0.3rem;
  }
}
.control {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--text-dim);
}
.control-label {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
.control select {
  font-size: 0.78rem;
  padding: 0.3em 0.5em;
}
/* The scope takes a line of its own: five priced choices side by side. */
.controls .scope-control {
  flex: 1 1 100%;
  min-width: 0;
}
.scope-control .scope {
  flex: 1;
}
/* The picker owns its own trigger width; the row only says where it sits. */
.model {
  position: relative;
  min-width: 0;
}
.estimate {
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.08em;
  color: var(--text-faint);
  white-space: nowrap;
}
.estimate.over {
  color: var(--danger);
}
.model {
  margin-inline-start: auto;
}
/* A short phone (360×740): the drawer has no height to spare, and the send
   button ended below the screen. The box is one line high there; what is
   typed scrolls inside it. */
@media (max-width: 46rem) and (max-height: 760px) {
  .composer-row textarea {
    min-height: 2.6rem;
    height: 2.6rem;
  }
}
</style>
