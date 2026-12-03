<script setup lang="ts">
/**
 * Trying again after a quiz or a deck came back in a form Bookworm could not
 * use (Angel, 2026-12-03). The same model, asked the same thing, mostly gives
 * the same reply — so the button tries a model that has managed it (or the
 * app's default), already chosen in the menu beside it, and says which. The
 * reader can pick any other, the same one included; the choice is for this
 * try only, and the book keeps its own model.
 */
import { computed, ref } from 'vue'
import ModelPicker from '@/components/ModelPicker.vue'
import { useSettingsStore } from '@/stores/settings'
import { useI18n } from '@/i18n'

const props = defineProps<{
  /** The model whose reply could not be used. */
  failed: string
  testid: string
}>()
const emit = defineEmits<{ retry: [modelId: string] }>()

const settings = useSettingsStore()
const { t } = useI18n()
void settings.loadModels()

const choice = ref(settings.structuredSuggestion(props.failed) ?? props.failed)
const label = computed(() =>
  choice.value === props.failed
    ? t('quiz.tryAgain')
    : t('structured.tryWith', { model: settings.modelName(choice.value) }),
)
</script>

<template>
  <div class="model-retry">
    <button type="button" class="start" :data-testid="testid" @click="emit('retry', choice)">
      {{ label }}
    </button>
    <ModelPicker
      v-model="choice"
      size="small"
      :label="t('structured.otherModel')"
      :models="settings.models"
      :favourite-ids="settings.favoriteModelIds"
      :loading="settings.modelsLoading"
      :failure="settings.modelsFailure"
      @reload="settings.loadModels(true)"
      @toggle-favourite="settings.toggleFavorite"
    />
  </div>
</template>

<style scoped>
.model-retry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}
.start {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}
.start:hover:not(:disabled) {
  color: var(--gold-ink);
  background: var(--gold-mid);
}
</style>
