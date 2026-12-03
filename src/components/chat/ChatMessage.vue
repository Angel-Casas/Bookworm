<script setup lang="ts">
/**
 * One turn of the conversation.
 *
 * An assistant answer is rendered as markdown (the model writes in it, and a
 * `<p>` of raw asterisks was the panel's worst quality problem) and its
 * citations become buttons that turn the book. The renderer escapes its input
 * before adding any tag of its own, so `v-html` here is fed only markup this
 * app produced — see src/lib/markdown.ts.
 */
import { computed, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { parseCitations, type CitationSource } from '@/lib/citation'
import { escapeHtml, renderMarkdown } from '@/lib/markdown'
import { hasMaths, splitMaths } from '@/lib/maths'
import { loadMaths, mathsRenderer, type TexRenderer } from '@/services/maths'
import WaitLine from '@/components/ui/WaitLine.vue'
import IconNote from '@/components/icons/IconNote.vue'
import { useI18n } from '@/i18n'

const { t } = useI18n()

const props = defineProps<{
  role: 'user' | 'assistant'
  content: string
  referenceLabels?: readonly string[]
  /** Labels the answer may cite, with where each one lives in the book. */
  sources?: readonly CitationSource[]
  /** True while this answer is still arriving. */
  streaming?: boolean
  kept?: boolean
  /** Cut off by a dropped connection; what arrived is shown, and marked. */
  interrupted?: boolean
  /**
   * For a question asked with one of the openings: the button's words, shown
   * instead of the instruction the model was actually given.
   */
  display?: string
  /** On an answer: "$0.0018 · gpt-4o-mini", what it cost and who answered (FEAT-04). */
  costLabel?: string
}>()

const emit = defineEmits<{
  jump: [position: string, quote?: string | null, claim?: string | null]
  keep: []
  copy: []
}>()

/**
 * The answer as one piece of markup, citations included.
 *
 * Rendering the prose runs between citations SEPARATELY looks equivalent and
 * isn't, twice over: markdown is a block language, so "…threshold [Chapter 4].
 * The second…" becomes three fragments and the orphaned full stop turns into a
 * paragraph of its own; and slicing the rendered HTML at a citation cuts
 * through the middle of a `<p>`, leaving both halves unbalanced.
 *
 * So the citation travels through the renderer as a placeholder — private-use
 * code points, which cannot occur in a book and which the renderer treats as
 * ordinary text — and is swapped for a button afterwards. Everything in that
 * button is either a fixed string or escaped by us; the label is the reader's
 * own book, escaped like any other text.
 */
const OPEN = '\uE000'
const CLOSE = '\uE001'
/** Maths travels the same way, under its own pair (lib/maths, services/maths). */
const MATHS_OPEN = '\uE002'
const MATHS_CLOSE = '\uE003'
const MATHS_MARK = new RegExp(`${MATHS_OPEN}\\d+${MATHS_CLOSE}`, 'g')

/** KaTeX, once an answer with maths has asked for it; until then, the TeX as code. */
const renderTex = shallowRef<TexRenderer | null>(mathsRenderer())
watchEffect(() => {
  if (renderTex.value || props.role !== 'assistant' || !hasMaths(props.content)) return
  loadMaths()
    .then((render) => {
      renderTex.value = render
    })
    .catch(() => {
      // Offline before the precache finished: the TeX stays readable as code.
    })
})

const html = computed(() => {
  if (props.role !== 'assistant') return ''
  const formulas = splitMaths(props.content)
  const maths = formulas.flatMap((part) => (part.kind === 'maths' ? [part] : []))
  let mathsIndex = -1
  const prose = formulas
    .map((part) =>
      part.kind === 'maths' ? `${MATHS_OPEN}${(mathsIndex += 1)}${MATHS_CLOSE}` : part.text,
    )
    .join('')
  const split = parseCitations(prose, props.sources ?? [])
  const citations = split.filter((part) => part.kind === 'citation')
  let index = -1
  const rendered = renderMarkdown(
    split
      .map((part) => (part.kind === 'citation' ? `${OPEN}${(index += 1)}${CLOSE}` : part.text))
      .join(''),
  )
  const render = renderTex.value
  return rendered
    .replace(new RegExp(`${MATHS_OPEN}(\\d+)${MATHS_CLOSE}`, 'g'), (_match, digits: string) => {
      const part = maths[Number(digits)]
      if (!part) return ''
      if (!render) return `<code class="tex">${escapeHtml(part.source)}</code>`
      return `<span class="maths${part.display ? ' display' : ''}" data-testid="maths">${render(
        part.tex,
        part.display,
      )}</span>`
    })
    .replace(new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g'), (_match, digits: string) => {
      const citation = citations[Number(digits)]
      if (!citation) return ''
      const label = escapeHtml(citation.text)
      const quote = citation.quote ? ` data-quote="${escapeHtml(citation.quote)}"` : ''
      // The claim is looked for in the page: a formula's placeholder is no help there.
      const claimText = citation.claim?.replace(MATHS_MARK, ' ').trim()
      const claim = claimText ? ` data-claim="${escapeHtml(claimText)}"` : ''
      return `<button type="button" class="cite" data-testid="citation" data-cite="${escapeHtml(
        citation.position ?? '',
      )}"${quote}${claim} title="${escapeHtml(t('message.goTo', { label }))}">${label}</button>`
    })
})

