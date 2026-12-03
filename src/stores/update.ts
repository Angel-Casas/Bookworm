/**
 * Whether a newer Bookworm is waiting, and the means to take it.
 *
 * The store holds one flag and one action, so the notice that shows it can stay
 * a piece of markup with no idea what a service worker is.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { watchForUpdate, type ApplyUpdate } from '@/services/pwa'
import { fetchChangelog } from '@/services/changelog'
import { parseChangelog, whatsNew } from '@/lib/changelog'

export const useUpdateStore = defineStore('update', () => {
  /** A new version is installed and waiting for permission to take over. */
  const waiting = ref(false)
  /** Set while the page is being handed over, so the button cannot be pressed
   *  twice into two reloads. */
  const applying = ref(false)
  /** True once the reader has waved it away for this visit. It is not written
   *  to storage: the update is still waiting, and the next launch should say
   *  so again rather than quietly running old code forever. */
  const dismissed = ref(false)
  /** What the waiting version brings, from its changelog; empty when it
   *  could not be read or says nothing new. */
  const news = ref<{ version: string; items: string[] } | null>(null)

  let apply: ApplyUpdate = null

  async function watch(): Promise<void> {
    apply = await watchForUpdate({
      onWaiting: () => {
        waiting.value = true
        void readNews()
      },
    })
  }

  async function take(): Promise<void> {
    if (apply === null || applying.value) return
    applying.value = true
    try {
      await apply()
    } catch {
      // The reload did not happen; leave the notice up rather than pretending.
      applying.value = false
    }
  }

  async function readNews(): Promise<void> {
    const text = await fetchChangelog()
    news.value = text ? whatsNew(parseChangelog(text), __APP_VERSION__) : null
  }

  function dismiss(): void {
    dismissed.value = true
  }

  return { waiting, applying, dismissed, news, watch, take, dismiss, readNews }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useUpdateStore, import.meta.hot))
