/**
 * Drawing maths: KaTeX, fetched the first time an answer has any (lib/maths
 * finds it). Most readers never ask about an equation, so neither the library
 * nor its stylesheet is in the first load; the fonts are precached with the
 * app's own, so a maths answer reads the same offline.
 *
 * KaTeX's output is markup KaTeX built from the TeX: with `trust: false` no
 * \href, \url or \htmlClass survives, and text inside \text{} is escaped —
 * so it can join the answer's `v-html` like the markup lib/markdown emits.
 */
export type TexRenderer = (tex: string, display: boolean) => string

let renderer: TexRenderer | null = null
let loading: Promise<TexRenderer> | null = null

/** The renderer, if KaTeX has already arrived. */
export function mathsRenderer(): TexRenderer | null {
  return renderer
}

/** Fetch KaTeX once; every caller after the first shares the same promise. */
export function loadMaths(): Promise<TexRenderer> {
  loading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
    ([module]) => {
      const katex = module.default
      renderer = (tex, display) =>
        katex.renderToString(tex, {
          displayMode: display,
          throwOnError: false,
          trust: false,
          strict: 'ignore',
          output: 'htmlAndMathml',
          // A model's typo should not be able to build a page-sized glyph or
          // expand a macro forever.
          maxSize: 20,
          maxExpand: 500,
        })
      return renderer
    },
  )
  // A failed fetch (offline before the precache finished) may be retried.
  loading.catch(() => {
    loading = null
  })
  return loading
}

/**
 * KaTeX as MathML alone, for maths inside a book (a Markdown file made into an
 * EPUB): no stylesheet or fonts to carry into the book, as the browser draws
 * MathML itself. Unlike the answers' renderer, nothing here is precached.
 */
export async function loadMathml(): Promise<TexRenderer> {
  const katex = (await import('katex')).default
  return (tex, display) =>
    katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      output: 'mathml',
      maxSize: 20,
      maxExpand: 500,
    })
}