/**
 * The rendered answer, one string per top-level block. Re-rendering the whole
 * answer per chunk replaced every element each time, so nothing could fade in
 * once; split, only the newest block is new.
 */
const blocks = computed<string[]>(() => {
  if (!html.value) return []
  const template = document.createElement('template')
  template.innerHTML = html.value
  const out: string[] = []
  for (const node of template.content.childNodes) {
    if (node.nodeType === Node.ELEMENT_NODE) out.push((node as Element).outerHTML)
    else if (node.textContent && node.textContent.trim().length > 0) {
      // Loose inline text joins the block before it, as it sat there —
      // escaped again, since reading it back decoded it.
      const text = node.textContent.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
      if (out.length > 0) out[out.length - 1] += text
      else out.push(text)
    }
  }
  return out
})

/**
 * "Copied", for a moment. Copying is silent otherwise — the button looked as
 * if nothing had happened, and readers pressed it again to be sure.
 */
const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null
function onCopy(): void {
  emit('copy')
  copied.value = true
  if (copiedTimer !== null) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
    copiedTimer = null
  }, 1200)
}
onBeforeUnmount(() => {
  if (copiedTimer !== null) clearTimeout(copiedTimer)
})

/**
 * The moment an answer finishes, its citations pulse once (DES-20) — they
 * are the part of it you can press, and they arrived mid-sentence while the
 * eye was on the words. Only on finishing: an answer reloaded from the
 * conversation's history is already settled and stays still.
 */
const settling = ref(false)
let settleTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => props.streaming,
  (now, was) => {
    if (!was || now) return
    settling.value = true
    if (settleTimer !== null) clearTimeout(settleTimer)
    settleTimer = setTimeout(() => {
      settling.value = false
      settleTimer = null
    }, 800)
  },
)
onBeforeUnmount(() => {
  if (settleTimer !== null) clearTimeout(settleTimer)
})

/** Citations are markup, so their clicks are caught on the way out. */
function onAnswerClick(event: MouseEvent): void {
  const target = (event.target as Element | null)?.closest('[data-cite]')
  const position = target?.getAttribute('data-cite')
  if (position) {
    emit('jump', position, target?.getAttribute('data-quote'), target?.getAttribute('data-claim'))
  }
}
</script>

