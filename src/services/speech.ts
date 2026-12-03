/**
 * The browser's own speech (Web Speech API), thinly wrapped (FEAT-10). The
 * voices are the ones on this device or offered by this browser; Bookworm
 * sends nothing anywhere to make them speak.
 */
import type { VoiceInfo } from '@/lib/speech'

export function speechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window
  )
}

let byName = new Map<string, SpeechSynthesisVoice>()

/** The voices, once the browser has them — some load them a moment late. */
export async function listVoices(): Promise<VoiceInfo[]> {
  if (!speechSupported()) return []
  const synth = window.speechSynthesis
  let voices = synth.getVoices()
  if (voices.length === 0) {
    voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      const done = (): void => resolve(synth.getVoices())
      synth.addEventListener('voiceschanged', done, { once: true })
      setTimeout(done, 1500)
    })
  }
  byName = new Map(voices.map((voice) => [voice.name, voice]))
  return voices.map((voice) => ({
    name: voice.name,
    lang: voice.lang,
    localService: voice.localService,
    default: voice.default,
  }))
}

export interface SpeakOptions {
  lang: string
  voice: string | null
  rate: number
  onEnd: () => void
  onError: (error: string) => void
}

/** Say one sentence. Anything still being said is stopped first. */
export function speak(text: string, options: SpeakOptions): void {
  const synth = window.speechSynthesis
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = options.lang
  utterance.rate = options.rate
  const voice = options.voice ? byName.get(options.voice) : undefined
  try {
    if (voice) utterance.voice = voice
  } catch {
    // A voice that has gone away since it was listed: the language picks one.
  }
  utterance.onend = () => options.onEnd()
  utterance.onerror = (event) => options.onError(event.error)
  synth.speak(utterance)
}

/** Stop talking, now. */
export function silence(): void {
  if (speechSupported()) window.speechSynthesis.cancel()
}
