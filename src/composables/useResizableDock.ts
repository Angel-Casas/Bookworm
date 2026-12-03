/**
 * The edge the book and the assistant share: dragged with a pointer (or a
 * finger — which the browser may take back mid-drag as a scroll), or moved
 * with the arrow keys, since the grip is a real control. The size lives in
 * the ui store, per dock. Moved out of ChatOverlay (ARC, §D).
 */
import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { useUiStore } from '@/stores/ui'

export function useResizableDock(root: Ref<HTMLElement | null>): {
  dragging: Ref<boolean>
  size: ComputedRef<number>
  onGripDown: (event: PointerEvent) => void
  onGripKey: (event: KeyboardEvent) => void
} {
  const ui = useUiStore()
  const dragging = ref(false)
  const size = computed(() => ui.chatSize[ui.chatDock])

  function onGripDown(event: PointerEvent): void {
    const stage = root.value?.parentElement
    if (!stage) return
    dragging.value = true
    ;(event.target as Element).setPointerCapture?.(event.pointerId)
    const box = stage.getBoundingClientRect()

    const move = (moveEvent: PointerEvent): void => {
      const percent =
        ui.chatDock === 'drawer'
          ? ((box.bottom - moveEvent.clientY) / box.height) * 100
          : ((box.right - moveEvent.clientX) / box.width) * 100
      ui.setChatSize(percent)
    }
    const up = (): void => {
      dragging.value = false
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      // A finger's drag can be TAKEN from us — the browser decides mid-gesture
      // that it was a scroll after all and sends pointercancel instead of
      // pointerup. Without this the panel stayed stuck in "dragging" for good.
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  /** The grip is a real control: arrows resize it without a mouse. */
  function onGripKey(event: KeyboardEvent): void {
    const grow = ui.chatDock === 'drawer' ? 'ArrowUp' : 'ArrowLeft'
    const shrink = ui.chatDock === 'drawer' ? 'ArrowDown' : 'ArrowRight'
    if (event.key !== grow && event.key !== shrink) return
    event.preventDefault()
    ui.setChatSize(size.value + (event.key === grow ? 4 : -4))
  }

  return { dragging, size, onGripDown, onGripKey }
}
