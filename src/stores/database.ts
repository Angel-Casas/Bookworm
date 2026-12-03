/**
 * What the page should say about its connection to the library (BUG-16):
 * waiting on an older Bookworm in another tab, or replaced by a newer one.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { onDatabaseEvent } from '@/services/db'

export type DatabaseNotice = 'none' | 'waiting' | 'superseded'

export const useDatabaseStore = defineStore('database', () => {
  const notice = ref<DatabaseNotice>('none')
  onDatabaseEvent((event) => {
    if (event === 'superseded') notice.value = 'superseded'
    else if (notice.value !== 'superseded') notice.value = event === 'blocked' ? 'waiting' : 'none'
  })
  function reload(): void {
    window.location.reload()
  }
  return { notice, reload }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useDatabaseStore, import.meta.hot))
