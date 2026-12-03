/** Hands a file to the reader: a download, or the share sheet on iOS (BUG-19). */
import { DOWNLOAD_URL_LIFETIME_MS, shouldShareFile } from '@/lib/saveFile'

/**
 * `saved`     the browser has the file (a download was started, or the share sheet finished)
 * `cancelled` the reader closed the share sheet
 * `needsTap`  the share sheet needs a fresh tap: preparing the file took long
 *             enough that Safari no longer counts the original one
 */
export type SaveOutcome = 'saved' | 'cancelled' | 'needsTap'

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Not at once: Safari may still be reading from it.
  window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS)
}

export async function saveFile(blob: Blob, name: string): Promise<SaveOutcome> {
  const file = new File([blob], name, { type: blob.type })
  const canShareFiles =
    typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  if (
    !shouldShareFile({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints ?? 0,
      canShareFiles,
    })
  ) {
    download(blob, name)
    return 'saved'
  }
  try {
    await navigator.share({ files: [file] })
    return 'saved'
  } catch (error) {
    const kind = error instanceof DOMException ? error.name : ''
    if (kind === 'AbortError') return 'cancelled'
    if (kind === 'NotAllowedError') return 'needsTap'
    // The share sheet failed for some other reason: an ordinary download still might not.
    download(blob, name)
    return 'saved'
  }
}
