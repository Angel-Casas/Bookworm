/**
 * Saving and restoring the whole library: the UI state around services/backup.
 *
 * A save may need a second tap on iOS (the share sheet wants a fresh one once
 * the file took a while to prepare), and a restore always asks first: the
 * plan is shown, in numbers, and only "Restore" carries it out (BUG-17).
 */
import { ref, shallowRef } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { restoreChangesNothing, type RestorePlan } from '@/lib/restorePlan'
import { applyRestore, exportLibrary, prepareRestore, type OpenedBackup } from '@/services/backup'
import { saveFile, type SaveOutcome } from '@/services/download'
import { useSafekeepingStore } from '@/stores/safekeeping'

export interface PendingRestore {
  fileName: string
  plan: RestorePlan
  changesNothing: boolean
}

function backupName(at = new Date()): string {
  return `bookworm-backup-${at.toISOString().slice(0, 10)}.zip`
}

export const useBackupStore = defineStore('backup', () => {
  const busy = ref(false)
  const error = ref<string | null>(null)
  /** A backup made but not yet handed over: the share sheet needs another tap. */
  const ready = shallowRef<{ blob: Blob; name: string } | null>(null)
  const pending = shallowRef<PendingRestore | null>(null)
  const restoring = ref(false)
  let opened: OpenedBackup | null = null

  function fail(cause: unknown, fallback: string): void {
    error.value = cause instanceof Error ? cause.message : fallback
  }

  async function settle(outcome: SaveOutcome, blob: Blob, name: string): Promise<void> {
    ready.value = outcome === 'needsTap' ? { blob, name } : null
    if (outcome === 'saved') useSafekeepingStore().markBackedUp()
  }

  async function save(fallbackError: string): Promise<void> {
    busy.value = true
    error.value = null
    try {
      const blob = await exportLibrary()
      const name = backupName()
      await settle(await saveFile(blob, name), blob, name)
    } catch (cause) {
      fail(cause, fallbackError)
    } finally {
      busy.value = false
    }
  }

  /** The second tap, when the first one had gone stale by the time the file was made. */
  async function handOver(): Promise<void> {
    const file = ready.value
    if (!file) return
    await settle(await saveFile(file.blob, file.name), file.blob, file.name)
  }

  async function choose(file: File, fallbackError: string): Promise<void> {
    busy.value = true
    error.value = null
    try {
      const prepared = await prepareRestore(file)
      opened = prepared.backup
      pending.value = {
        fileName: file.name,
        plan: prepared.plan,
        changesNothing: restoreChangesNothing(prepared.plan),
      }
    } catch (cause) {
      fail(cause, fallbackError)
    } finally {
      busy.value = false
    }
  }

  function cancel(): void {
    pending.value = null
    opened = null
  }

  /** Carries out the plan the reader has just read; resolves once it is all saved. */
  async function confirm(fallbackError: string): Promise<boolean> {
    if (!pending.value || !opened || restoring.value) return false
    restoring.value = true
    error.value = null
    try {
      await applyRestore(opened, pending.value.plan)
      // A restored library is worth keeping as much as an imported one.
      await useSafekeepingStore().protect()
      // Still "restoring" on success: the page reloads next, and the dialog
      // should not flicker back to its buttons in between.
      return true
    } catch (cause) {
      fail(cause, fallbackError)
      cancel()
      restoring.value = false
      return false
    }
  }

  return { busy, error, ready, pending, restoring, save, handOver, choose, cancel, confirm }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useBackupStore, import.meta.hot))
