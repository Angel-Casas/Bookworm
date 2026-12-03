/**
 * Text as the assistant is sent it: every run of whitespace one space,
 * trimmed. The reader measures how far into a section the page reaches in
 * exactly these characters (lib/scopeCut), so both sides must use this.
 */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}
