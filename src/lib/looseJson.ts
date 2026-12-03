/**
 * Reading JSON out of what a model wrote. Pure.
 *
 * Asked for JSON only, models still wrap it: a code fence, a sentence before
 * it, their reasoning written out first (braces and all), a trailing comma.
 * And a reply that ran out of room ends half-way through an object. So the
 * reply is scanned for every balanced object and list — string-aware, so a
 * brace inside a quoted passage does not count — and each is parsed on its
 * own. A reply cut off still yields the objects it finished.
 */

export interface JsonSpan {
  start: number
  /** Exclusive. */
  end: number
  depth: number
}

/** Every balanced {…} and […] in the text, outermost first by position. */
export function jsonSpans(text: string): JsonSpan[] {
  const spans: JsonSpan[] = []
  const open: { at: number; char: string }[] = []
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') {
      // A quote counts as opening a string only inside JSON, so an apostrophe-
      // free sentence of prose with a stray quote cannot swallow what follows.
      if (open.length > 0) inString = true
    } else if (c === '{' || c === '[') {
      open.push({ at: i, char: c })
    } else if (c === '}' || c === ']') {
      const want = c === '}' ? '{' : '['
      // Unmatched closer: prose, or a broken structure. Drop back to the
      // nearest opener it does match, if any.
      let index = open.length - 1
      while (index >= 0 && open[index]!.char !== want) index--
      if (index === -1) continue
      const opener = open[index]!
      open.length = index
      spans.push({ start: opener.at, end: i + 1, depth: index })
    }
  }
  return spans.sort((a, b) => a.start - b.start || b.end - a.end)
}

/** JSON.parse, then again without trailing commas; undefined when neither. */
export function parseLoose(source: string): unknown {
  try {
    return JSON.parse(source)
  } catch {
    // fall through
  }
  try {
    return JSON.parse(withoutTrailingCommas(source))
  } catch {
    return undefined
  }
}

function withoutTrailingCommas(source: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!
    if (inString) {
      out += c
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    if (c === ',') {
      let j = i + 1
      while (j < source.length && /\s/.test(source[j]!)) j++
      if (source[j] === '}' || source[j] === ']') continue
    }
    out += c
  }
  return out
}

/** The reply without code fences. */
export function unfence(reply: string): string {
  return reply.replace(/```[a-z]*\s*/gi, '')
}

/** Every value that parses, with where it was, in order of position. */
export function jsonValues(reply: string): { value: unknown; span: JsonSpan }[] {
  const text = unfence(reply)
  const found: { value: unknown; span: JsonSpan }[] = []
  for (const span of jsonSpans(text)) {
    const value = parseLoose(text.slice(span.start, span.end))
    if (value !== undefined) found.push({ value, span })
  }
  return found
}

/**
 * The reply's answer as JSON: the last outermost value that parses (an answer
 * comes after any reasoning written before it), or null.
 */
export function lastJson(reply: string): unknown {
  const values = jsonValues(reply)
  // Outermost: not inside another value that also parsed.
  const outer = values.filter(
    ({ span }) =>
      !values.some(
        (other) =>
          other.span !== span && other.span.start <= span.start && other.span.end >= span.end,
      ),
  )
  return outer.length > 0 ? outer[outer.length - 1]!.value : null
}

/**
 * Whether JSON the reply started was left open — the sign of a reply that ran
 * out of room, whatever the provider said about why it stopped.
 */
export function leftOpen(reply: string): boolean {
  const text = unfence(reply)
  const first = text.search(/[{[]/)
  if (first === -1) return false
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = first; i < text.length; i++) {
    const c = text[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    else if (c === '{' || c === '[') depth++
    else if ((c === '}' || c === ']') && depth > 0) {
      depth--
      if (depth === 0) {
        // Closed; anything after may start another.
        const next = text.slice(i + 1).search(/[{[]/)
        if (next === -1) return false
        i += next // the loop's i++ lands on it
      }
    }
  }
  return depth > 0 || inString
}
