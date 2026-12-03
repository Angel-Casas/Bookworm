<script setup lang="ts">
/**
 * The "?" sheet (FEAT-02): every key Bookworm answers to, drawn from the
 * same table that routes them (lib/shortcuts), reader keys first.
 */
import OverlayShell from './OverlayShell.vue'
import { useI18n, type MessageKey } from '@/i18n'
import { shortcutSections, type ShortcutAction, type ShortcutPlace } from '@/lib/shortcuts'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()

const sections = shortcutSections()

const PLACE: Record<ShortcutPlace, MessageKey> = {
  reader: 'shortcuts.inBook',
  library: 'shortcuts.onShelf',
  everywhere: 'shortcuts.everywhere',
}
const ACTION: Record<ShortcutAction, MessageKey> = {
  help: 'shortcuts.help',
  close: 'shortcuts.close',
  findOnShelf: 'shortcuts.findOnShelf',
  pageTurn: 'shortcuts.pageTurn',
  searchBook: 'shortcuts.searchBook',
  assistant: 'shortcuts.assistant',
  bookmark: 'shortcuts.bookmark',
  notes: 'shortcuts.notes',
  focus: 'shortcuts.focus',
  readAloud: 'shortcuts.readAloud',
}
</script>

<template>
  <OverlayShell :title="t('shortcuts.title')" @close="emit('close')">
    <div class="shortcuts" data-testid="shortcuts">
      <section v-for="section in sections" :key="section.place">
        <h3>{{ t(PLACE[section.place]) }}</h3>
        <dl>
          <div
            v-for="shortcut in section.shortcuts"
            :key="shortcut.action"
            class="row"
            :data-action="shortcut.action"
          >
            <dt>
              <kbd v-for="key in shortcut.keys" :key="key" dir="ltr">{{ key }}</kbd>
            </dt>
            <dd>{{ t(ACTION[shortcut.action]) }}</dd>
          </div>
        </dl>
      </section>
      <p class="fine">{{ t('shortcuts.fine') }}</p>
    </div>
  </OverlayShell>
</template>

<style scoped>
.shortcuts h3 {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-faint);
  margin: 1.1rem 0 0.4rem;
}
.shortcuts section:first-child h3 {
  margin-top: 0;
}
dl {
  margin: 0;
}
.row {
  display: grid;
  grid-template-columns: 5.5rem 1fr;
  align-items: baseline;
  gap: 0.75rem;
  padding: 0.35rem 0;
  border-bottom: 1px solid var(--hair-soft);
}
dt {
  display: flex;
  gap: 0.25rem;
}
dd {
  margin: 0;
}
kbd {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  min-width: 1.6rem;
  text-align: center;
  padding: 0.1rem 0.4rem;
  border: 1px solid var(--gold-mid);
  border-bottom-width: 2px;
  border-radius: 4px;
  color: var(--text);
}
.fine {
  margin-top: 1rem;
  font-size: 0.8rem;
  color: var(--text-faint);
}
</style>
