/**
 * The reading serif's @font-face rules, ready to put inside a book's page.
 *
 * A book is drawn in a framed document of its own, which does not see the
 * app's fonts, so the faces are declared again in there. The CSS comes from the
 * Fontsource package as a string (Vite rewrites its file references to the
 * built assets); the regular, italic, bold and bold italic a book's text uses,
 * every script behind unicode-range so only what a page shows is fetched.
 */
import regular from '@fontsource/eb-garamond/400.css?inline'
import italic from '@fontsource/eb-garamond/400-italic.css?inline'
import bold from '@fontsource/eb-garamond/700.css?inline'
import boldItalic from '@fontsource/eb-garamond/700-italic.css?inline'
import { absoluteUrls } from '@/lib/pageStyle'

let cached: string | null = null

export function readingSerifFaces(): string {
  cached ??= absoluteUrls([regular, italic, bold, boldItalic].join('\n'), window.location.origin)
  return cached
}
