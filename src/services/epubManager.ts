/**
 * epub.js's page manager, without the window listeners it forgets (PERF-01).
 *
 * epub.js 0.3.93's DefaultViewManager leaves two listeners on `window` when
 * it is destroyed, each holding the manager — and through it the stage, the
 * reader's container and everything the reader had on screen. Every book
 * opened stayed in memory until the tab closed: about 200 DOM nodes and 20
 * listeners a visit (a heap snapshot showed the path: Window → listener →
 * bound manager → stage → `.epub-container`).
 *
 *   'unload'             registered as an anonymous bound function, so it
 *                        can never be removed. Destroying the manager as the
 *                        page goes away does nothing useful, and Chromium is
 *                        retiring `unload` (it logs a violation for it) —
 *                        so it is simply not registered.
 *   'orientationchange'  registered by the stage, and "removed" as
 *                        'orientationChange' — a capital C, a different event
 *                        name — so it never is. Removed here, correctly.
 *
 * epub.js takes a manager class in `renderTo({ manager })`, so this is a
 * subclass of its own default manager: no deep import, no patched library.
 */

interface ManagerInternals {
  settings: { fullsize?: boolean }
  container: HTMLElement
  onScroll: (event: Event) => void
  _onScroll?: (event: Event) => void
  stage?: { orientationChangeFunc?: EventListener }
}

type ManagerClass = new (...args: never[]) => { destroy(): void }

interface EpubFactory {
  Rendition: { prototype: { requireManager: (name: string) => ManagerClass } }
}

const made = new WeakMap<object, ManagerClass>()

/** The default manager, as epub.js has it, minus the `unload` listener. */
export function managerWithoutUnload(ePub: EpubFactory): ManagerClass {
  const known = made.get(ePub)
  if (known) return known
  const Base = ePub.Rendition.prototype.requireManager('default')
  class Manager extends Base {
    addEventListeners(): void {
      const self = this as unknown as ManagerInternals
      const scroller: EventTarget = self.settings.fullsize ? window : self.container
      self._onScroll = self.onScroll.bind(self)
      scroller.addEventListener('scroll', self._onScroll)
    }

    destroy(): void {
      const listener = (this as unknown as ManagerInternals).stage?.orientationChangeFunc
      super.destroy()
      if (listener) window.removeEventListener('orientationchange', listener)
    }
  }
  made.set(ePub, Manager)
  return Manager
}
