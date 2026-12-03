<script setup lang="ts">
/**
 * The type button in the reader's row and the menu it opens: the size in
 * steps and the choice of face. Split out of ReaderView (internal tidying,
 * 2026-12-02). It closes itself on a click elsewhere; Escape is the reader's
 * to order (popovers first, then focus mode), so it is closed from there.
 *
 * The button wears the row's `page-theme-btn` look, which ReaderView styles
 * for every button in its row, this one included.
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { shiftIntoView } from '@/lib/popover'
import { useI18n, type MessageKey } from '@/i18n'
import {
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  useUiStore,
  type ReaderFont,
} from '@/stores/ui'
import IconType from '@/components/icons/IconType.vue'

const { t } = useI18n()
const ui = useUiStore()

const READER_FONTS: readonly { id: ReaderFont; labelKey: MessageKey }[] = [
  { id: 'book', labelKey: 'reader.fontBook' },
  { id: 'serif', labelKey: 'reader.fontSerif' },
  { id: 'sans', labelKey: 'reader.fontSans' },
] as const

const open = ref(false)
const wrapRef = ref<HTMLDivElement | null>(null)
const menuRef = ref<HTMLDivElement | null>(null)
/** How far the menu has to slide to stay on screen. It hangs from its own
 *  button — a menu that opens somewhere else has to be hunted for — and moves
 *  only as far as the edge forces it. */
const shift = ref(0)

function toggle(): void {
  open.value = !open.value
  if (!open.value) return
  shift.value = 0
  void nextTick(() => {
    const box = menuRef.value?.getBoundingClientRect()
    if (box) shift.value = shiftIntoView(box, window.innerWidth)
  })
}

function close(): void {
  open.value = false
}

function onDocumentClick(event: MouseEvent): void {
  if (open.value && !wrapRef.value?.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('click', onDocumentClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))

defineExpose({ open, close })
</script>

<template>
  <div ref="wrapRef" class="type-wrap">
    <button
      type="button"
      class="page-theme-btn"
      data-testid="type-toggle"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-label="t('reader.type')"
      :title="t('reader.type')"
      @click="toggle"
    >
      <IconType class="type-icon" aria-hidden="true" />
    </button>
    <Transition name="pop-fade">
      <div
        v-if="open"
        ref="menuRef"
        class="type-menu"
        role="menu"
        :aria-label="t('reader.typeSettings')"
        :style="{ transform: `translateX(${shift}px)` }"
      >
        <div class="type-row">
          <span class="type-label">{{ t('reader.size') }}</span>
          <button
            type="button"
            class="type-step"
            data-testid="font-smaller"
            :aria-label="t('reader.smaller')"
            :disabled="ui.fontSize <= FONT_SIZE_MIN"
            @click="ui.adjustFontSize(-FONT_SIZE_STEP)"
          >
            A−
          </button>
          <span class="type-value" data-testid="font-size-label">{{ ui.fontSize }}%</span>
          <button
            type="button"
            class="type-step"
            data-testid="font-larger"
            :aria-label="t('reader.larger')"
            :disabled="ui.fontSize >= FONT_SIZE_MAX"
            @click="ui.adjustFontSize(FONT_SIZE_STEP)"
          >
            A+
          </button>
        </div>
        <div class="type-row">
          <span class="type-label">{{ t('reader.font') }}</span>
          <button
            v-for="font in READER_FONTS"
            :key="font.id"
            type="button"
            class="type-font"
            :class="{ active: ui.fontFamily === font.id }"
            :aria-pressed="ui.fontFamily === font.id"
            :data-testid="`font-${font.id}`"
            @click="ui.setFontFamily(font.id)"
          >
            {{ t(font.labelKey) }}
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.type-wrap {
  position: relative;
}
.type-icon {
  width: 16px;
  height: 16px;
  display: block;
}
.type-menu {
  position: absolute;
  top: calc(100% + 0.45rem);
  right: 0;
  z-index: 45;
  min-width: 13.5rem;
  /* Never wider than the screen it opens on; how far it then slides to stay
     inside that screen is measured when it opens (see toggle). */
  max-width: calc(100vw - 1rem);
  padding: 0.55rem 0.65rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  background: var(--bg-panel);
  border: 1px solid var(--hair);
  border-radius: 3px;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.4);
}
.type-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}
.type-label {
  width: 2.4rem;
  font-family: var(--font-mono);
  font-size: 0.56rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--text-faint);
}
/* `.type-menu` in front: these outweigh the row's rule for every button in
   it (`.reader-header button`, reaching in from ReaderView). */
.type-menu .type-step {
  font-family: var(--font-serif);
  font-size: 0.78rem;
  letter-spacing: 0;
  text-transform: none;
  padding: 0.2em 0.55em;
}
.type-value {
  min-width: 2.9rem;
  text-align: center;
  font-family: var(--font-mono);
  font-size: 0.62rem;
  letter-spacing: 0.08em;
  color: var(--text);
}
.type-menu .type-font {
  font-size: 0.58rem;
  padding: 0.4em 0.7em;
}
.type-menu .type-font.active {
  color: var(--gold);
  border-color: var(--gold-deep);
}
</style>
