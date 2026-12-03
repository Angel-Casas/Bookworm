<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { GITHUB_REPO_URL } from '@/config'
import OverlayShell from './OverlayShell.vue'
import { useI18n } from '@/i18n'
import { useDiagnosticReport } from '@/composables/useDiagnosticReport'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const ui = useUiStore()

/**
 * The problem report (LAUNCH-05): what Bookworm can say about itself that a
 * bug report needs, shown in full before it is copied, and carried into the
 * bug form when the reader opens it from here. Never the key, a title or a
 * word of a book.
 */
const { report, refresh } = useDiagnosticReport()
onMounted(() => void refresh())
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
async function copyReport(): Promise<void> {
  // Exactly what is on screen: refreshed when the panel opened, not again here.
  const text = report.value || (await refresh())
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    if (copiedTimer !== null) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1600)
  } catch {
    // No clipboard (an insecure origin, a refusal): the report is on screen to select.
  }
}
onBeforeUnmount(() => {
  if (copiedTimer !== null) clearTimeout(copiedTimer)
})

const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`

// Each opens the matching form in .github/ISSUE_TEMPLATE, which carries its
// own label — so the questions a report needs (browser, screen, format) are
// asked up front instead of in the first reply.
const CHANNELS = computed(
  () =>
    [
      {
        labelKey: 'support.bugLabel',
        descKey: 'support.bugDesc',
        // The report goes into the form's own "Diagnostics" field, for the
        // reader to see — and delete — before anything is posted.
        href: `${GITHUB_REPO_URL}/issues/new?template=bug.yml${
          report.value ? `&diagnostics=${encodeURIComponent(report.value)}` : ''
        }`,
      },
      {
        labelKey: 'support.questionLabel',
        descKey: 'support.questionDesc',
        href: `${GITHUB_REPO_URL}/issues/new?template=question.yml`,
      },
      {
        labelKey: 'support.featureLabel',
        descKey: 'support.featureDesc',
        href: `${GITHUB_REPO_URL}/issues/new?template=feature.yml`,
      },
    ] as const,
)
</script>

<template>
  <OverlayShell :title="t('overlay.support')" @close="emit('close')">
    <p class="lead">{{ t('support.lead') }}</p>
    <ul class="channels">
      <li v-for="channel in CHANNELS" :key="channel.labelKey">
        <a class="channel" :href="channel.href" target="_blank" rel="noopener">
          <span class="channel-label">{{ t(channel.labelKey) }}</span>
          <span class="channel-desc">{{ t(channel.descKey) }}</span>
          <span class="channel-arrow" aria-hidden="true">→</span>
        </a>
      </li>
    </ul>
    <section class="report" data-testid="diagnostics">
      <p class="report-hint">{{ t('support.reportHint') }}</p>
      <details class="report-show">
        <summary>{{ t('support.reportShow') }}</summary>
        <pre class="report-text" data-testid="diagnostics-text">{{ report }}</pre>
      </details>
      <button type="button" data-testid="diagnostics-copy" @click="copyReport">
        <span aria-live="polite">{{
          copied ? t('support.reportCopied') : t('support.reportCopy')
        }}</span>
      </button>
    </section>
    <p class="links">
      <button
        type="button"
        class="link"
        data-testid="support-privacy"
        @click="ui.toggleOverlay('privacy')"
      >
        {{ t('privacy.title') }}
      </button>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        class="link"
        data-testid="support-shortcuts"
        @click="ui.toggleOverlay('shortcuts')"
      >
        {{ t('shortcuts.title') }}
      </button>
      <span aria-hidden="true">·</span>
      <a
        class="link"
        :href="NOTICES_URL"
        target="_blank"
        rel="noopener"
        data-testid="support-licences"
        >{{ t('support.licences') }}</a
      >
      <span aria-hidden="true">·</span>
      <a
        class="link"
        :href="`${GITHUB_REPO_URL}/blob/main/CHANGELOG.md`"
        target="_blank"
        rel="noopener"
        data-testid="support-changelog"
        >{{ t('support.whatsNew') }}</a
      >
    </p>
    <p class="fine">{{ t('support.fine') }}</p>
  </OverlayShell>
</template>

<style scoped>
.lead {
  margin: 0 0 1.1rem;
  color: var(--text-dim);
  font-size: 0.9rem;
  text-align: center;
}
.channels {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.channel {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-areas:
    'label arrow'
    'desc arrow';
  gap: 0.1rem 0.8rem;
  align-items: center;
  padding: 0.75rem 1rem;
  border: 1px solid var(--hair-soft);
  border-radius: 2px;
  text-decoration: none;
  transition:
    border-color 0.22s ease,
    background 0.22s ease;
}
.channel:hover {
  border-color: var(--hair);
  background: var(--bg-raise);
}
.channel-label {
  grid-area: label;
  font-family: var(--font-mono);
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--gold);
}
.channel-desc {
  grid-area: desc;
  font-size: 0.84rem;
  color: var(--text-dim);
}
.channel-arrow {
  grid-area: arrow;
  color: var(--gold);
  font-size: 1rem;
}
.report {
  margin-top: 1.2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--hair-soft);
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}
.report-hint {
  margin: 0;
  font-size: 0.82rem;
  color: var(--text-dim);
}
.report-show summary {
  cursor: pointer;
  font-size: 0.8rem;
  color: var(--gold);
}
.report-text {
  margin: 0.5rem 0 0;
  max-height: 12rem;
  overflow: auto;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--hair-soft);
  background: var(--bg-raise);
  font-family: var(--font-mono);
  font-size: 0.66rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--text-dim);
}
.links {
  margin: 1rem 0 0;
  display: flex;
  justify-content: center;
  gap: 0.6rem;
  color: var(--text-faint);
  font-size: 0.84rem;
}
.link {
  border: 0;
  padding: 0;
  background: none;
  font-family: var(--font-serif);
  font-size: 0.84rem;
  letter-spacing: 0;
  text-transform: none;
  color: var(--gold);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.fine {
  margin: 1.2rem 0 0;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.58rem;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--text-faint);
}
</style>
