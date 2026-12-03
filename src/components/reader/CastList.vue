<script setup lang="ts">
/**
 * The "People" tab (FEAT-07): who is who, as of the last chapter read. Off
 * until the reader turns it on for this book, with the price of a chapter
 * said first; then it fills as chapters are finished. Each person's "first
 * met" goes back to where they were.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from '@/i18n'
import { REPLY_TOKENS, castInOrder, chapterForCast } from '@/lib/cast'
import { formatCount } from '@/lib/format'
import { formatUsd, typicalQuestion } from '@/lib/cost'
import { estimateTokens } from '@/lib/tokens'
import type { BookMeta } from '@/lib/types'
import { useCastStore, type CastSection } from '@/stores/cast'
import { useLanguageStore } from '@/stores/language'
import { useSettingsStore } from '@/stores/settings'
import AssistantTrouble from '@/components/chat/AssistantTrouble.vue'
import WaitLine from '@/components/ui/WaitLine.vue'

const props = defineProps<{ book: BookMeta; blob: Blob; currentSection: number }>()
const emit = defineEmits<{ jump: [position: string] }>()
const { t } = useI18n()
const language = useLanguageStore()
const settings = useSettingsStore()
const castStore = useCastStore()

const cast = computed(() => castStore.castFor(props.book.id))
const working = computed(() => castStore.working[props.book.id] ?? null)
const failure = computed(() => castStore.failure[props.book.id] ?? null)
const search = ref('')
const people = computed(() => castInOrder(cast.value.entries, search.value))

const chapters = ref<CastSection[]>([])
const behind = ref<CastSection[]>([])

/** What one chapter costs to read for people, with the reader's model. */
function priceOf(sections: readonly CastSection[]): string {
  const model = settings.modelById((props.book.modelId ?? settings.modelId).trim())
  if (!model || sections.length === 0) return ''
  let usd = 0
  for (const section of sections) {
    const tokens = estimateTokens(chapterForCast(section.text)) + 500
    const one = typicalQuestion(model, tokens, REPLY_TOKENS)
    if (!one) return ''
    usd += one.usd
  }
  return formatUsd(usd, language.code)
}
const perChapter = computed(() => {
  if (chapters.value.length === 0) return ''
  const average =
    chapters.value.reduce((sum, s) => sum + chapterForCast(s.text).length, 0) /
    chapters.value.length
  return priceOf([{ index: 0, label: '', position: '', text: 'x'.repeat(Math.round(average)) }])
})
const behindPrice = computed(() => priceOf(behind.value))

async function refresh(): Promise<void> {
  await castStore.load(props.book.id)
  chapters.value = await castStore.chaptersOf(props.book, props.blob)
  behind.value = cast.value.enabled
    ? await castStore.behind(props.book, props.blob, props.currentSection)
    : []
}
onMounted(refresh)
watch(
  () => [props.currentSection, cast.value.sections.length, cast.value.enabled],
  () => void refresh(),
)

async function turnOn(): Promise<void> {
  await castStore.setEnabled(props.book.id, true)
  await refresh()
}
async function turnOff(): Promise<void> {
  await castStore.setEnabled(props.book.id, false)
  behind.value = []
}
async function catchUp(): Promise<void> {
  await castStore.catchUp(props.book, behind.value)
  await refresh()
}
const workingLabel = computed(
  () =>
    chapters.value.find((s) => s.index === working.value)?.label ??
    behind.value.find((s) => s.index === working.value)?.label ??
    '',
)
</script>

<template>
  <section class="cast" data-testid="cast" :data-enabled="cast.enabled">
    <!-- Off: what it is, what it sends, what it costs — then the switch. -->
    <div v-if="!cast.enabled" class="offer">
      <p>{{ t('cast.offer') }}</p>
      <p class="fine">
        {{ perChapter ? t('cast.offerPrice', { amount: perChapter }) : t('cast.offerNoPrice') }}
      </p>
      <button type="button" class="btn-gold" data-testid="cast-enable" @click="turnOn">
        {{ cast.entries.length > 0 ? t('cast.resume') : t('cast.enable') }}
      </button>
    </div>

    <WaitLine
      v-if="working !== null"
      data-testid="cast-working"
      :label="t('cast.working', { chapter: workingLabel })"
    />
    <AssistantTrouble v-if="failure" :failure="failure" data-testid="cast-error" @retry="catchUp" />

    <template v-if="cast.entries.length > 0">
      <input
        v-if="cast.entries.length > 6"
        v-model="search"
        type="search"
        class="search"
        data-testid="cast-search"
        :placeholder="t('cast.search')"
        :aria-label="t('cast.search')"
      />
      <ol class="people">
        <li v-for="person in people" :key="person.name" data-testid="cast-person">
          <strong class="name">{{ person.name }}</strong>
          <span v-if="person.aliases.length > 0" class="aliases">{{
            person.aliases.join(' · ')
          }}</span>
          <p v-if="person.role" class="role">{{ person.role }}</p>
          <button
            v-if="person.firstPosition"
            type="button"
            class="met"
            data-testid="cast-first-met"
            @click="emit('jump', person.firstPosition)"
          >
            {{ t('cast.firstMet', { chapter: person.firstLabel }) }}
          </button>
        </li>
      </ol>
    </template>
    <p v-else-if="cast.enabled && working === null" class="empty" data-testid="cast-empty">
      {{ t('cast.empty') }}
    </p>

    <div v-if="cast.enabled" class="footer">
      <button
        v-if="behind.length > 0 && working === null"
        type="button"
        class="catch-up"
        data-testid="cast-catch-up"
        @click="catchUp"
      >
        {{
          behindPrice
            ? t('cast.catchUp', {
                n: formatCount(behind.length, language.code),
                amount: behindPrice,
              })
            : t('cast.catchUpNoPrice', { n: formatCount(behind.length, language.code) })
        }}
      </button>
      <p class="fine">
        {{ t('cast.kept', { n: formatCount(cast.sections.length, language.code) }) }}
        <button type="button" class="link" data-testid="cast-disable" @click="turnOff">
          {{ t('cast.disable') }}
        </button>
      </p>
    </div>
  </section>
</template>

<style scoped>
.offer p {
  margin: 0 0 0.6rem;
}
.fine {
  font-size: 0.8rem;
  color: var(--text-faint);
}
.search {
  width: 100%;
  margin-bottom: 0.6rem;
}
.people {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.name {
  font-family: var(--font-serif);
  font-size: 1.02rem;
  font-weight: 600;
  color: var(--text);
}
.aliases {
  margin-inline-start: 0.5rem;
  font-size: 0.8rem;
  font-style: italic;
  color: var(--text-faint);
}
.role {
  margin: 0.15rem 0 0.2rem;
  color: var(--text-dim);
}
.met {
  padding: 0;
  border: none;
  font-size: 0.55rem;
  color: var(--gold-mid);
}
.empty {
  color: var(--text-dim);
}
.footer {
  margin-top: 0.9rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--hair-soft);
}
.catch-up {
  width: 100%;
  margin-bottom: 0.5rem;
  white-space: normal;
}
.link {
  padding: 0;
  border: none;
  font-size: inherit;
  letter-spacing: normal;
  text-transform: none;
  text-decoration: underline;
}
</style>