<template>
  <div class="message" :class="role" :data-role="role">
    <div class="turn-head">
      <span class="who">{{ role === 'user' ? t('message.you') : 'Bookworm' }}</span>
      <span
        v-if="referenceLabels && referenceLabels.length > 0"
        class="sent"
        data-testid="sent-context"
      >
        {{ referenceLabels.join(' · ') }}
      </span>
      <span
        v-if="role === 'assistant' && costLabel && !streaming"
        class="turn-cost"
        data-testid="answer-cost"
        >{{ costLabel }}</span
      >
      <div v-if="role === 'assistant' && !streaming && content.length > 0" class="turn-actions">
        <button
          type="button"
          class="turn-action"
          :class="{ kept: copied }"
          :title="t('message.copyTitle')"
          data-testid="copy-answer"
          @click="onCopy"
        >
          <!-- The two pages become a tick for a moment: copied (DES-19). -->
          <svg class="copy-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <g v-if="!copied" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round">
              <rect x="3.6" y="3.6" width="6.4" height="6.9" rx="0.8" />
              <path d="M2 8.2V2.6c0-.5.4-.9.9-.9h4.6" stroke-linecap="round" />
            </g>
            <path
              v-else
              class="tick"
              d="M2.4 6.4 4.9 8.8 9.6 3.4"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span aria-live="polite">{{ copied ? t('message.copied') : t('message.copy') }}</span>
        </button>
        <button
          type="button"
          class="turn-action"
          :class="{ kept }"
          :title="kept ? t('message.kept') : t('message.keep')"
          data-testid="keep-answer"
          @click="emit('keep')"
        >
          <IconNote v-if="!kept" class="keep-icon" aria-hidden="true" />
          <!-- Kept: a quill's tick drawn in, 180 ms (DES-19). -->
          <svg v-else class="keep-icon" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              class="tick"
              d="M2.4 6.4 4.9 8.8 9.6 3.4"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {{ kept ? t('message.keptShort') : t('message.keepShort') }}
        </button>
      </div>
    </div>

    <p v-if="role === 'user' && display" class="said from-opening" data-testid="said-opening">
      {{ display }}
    </p>
    <p v-else-if="role === 'user'" class="said">{{ content }}</p>

    <div
      v-else
      class="answer"
      :class="{ settling, live: streaming }"
      data-testid="answer"
      @click="onAnswerClick"
    >
      <!-- One box per paragraph, list or quotation, keyed by its place: a
           paragraph that arrives mounts once and fades in (DES-20), and the
           one still being written only has its words replaced. -->
      <div class="prose">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-for="(block, i) in blocks" :key="i" class="block" v-html="block"></div>
      </div>
      <!-- Before the first word: the app's one way of waiting (WaitLine).
           Once words arrive, they are the sign, with the cursor at their end. -->
      <WaitLine
        v-if="streaming && blocks.length === 0"
        data-testid="answer-waiting"
        :label="t('message.answering')"
      />
      <template v-else-if="streaming">
        <span class="cursor" aria-hidden="true"></span>
        <span class="sr-only">{{ t('message.answering') }}</span>
      </template>
      <p v-if="interrupted && !streaming" class="interrupted" data-testid="answer-interrupted">
        {{ t('message.interrupted') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
/* A turn arriving. A CSS animation rather than a <Transition>: it should play
   once, when the element is created, and NOT replay while the answer streams
   in under it (see LESSONS on interrupted enter lifecycles). */
@keyframes turn-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}
.message {
  animation: turn-in 0.26s var(--ease-wipe) both;
  padding: 0.55rem 0 0.75rem;
  border-bottom: 1px solid var(--hair-soft);
}
.message:last-child {
  border-bottom: none;
}
.turn-head {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  margin-bottom: 0.2rem;
}
.who {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--text-faint);
  flex-shrink: 0;
}
.assistant .who {
  color: var(--gold);
}
.sent {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.1em;
  color: var(--text-faint);
  opacity: 0.7;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Actions stay out of the way until the turn is hovered or focused within. */
.turn-actions {
  margin-inline-start: auto;
  display: flex;
  gap: 0.3rem;
  opacity: 0;
  transition: opacity 0.18s ease;
}
.message:hover .turn-actions,
.message:focus-within .turn-actions {
  opacity: 1;
}
/* A finger cannot hover: on a touch screen the actions are simply there. */
@media (hover: none) {
  .turn-actions {
    opacity: 1;
  }
}
.turn-cost {
  font-family: var(--font-mono);
  font-size: 0.55rem;
  letter-spacing: 0.08em;
  color: var(--text-faint);
  white-space: nowrap;
}
.copy-icon {
  width: 11px;
  height: 11px;
}
/* The tick draws itself in, the way a pen would make it. */
.tick {
  stroke-dasharray: 12;
  stroke-dashoffset: 12;
  animation: tick-draw 180ms var(--ease-wipe) forwards;
}
@keyframes tick-draw {
  to {
    stroke-dashoffset: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tick {
    animation: none;
    stroke-dashoffset: 0;
  }
}
.turn-action {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3em 0.6em;
  font-size: 0.55rem;
  border-color: transparent;
  color: var(--text-faint);
}
.turn-action:hover:not(:disabled) {
  border-color: var(--hair-soft);
}
.turn-action.kept {
  color: var(--gold);
  opacity: 1;
}
.keep-icon {
  width: 11px;
  height: 11px;
}
.said {
  margin: 0;
  font-size: 0.95rem;
  color: var(--text-dim);
  white-space: pre-wrap;
}

/* ————— the answer ————— */
.answer {
  font-size: 0.95rem;
  line-height: 1.6;
  color: var(--text);
}
.prose {
  display: contents;
}
/* A paragraph arriving while the answer streams fades in (DES-20): 120 ms,
   once — the one still being written keeps its box, so it does not flicker. */
.answer.live .block {
  animation: block-in 120ms ease-out;
}
@keyframes block-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .answer.live .block {
    animation: none;
  }
}
.answer :deep(p) {
  margin: 0 0 0.6rem;
}
.answer :deep(p:last-child) {
  margin-bottom: 0;
}
.answer :deep(h3),
.answer :deep(h4),
.answer :deep(h5),
.answer :deep(h6) {
  font-family: var(--font-display, 'Cinzel', serif);
  font-weight: 500;
  font-size: 0.92rem;
  letter-spacing: 0.02em;
  color: var(--gold);
  margin: 0.9rem 0 0.35rem;
}
.answer :deep(ul),
.answer :deep(ol) {
  margin: 0 0 0.6rem;
  padding-inline-start: 1.15rem;
}
.answer :deep(li) {
  margin-bottom: 0.2rem;
}
.answer :deep(li::marker) {
  color: var(--gold-deep);
}
/* A quoted passage is the book's own voice: set it apart from the model's
   the way books set off a long quotation — indented on both sides, in
   italic, a touch smaller. Indentation is the mark; no rule beside it. */
.answer :deep(blockquote) {
  margin: 0.7rem 1.6rem;
  padding: 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 0.97em;
  color: var(--text);
}
.answer :deep(blockquote p) {
  margin: 0 0 0.3rem;
}
.answer :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.85em;
  background: rgba(209, 146, 30, 0.08);
  padding: 0.1em 0.35em;
  border-radius: 2px;
}
.answer :deep(pre) {
  margin: 0 0 0.6rem;
  padding: 0.6rem 0.8rem;
  overflow-x: auto;
  border: 1px solid var(--hair-soft);
  border-radius: 3px;
  background: var(--bg-raise);
}
.answer :deep(pre code) {
  background: none;
  padding: 0;
}
/* Maths (lib/maths): KaTeX's own sizes, the answer's colour. A displayed
   equation wider than the panel scrolls on its own rather than the panel. */
