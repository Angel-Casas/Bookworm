/**
 * The browser's promise to keep (or not keep) this site's data.
 *
 * Without persistent storage a browser may clear IndexedDB on its own — Safari
 * after seven days without a visit, any browser under storage pressure — and
 * for Bookworm that is the whole library. Asking is free: Chromium grants it
 * quietly to sites the reader uses or has installed, Firefox asks the reader,
 * Safari decides by its own rules. Every call here degrades to "not
 * persisted" where the API is missing.
 */

export async function isPersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false
  } catch {
    return false
  }
}

export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

/** How much this site uses and may use, in bytes; null where the browser will not say. */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.()
    if (!estimate || typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') {
      return null
    }
    return { usage: estimate.usage, quota: estimate.quota }
  } catch {
    return null
  }
}
