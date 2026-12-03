<script setup lang="ts">
/**
 * The assistant, unable to answer, saying why and what to do.
 *
 * Every place that can talk to the model shows this same block — the chat and
 * the word lookup today — so a rejected key reads identically wherever the
 * reader meets it, and there is always exactly one thing to press.
 */
import { computed } from 'vue'
import type { Failure } from '@/lib/failure'
import { useUiStore } from '@/stores/ui'
import { useI18n } from '@/i18n'

const props = defineProps<{
  failure: Failure
  /** A second way out, where the failure has taken the whole panel — the
   *  quiz's "Close", back to the conversation. */
  secondary?: string
}>()
const emit = defineEmits<{ retry: []; secondary: [] }>()

const ui = useUiStore()
const { t } = useI18n()

/**
 * Not set up yet is not a fault. A reader opening the assistant for the first
 * time was met by the same coral stripe as a rejected key — an error, on the
 * first thing they tried. Missing setup is an invitation instead: gold, with
 * the one button that fixes it looking like the way in.
 */
const invitation = computed(
  () => props.failure.kind === 'no-key' || props.failure.kind === 'no-model',
)

function act(): void {
  // Settings opens OVER the book. Sending a reader to another page to fix a
  // key would cost them their place to fix a thing that takes four seconds.
  if (props.failure.action === 'settings') ui.toggleOverlay('settings')
  else emit('retry')
}
</script>

<template>
  <div
    class="trouble"
    :class="{ invitation }"
    :role="invitation ? 'note' : 'alert'"
    data-testid="trouble"
    :data-kind="failure.kind"
  >
    <div class="words">
      <p class="what">{{ failure.message }}</p>
      <p v-if="failure.detail" class="detail" data-testid="trouble-detail">
        {{ t('failure.providerSaid', { detail: failure.detail }) }}
      </p>
    </div>
    <div class="actions">
      <button
        v-if="failure.action"
        type="button"
        class="fix"
        :class="{ 'btn-gold': invitation }"
        :data-testid="failure.action === 'settings' ? 'trouble-settings' : 'trouble-retry'"
        @click="act"
      >
        {{ failure.actionLabel }}
      </button>
      <button
        v-if="secondary"
        type="button"
        class="fix ghost-fix"
        data-testid="trouble-secondary"
        @click="emit('secondary')"
      >
        {{ secondary }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Not a red box: something went wrong, and the reader is still reading a
   book. Set like an erratum slip — a rule above and below, in the colour of
   the trouble, across the column. */
.trouble {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4rem 0.75rem;
  padding-block: 0.45rem;
  border-block: 1px solid color-mix(in srgb, var(--danger) 60%, transparent);
}
.words {
  flex: 1 1 14rem;
  min-width: 0;
}
.what {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.84rem;
  line-height: 1.5;
}
.detail {
  margin: 0.3rem 0 0;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  line-height: 1.5;
  color: var(--text-faint);
  overflow-wrap: anywhere;
}
.actions {
  display: flex;
  flex-shrink: 0;
  gap: 0.4rem;
}
.fix {
  flex-shrink: 0;
  font-size: 0.58rem;
}
.ghost-fix {
  border-color: transparent;
  color: var(--text-faint);
}
.invitation {
  border-block-color: var(--hair);
}
.invitation .what {
  color: var(--text);
  font-family: var(--font-body);
  font-size: 0.92rem;
}
</style>