.answer :deep(.maths .katex) {
  font-size: 1.08em;
  color: var(--text);
}
.answer :deep(.maths.display) {
  display: block;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0.1rem 0;
}
.answer :deep(.maths.display .katex-display) {
  margin: 0.5rem 0;
}
.answer :deep(.katex-error) {
  color: var(--text-dim) !important;
}
.answer :deep(hr) {
  border: none;
  border-top: 1px solid var(--hair-soft);
  margin: 0.8rem 0;
}
.answer :deep(strong) {
  color: var(--text);
  font-weight: 600;
}

/* ————— citations: a door back into the book —————
   Rendered inside the answer's markup, so reached through :deep(). */
.answer :deep(.cite) {
  display: inline;
  padding: 0.05em 0.4em;
  margin: 0 0.1em;
  font-family: var(--font-mono);
  font-size: 0.62em;
  letter-spacing: 0.08em;
  text-transform: none;
  vertical-align: 0.08em;
  color: var(--gold-mid);
  border: 1px solid var(--hair-soft);
  border-radius: 2px;
  background: none;
}
.answer.settling :deep(.cite) {
  animation: cite-pulse 300ms ease-out 2 alternate;
}
@keyframes cite-pulse {
  to {
    background: color-mix(in srgb, var(--gold) 28%, transparent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--gold) 18%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .answer.settling :deep(.cite) {
    animation: none;
  }
}
.answer :deep(.cite:hover) {
  color: var(--gold-ink);
  background: var(--gold);
  border-color: var(--gold);
}

/* The answer is still arriving. */
.cursor {
  display: inline-block;
  width: 0.45em;
  height: 1em;
  vertical-align: -0.15em;
  margin-inline-start: 0.15em;
  background: var(--gold);
  animation: blink 1.05s steps(2, start) infinite;
}
@keyframes blink {
  to {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cursor {
    animation: none;
    opacity: 0.6;
  }
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
/* Where the answer broke off: a dashed rule across, like the line to cut
   along — the text above it is all that arrived. */
.interrupted {
  margin: 0.6rem 0 0;
  padding-block-start: 0.45rem;
  border-block-start: 1px dashed var(--hair);
  font-style: italic;
  font-size: 0.85rem;
  color: var(--text-dim);
}
.from-opening {
  font-style: italic;
}
</style>
