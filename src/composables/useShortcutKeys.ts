/**
 * The keys that belong to the whole app (FEAT-02): "?" opens the sheet of
 * shortcuts anywhere, "/" finds a book on the shelf. The reader's own keys
 * live in ReaderView, which owns what they act on.
 */
import { onBeforeUnmount, onMounted } from 'vue'
import type { RouteRecordNameGeneric } from 'vue-router'
import { isTextEntryTarget } from '@/lib/keyboard'
import { shortcutFor } from '@/lib/shortcuts'
import { useTourStore } from '@/stores/tour'
import { useUiStore } from '@/stores/ui'

export function useShortcutKeys(routeName: () => RouteRecordNameGeneric | null): void {
  const ui = useUiStore()
  const tour = useTourStore()

  function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || tour.active || isTextEntryTarget(event.target)) return
    const name = routeName()
    // The landing page and the language question have no shortcuts at all.
    if (name === null || name === 'landing') return
    const place = name === 'library' ? 'library' : name === 'reader' ? 'reader' : null
    const action = shortcutFor(event, place)
    if (action === 'help') {
      event.preventDefault()
      ui.toggleOverlay('shortcuts')
    } else if (action === 'findOnShelf' && ui.overlay === null) {
      event.preventDefault()
      ui.toggleOverlay('shelf')
    }
  }

  onMounted(() => document.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
}
