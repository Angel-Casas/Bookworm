/**
 * How a file leaves the app on this device (BUG-19). Pure.
 *
 * On iPhone and iPad a download from a blob URL is fragile — Safari may cancel
 * it, and where it does arrive it lands in Files' Downloads, which few readers
 * think to open. The share sheet is the native way there: "Save to Files",
 * AirDrop, Mail. Everywhere else an ordinary download is what people expect,
 * so the share sheet is used only where it is the better door.
 */
export interface SaveEnvironment {
  userAgent: string
  maxTouchPoints: number
  /** `navigator.canShare({ files })` for this file, false where it does not exist. */
  canShareFiles: boolean
}

/** iOS and iPadOS — the latter reports itself as a Mac, but a Mac has no touch screen. */
export function isAppleTouchDevice(
  env: Pick<SaveEnvironment, 'userAgent' | 'maxTouchPoints'>,
): boolean {
  if (/\b(iPhone|iPad|iPod)\b/.test(env.userAgent)) return true
  return /\bMacintosh\b/.test(env.userAgent) && env.maxTouchPoints > 1
}

export function shouldShareFile(env: SaveEnvironment): boolean {
  return env.canShareFiles && isAppleTouchDevice(env)
}

/**
 * How long a download's blob URL stays alive after the click. Revoking it at
 * once can cancel the download in Safari; a minute is plenty for the browser
 * to have taken hold of the file, and the memory is given back after.
 */
export const DOWNLOAD_URL_LIFETIME_MS = 60_000
