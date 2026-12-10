<script setup lang="ts">
/**
 * The pen case, while drawing on a PDF page (ADR-054): five pens, three
 * nibs, the eraser, undo and redo, and Done. It floats over the top of the
 * page rather than joining the reader's row: drawing is a mode you are in
 * for a while, and its tools belong where the pen is.
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { INK_PENS, INK_WIDTHS, type InkWhere, type InkWidthId } from '@/lib/ink'
import { isTextEntryTarget } from '@/lib/keyboard'
import { useInkStore } from '@/stores/ink'
import { useI18n } from '@/i18n'

const props = defineProps<{
  where: InkWhere
  /** On an ink card: part of the sheet, not floating over a page, and no
   *  Done — the sheet's own buttons end it. */
  inline?: boolean
}>()

const ink = useInkStore()
const { t } = useI18n()

const WIDTHS = Object.keys(INK_WIDTHS) as InkWidthId[]
const NIB_LABEL: Record<InkWidthId, 'ink.fine' | 'ink.medium' | 'ink.bold'> = {
  fine: 'ink.fine',
  medium: 'ink.medium',
  bold: 'ink.bold',
}
/** How big each nib's dot is drawn in the toolbar, in px. */
const NIB_DOT: Record<InkWidthId, number> = { fine: 4, medium: 7, bold: 11 }

function onKeydown(event: KeyboardEvent): void {
  if ((!ink.drawing && !props.inline) || isTextEntryTarget(event.target)) return
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
  event.preventDefault()
  if (event.shiftKey) void ink.redo(props.where)
  else void ink.undo(props.where)
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div
    class="ink-toolbar"
    :class="{ inline }"
    role="toolbar"
    data-testid="ink-toolbar"
    :aria-label="t('ink.tools')"
  >
    <button
      v-for="pen in INK_PENS"
      :key="pen.id"
      type="button"
      class="pen"
      :class="{ current: ink.tool === 'pen' && ink.pen === pen.hex }"
      :data-pen="pen.id"
      :aria-pressed="ink.tool === 'pen' && ink.pen === pen.hex"
      :aria-label="t('ink.penIn', { colour: t(pen.nameKey).toLowerCase() })"
      :title="t(pen.nameKey)"
      @click="ink.setPen(pen.hex)"
    >
      <i :style="{ background: pen.hex }" aria-hidden="true"></i>
    </button>
    <span class="sep" aria-hidden="true"></span>
    <button
      v-for="id in WIDTHS"
      :key="id"
      type="button"
      class="nib"
      :class="{ current: ink.widthId === id }"
      :data-nib="id"
      :aria-pressed="ink.widthId === id"
      :aria-label="t(NIB_LABEL[id])"
      :title="t(NIB_LABEL[id])"
      @click="ink.setWidth(id)"
    >
      <i :style="{ width: `${NIB_DOT[id]}px`, height: `${NIB_DOT[id]}px` }" aria-hidden="true"></i>
    </button>
    <span class="sep" aria-hidden="true"></span>
    <button
      type="button"
      class="tool"
      data-testid="ink-eraser"
      :class="{ current: ink.tool === 'eraser' }"
      :aria-pressed="ink.tool === 'eraser'"
      :aria-label="t('ink.eraser')"
      :title="t('ink.eraser')"
      @click="ink.tool = ink.tool === 'eraser' ? 'pen' : 'eraser'"
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">
          <path d="M14.5 4.5l5 5-8.5 8.5H6.5l-2-2a1.4 1.4 0 010-2z" />
          <path d="M9.5 9.5l5 5M11 18h8.5" />
        </g>
      </svg>
    </button>
    <button
      type="button"
      class="tool"
      data-testid="ink-undo"
      :disabled="!ink.canUndo(where)"
      :aria-label="t('ink.undo')"
      :title="t('ink.undo')"
      @click="ink.undo(where)"
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 7L4.5 11.5 9 16" />
          <path d="M4.5 11.5H14a5.5 5.5 0 010 11h-2" />
        </g>
      </svg>
    </button>
    <button
      type="button"
      class="tool"
      data-testid="ink-redo"
      :disabled="!ink.canRedo(where)"
      :aria-label="t('ink.redo')"
      :title="t('ink.redo')"
      @click="ink.redo(where)"
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 7l4.5 4.5L15 16" />
          <path d="M19.5 11.5H10a5.5 5.5 0 000 11h2" />
        </g>
      </svg>
    </button>
    <button
      v-if="!inline"
      type="button"
      class="done"
      data-testid="ink-done"
      @click="ink.stopDrawing()"
    >
      {{ t('ink.done') }}
    </button>
  </div>
</template>

<style scoped>
.ink-toolbar {
  position: absolute;
  top: 0.5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 0.2rem;
  max-width: calc(100% - 1rem);
  overflow-x: auto;
  padding: 0.3rem 0.4rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 999px;
  box-shadow: var(--shadow);
}
.ink-toolbar button {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border-radius: 50%;
  border: 1px solid transparent;
  letter-spacing: 0;
}
.ink-toolbar button.current {
  border-color: var(--gold);
}
.ink-toolbar.inline {
  position: static;
  transform: none;
  max-width: 100%;
  align-self: flex-start;
  box-shadow: none;
  flex-wrap: wrap;
  border-radius: 12px;
}
.pen i {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  /* A pale ring, so graphite still reads as a colour on the dark case. */
  box-shadow: 0 0 0 1.5px var(--text-faint);
}
.nib i {
  border-radius: 50%;
  background: currentColor;
}
.tool svg {
  width: 18px;
  height: 18px;
}
.ink-toolbar .done {
  width: auto;
  padding: 0 0.8rem;
  border-radius: 999px;
  border-color: var(--hair);
  color: var(--gold);
}
.sep {
  width: 1px;
  height: 1.2rem;
  margin: 0 0.15rem;
  background: var(--hair);
  flex-shrink: 0;
}
/* A finger's worth on touch screens (ADR-051). */
@media (pointer: coarse) {
  .ink-toolbar button {
    width: 44px;
    height: 44px;
  }
}
</style>
