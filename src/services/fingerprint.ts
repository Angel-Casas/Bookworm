/** A file's fingerprint, for knowing a book already on the shelf (BUG-13). */
import { FINGERPRINT_BYTES, fingerprintOf } from '@/lib/importCheck'

/** Null where the browser has no Web Crypto (an insecure origin): the check is skipped, not failed. */
export async function fingerprintFile(blob: Blob): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null
    const head = await blob.slice(0, FINGERPRINT_BYTES).arrayBuffer()
    return fingerprintOf(blob.size, await crypto.subtle.digest('SHA-256', head))
  } catch {
    return null
  }
}
