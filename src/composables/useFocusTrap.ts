/**
 * Keep the keyboard inside a dialog while it is open.
 *
 * Every overlay said `aria-modal="true"` and none acted on it: opening
 * Settings left focus on the page behind, Tab walked out into the shelf, and
 * closing it dropped focus on the document. A keyboard or screen-reader user
 * could not tell where they were. This moves focus in on open, keeps Tab and
 * Shift+Tab going round inside (lib/focusCycle), and gives focus back to
 * whatever had it — usually the button that opened the dialog — on close.
 *
 * `outside` names controls that belong to the dialog without being inside it:
 * the overlays are closed by the nav button that turns into an ✕ (ADR-017),
 * which sits in the nav, and a trap without it would leave Escape as the only
 * way out.
 *
 * Traps stack: a dialog opened over another (the quiz sheet over the chat, a
 * picker over Settings) holds the keyboard until it closes.
 */
import { nextTick, onBeforeUnmount, onMounted, type Ref } from 'vue'
import { nextFocusIndex } from '@/lib/focusCycle'

const FOCUSABLE = [
  'a[href]',
  'summary',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

interface TrapOptions {
  /** A selector for what to focus first; the first control when absent. */
  initial?: string
  /** Controls outside the root that belong to the dialog (see above). */
  outside?: string
}

const stack: symbol[] = []

export function useFocusTrap(root: Ref<HTMLElement | null>, options: TrapOptions = {}): void {
  const id = Symbol('focus-trap')
  let returnTo: HTMLElement | null = null

  function controls(): HTMLElement[] {
    const element = root.value
    if (!element) return []
    const inside = [...element.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const extra = options.outside
      ? [...document.querySelectorAll<HTMLElement>(options.outside)]
      : []
    // Only what can actually be seen and reached. Inside a closed <details>
    // only its <summary> is: Chrome still reports boxes for the rest, and
    // focusing one of them fails without a word — Tab stood still (DES-17).
    return [...inside, ...extra].filter((control) => {
      if (control.getClientRects().length === 0) return false
      const closed = control.closest('details:not([open])')
      return !closed || (control.tagName === 'SUMMARY' && control.parentElement === closed)
    })
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || stack[stack.length - 1] !== id || !root.value) return
    const items = controls()
    const active = document.activeElement as HTMLElement | null
    const current = active ? items.indexOf(active) : -1
    // Always moved here, never left to the browser: the browser goes in page
    // order, and the nav's ✕ is earlier in the page than the dialog — Tab off
    // the dialog's last control went past the end of the document instead.
    event.preventDefault()
    const next = items[nextFocusIndex(items.length, current, event.shiftKey)]
    ;(next ?? root.value).focus({ preventScroll: true })
  }

  onMounted(() => {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    stack.push(id)
    document.addEventListener('keydown', onKeydown, true)
    void nextTick(() => {
      const element = root.value
      if (!element || element.contains(document.activeElement)) return
      const first =
        (options.initial ? element.querySelector<HTMLElement>(options.initial) : null) ??
        controls().find((control) => element.contains(control)) ??
        element
      first.focus({ preventScroll: true })
    })
  })

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown, true)
    const at = stack.indexOf(id)
    if (at !== -1) stack.splice(at, 1)
    // Back to where the reader was, if it is still there to go back to.
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true })
  })
}
