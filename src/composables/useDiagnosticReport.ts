/**
 * The problem report, assembled when asked for (Support's "Copy diagnostic
 * report"): the browser's facts, the library's make-up — counts, never
 * titles — and the assistant's last failure, by kind.
 */
import { ref, type Ref } from 'vue'
import { formatReport } from '@/lib/diagnostics'
import { browserFacts } from '@/services/diagnostics'
import { useChatStore } from '@/stores/chat'
import { useLanguageStore } from '@/stores/language'
import { useLibraryStore } from '@/stores/library'

export function useDiagnosticReport(): { report: Ref<string>; refresh: () => Promise<string> } {
  const report = ref('')
  const library = useLibraryStore()
  const chat = useChatStore()
  const language = useLanguageStore()

  async function refresh(): Promise<string> {
    if (!library.loaded) await library.load().catch(() => {})
    const books = { epub: 0, pdf: 0 }
    for (const book of library.books) books[book.format] += 1
    report.value = formatReport({
      ...(await browserFacts()),
      language: language.code,
      books,
      lastFailure: chat.failure?.kind ?? null,
    })
    return report.value
  }

  return { report, refresh }
}
