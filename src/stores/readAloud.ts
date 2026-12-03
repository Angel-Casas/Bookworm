/**
 * Reading the book aloud (FEAT-10): the player. It asks the reader on screen
 * for sentences (a SpeechSource, lib/speech), says them one at a time, and
 * asks for more at the end of a section.
 *
 * Pause is a stop that remembers the sentence: speechSynthesis.pause() is not
 * honoured everywhere (Android Chrome ignores it), and saying the sentence
 * again from its start is what a reader wants after a pause anyway.
 */
import { ref } from 'vue'
import { acceptHMRUpdate, defineStore } from 'pinia'
import { normaliseRate, pickVoice, type SpeechSource, type VoiceInfo } from '@/lib/speech'
import { listVoices, silence, speak, speechSupported } from '@/services/speech'

const RATE_KEY = 'bookworm.readAloudRate.v1'
const VOICE_KEY = 'bookworm.readAloudVoice.v1'

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* the choice lasts the visit */
  }
}

export const useReadAloudStore = defineStore('readAloud', () => {
  const supported = speechSupported()
  const status = ref<'idle' | 'starting' | 'playing' | 'paused'>('idle')
  const rate = ref(normaliseRate(stored(RATE_KEY)))
  /** The reader's chosen voice, by name; null lets Bookworm choose. */
  const voiceName = ref<string | null>(stored(VOICE_KEY))
  const voices = ref<VoiceInfo[]>([])
  const lang = ref('en')
  /** Why it stopped by itself: nothing to read, or the browser refused. */
  const problem = ref<'nothing' | 'failed' | null>(null)
  /** The sentence being read, for the bar. */
  const sentence = ref('')

  let source: SpeechSource | null = null
  let sentences: string[] = []
  let index = 0
  /** Bumped on every utterance, so the end of a cancelled one is ignored. */
  let turn = 0

  async function start(from: SpeechSource, fallbackLang: string): Promise<void> {
    stop()
    if (!supported) return
    problem.value = null
    status.value = 'starting'
    source = from
    lang.value = from.lang ?? fallbackLang
    if (voices.value.length === 0) voices.value = await listVoices()
    sentences = await from.begin().catch(() => [])
    index = 0
    if (status.value !== 'starting') return
    // Nothing on the page in front of the reader (a cover, a scanned page):
    // say so, rather than leafing through the book looking for words.
    if (sentences.length === 0) {
      stop()
      problem.value = 'nothing'
      return
    }
    status.value = 'playing'
    await sayCurrent()
  }

  async function sayCurrent(): Promise<void> {
    const mine = ++turn
    // Sections with nothing to say (a cover, a blank page) are passed over.
    let skipped = 0
    while (index >= sentences.length) {
      const more = source ? await source.advance().catch(() => null) : null
      if (mine !== turn || status.value !== 'playing') return
      if (more === null || skipped++ > 50) {
        stop()
        return
      }
      sentences = more
      index = 0
    }
    const text = sentences[index]!
    sentence.value = text
    await source?.show(index).catch(() => undefined)
    if (mine !== turn || status.value !== 'playing') return
    const voice = pickVoice(voices.value, lang.value, voiceName.value)
    try {
      say(text, voice, mine)
    } catch {
      problem.value = 'failed'
      stop()
    }
  }

  function say(text: string, voice: VoiceInfo | null, mine: number): void {
    speak(text, {
      lang: voice?.lang ?? lang.value,
      voice: voice?.name ?? null,
      rate: rate.value,
      onEnd: () => {
        if (mine !== turn || status.value !== 'playing') return
        index += 1
        void sayCurrent()
      },
      onError: (error) => {
        if (mine !== turn) return
        // Our own cancel reports itself as an error; that is not a failure.
        if (error === 'interrupted' || error === 'canceled') return
        problem.value = 'failed'
        stop()
      },
    })
  }

  function pause(): void {
    if (status.value !== 'playing') return
    turn++
    silence()
    status.value = 'paused'
  }

  function resume(): void {
    if (status.value !== 'paused') return
    status.value = 'playing'
    void sayCurrent()
  }

  function stop(): void {
    turn++
    silence()
    source?.clear()
    source = null
    sentences = []
    index = 0
    sentence.value = ''
    status.value = 'idle'
  }

  /** A new speed or voice takes effect from the sentence being read. */
  function restartSentence(): void {
    if (status.value !== 'playing') return
    turn++
    silence()
    void sayCurrent()
  }

  function setRate(value: number): void {
    rate.value = normaliseRate(value)
    store(RATE_KEY, String(rate.value))
    restartSentence()
  }

  function setVoice(name: string | null): void {
    voiceName.value = name
    store(VOICE_KEY, name)
    restartSentence()
  }

  /** Back one sentence, or forward one. */
  function step(by: -1 | 1): void {
    if (status.value === 'idle' || sentences.length === 0) return
    index = Math.max(0, Math.min(sentences.length, index + by))
    if (status.value === 'playing') restartSentence()
  }

  return {
    supported,
    status,
    rate,
    voiceName,
    voices,
    lang,
    problem,
    sentence,
    start,
    pause,
    resume,
    stop,
    step,
    setRate,
    setVoice,
  }
})

// Dev only: an edited store replaces the running one, rather than leaving
// the page on the old store under new components until a full reload.
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useReadAloudStore, import.meta.hot))
