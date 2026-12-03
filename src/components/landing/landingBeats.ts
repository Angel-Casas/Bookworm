/**
 * The landing page's middle beats, II to VII: one engraving, a heading with
 * its swash, a line of copy, each standing to one side of the film. They were
 * six copies of the same 25 lines of markup (ARC, §D of the review); now they
 * are this list and one template in LandingView. The hero (I), the cost (VIII)
 * and the colophon (IX) are shaped differently and stay written out.
 */
import type { MessageKey } from '@/i18n'

export interface LandingBeat {
  numeral: string
  /** The beat's name for the scroll choreography (`setBeatRef`). */
  id: string
  /** Where it stands: `side-l`, `side-r`, `low-l`. */
  side: string
  /** Its height on the page (`--y`), for the beats that set one. */
  y: string | null
  /** The engraving, under public/landing/. */
  art: string
  alt: string
  head: MessageKey
  word: MessageKey
  body: MessageKey
  /** The hand-drawn underline under `word`. */
  swash: string
}

export const LANDING_BEATS: readonly LandingBeat[] = [
  {
    numeral: 'II',
    id: 'import',
    side: 'side-l',
    y: '36%',
    art: 'Library.png',
    alt: 'Library',
    head: 'landing.importHead',
    word: 'landing.importWord',
    body: 'landing.importBody',
    swash: 'M3 6.8Q26 3.2 51 5.6T97 4.6',
  },
  {
    numeral: 'III',
    id: 'read',
    side: 'side-r',
    y: '60%',
    art: 'Dream.png',
    alt: 'Dream',
    head: 'landing.readHead',
    word: 'landing.readWord',
    body: 'landing.readBody',
    swash: 'M3 6.2Q30 3.8 55 5.8T97 4.2',
  },
  {
    numeral: 'IV',
    id: 'context',
    side: 'side-l',
    y: '28%',
    art: 'Adventure.png',
    alt: 'Adventure',
    head: 'landing.contextHead',
    word: 'landing.contextWord',
    body: 'landing.contextBody',
    swash: 'M3 5.6Q28 3 52 5.4T97 4.8',
  },
  {
    numeral: 'V',
    id: 'ink',
    side: 'side-r',
    y: '64%',
    art: 'Ink.png',
    alt: 'Ink',
    head: 'landing.groundHead',
    word: 'landing.groundWord',
    body: 'landing.groundBody',
    swash: 'M4 6.5Q35 3.5 60 5.5T96 4.4',
  },
  {
    numeral: 'VI',
    id: 'models',
    side: 'low-l',
    y: null,
    art: 'Lens.png',
    alt: 'Lens',
    head: 'landing.mindsHead',
    word: 'landing.mindsWord',
    body: 'landing.mindsBody',
    swash: 'M3 6Q27 3.4 53 5.7T97 4.3',
  },
  {
    numeral: 'VII',
    id: 'ask',
    side: 'side-r',
    y: '32%',
    art: 'Time.png',
    alt: 'Time',
    head: 'landing.converseHead',
    word: 'landing.converseWord',
    body: 'landing.converseBody',
    swash: 'M3 6.6Q29 3 54 5.4T97 4.7',
  },
]
