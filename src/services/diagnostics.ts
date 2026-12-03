/**
 * The last few things that went wrong, kept in memory for a problem report
 * (LAUNCH-05). Nothing here is stored or sent: it lives as long as the tab,
 * and leaves it only when the reader copies the report themselves.
 */
import { pushEntry, type DiagnosticEntry, type DiagnosticFacts } from '@/lib/diagnostics'
import { isPersisted, storageEstimate } from '@/services/storage'

let ring: DiagnosticEntry[] = []
let installed = false

function remember(kind: DiagnosticEntry['kind'], message: unknown): void {
  const text =
    message instanceof Error ? `${message.name}: ${message.message}` : String(message ?? '')
  ring = pushEntry(ring, { at: Date.now(), kind, message: text })
}

/** Listens for uncaught errors, unhandled rejections and Bookworm's own warnings. */
export function installDiagnostics(): void {
  if (installed) return
  installed = true
  window.addEventListener('error', (event) => remember('error', event.error ?? event.message))
  window.addEventListener('unhandledrejection', (event) => remember('rejection', event.reason))
  const warn = console.warn.bind(console)
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('[bookworm]')) {
      remember(
        'warn',
        args.map((part) => (part instanceof Error ? part.message : String(part))).join(' '),
      )
    }
    warn(...args)
  }
}

export function recentErrors(): readonly DiagnosticEntry[] {
  return ring
}

/** The facts only the browser knows; the library's make-up is added by the caller. */
export async function browserFacts(): Promise<
  Omit<DiagnosticFacts, 'books' | 'lastFailure' | 'language'>
> {
  const installedApp =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  const [persisted, storage] = await Promise.all([
    isPersisted().catch(() => null),
    storageEstimate(),
  ])
  return {
    version: __APP_VERSION__,
    commit: __APP_COMMIT__,
    builtAt: __APP_BUILT__,
    userAgent: navigator.userAgent,
    screen: {
      width: window.screen.width,
      height: window.screen.height,
      ratio: Math.round(window.devicePixelRatio * 100) / 100,
    },
    displayMode: installedApp ? 'installed' : 'tab',
    persisted,
    storage,
    errors: ring,
    now: Date.now(),
  }
}
