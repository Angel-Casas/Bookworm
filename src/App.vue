<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useUiStore } from '@/stores/ui'
import { useLanguageStore } from '@/stores/language'
import { directionOf } from '@/lib/language'
import { loadLocale } from '@/i18n'
import LanguageFirstRun from '@/components/overlays/LanguageFirstRun.vue'
import LanguagePill from '@/components/LanguagePill.vue'
import AppNav from '@/components/AppNav.vue'
import SettingsOverlay from '@/components/overlays/SettingsOverlay.vue'
import LangOverlay from '@/components/overlays/LangOverlay.vue'
import SupportOverlay from '@/components/overlays/SupportOverlay.vue'
import PrivacyOverlay from '@/components/overlays/PrivacyOverlay.vue'
import ShelfSearch from '@/components/overlays/ShelfSearch.vue'
import ShortcutsOverlay from '@/components/overlays/ShortcutsOverlay.vue'
import StatsOverlay from '@/components/overlays/StatsOverlay.vue'
import ReviewOverlay from '@/components/overlays/ReviewOverlay.vue'
import { useShortcutKeys } from '@/composables/useShortcutKeys'
import TourGuide from '@/components/tour/TourGuide.vue'
import UpdateNotice from '@/components/UpdateNotice.vue'
import DatabaseNotice from '@/components/DatabaseNotice.vue'
import { useDatabaseStore } from '@/stores/database'
import { useInstallStore } from '@/stores/install'
import { useTourStore } from '@/stores/tour'
import { useUpdateStore } from '@/stores/update'
import { isIosBrowser } from '@/services/install'
import { isStandalone, pointInstallAt } from '@/services/firstRun'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const language = useLanguageStore()
const tour = useTourStore()
const update = useUpdateStore()
const install = useInstallStore()

/**
 * The language question comes before anything else, on whatever page the reader
 * happened to arrive at — a link straight to a book is still a first visit.
 */
/**
 * The document's own language and direction. Everything else — text alignment,
 * where a caret sits in an input, which way a list indents, and every logical
 * CSS property in the app — follows from these two attributes, so they are set
 * in one place and nothing downstream has to ask again.
 */
watchEffect(() => {
  const root = document.documentElement
  root.setAttribute('lang', language.code)
  root.setAttribute('dir', directionOf(language.code))
  // English is bundled; the rest arrive as their own chunk. Nothing waits on
  // it — the app renders in English and re-renders when the words land, which
  // is a blink on a local chunk and correct even if the chunk never comes.
  void loadLocale(language.code)
})

/**
 * Settled at setup, not in onMounted: the route watcher below fires on the
 * first navigation, which can land before onMounted gets past its await — and
 * with this still false it offered the tour on top of the language question.
 * The installed app never opens on the chooser (see onMounted).
 */
const needLanguage = ref(!language.chosen && !isStandalone())
/** The reader pressed "Change" on the landing page's pill. */
const languageRequested = ref(false)
/**
 * The chooser is a question inside the APP, never over the landing film
 * (DES-13): there the browser's language is used and a pill says so. Before
 * the first navigation resolves the route has no name, and nothing is asked.
 */
const askingLanguage = computed(
  () =>
    needLanguage.value &&
    (languageRequested.value || (route.name !== undefined && route.name !== 'landing')),
)
const showLanguagePill = computed(
  () => needLanguage.value && !languageRequested.value && route.name === 'landing',
)
/** The × on the pill: the guess is the answer. */
function keepGuessedLanguage(): void {
  language.choose(language.code)
  needLanguage.value = false
}
/** Where they landed, remembered before they answer: the landing page says its
 *  own piece about the app, so only a reader who skipped it is owed the note
 *  pointing at the globe in the bar. */
const arrivedOnLanding = ref(false)

onMounted(async () => {
  // The first navigation has not necessarily resolved when the app mounts, and
  // both of the questions below depend on knowing which page the reader
  // actually landed on.
  await router.isReady()
  // Start listening for a newer build. Nothing is shown unless one arrives,
  // and nothing is applied until the reader says so.
  void update.watch()
  // And for the browser deciding the app can be installed, which it announces
  // once and unprompted. Catching it is not offering it — see below.
  install.start()
  arrivedOnLanding.value = route.name === 'landing'
  // The installed app never opens on the chooser. On iOS it starts with empty
  // storage of its own, but the reader has already met the app in Safari:
  // the device's language stands in, and the note points at the globe.
  if (!language.chosen && isStandalone()) language.offerHint()
  // One question at a time: the tour waits until the language has been
  // settled, and never interrupts the landing film.
  if (!askingLanguage.value) offerTour()
})

/**
 * The tour runs itself once, on a first visit, and only where there is
 * something to tour — the landing page is its own introduction, and a reader
 * who arrived at a book came for the book.
 */
function offerTour(): void {
  if (tour.seen || tour.active || route.name !== 'library') return
  // Offered, not started: the first card asks whether this is the short way
  // round or the long one, and nothing points at anything until it is answered.
  void tour.offer()
}

/**
 * ARRIVING at the shelf is what offers the tour, not booting up on it.
 *
 * A first visit usually starts on the landing page and walks into the library
 * a moment later, which the old one-shot check at mount missed entirely: the
 * tour only appeared if you reloaded once you were there. The guards above
 * make this safe to fire on every navigation — it has been seen, or it is
 * already running (the tour itself walks to a book and back), or this is not
 * the shelf.
 */
watch(
  () => route.name,
  () => {
    if (!askingLanguage.value) offerTour()
  },
)

/**
 * The install note waits its turn.
 *
 * A first-time reader is already being asked their language and walked round
 * the app; a fourth thing on screen is not an offer, it is a queue. So this
 * only speaks once the chooser has closed and the tour is done with the
 * screen — and never on the landing page, which makes its own case.
 */
watch(
  [
    () => install.available,
    () => install.byHand,
    () => tour.active,
    () => route.name,
    askingLanguage,
  ],
  () => {
    if (tour.active || askingLanguage.value) return
    // Undefined until the first navigation resolves — which is before the
    // chooser or the tour has had a chance to say anything.
    if (!route.name || route.name === 'landing') return
    install.offerHint()
  },
  { immediate: true },
)

/**
 * On an iPhone or iPad, keep "Add to Home Screen" pointed at the answers.
 *
 * The installed app will not share this tab's storage, so its start URL
 * carries what has been settled here. Re-pointed whenever an answer changes,
 * because Safari reads the manifest at the moment the button is pressed.
 */
if (isIosBrowser() && !isStandalone()) {
  watch(
    [() => language.chosen, () => language.code, () => tour.seen],
    () => {
      void pointInstallAt({
        lang: language.chosen ? language.code : null,
        tourSeen: tour.seen,
      })
    },
    { immediate: true },
  )
}

function onLanguageChosen(): void {
  needLanguage.value = false
  languageRequested.value = false
  offerTour()
  // Only a reader who skipped the landing page needs telling where the
  // language control is; the landing page introduces the app itself.
  if (!arrivedOnLanding.value) language.offerHint()
}

// The landing page is a full-bleed film; it brings its own navigation.
const showChrome = computed(() => route.name !== 'landing')

useShortcutKeys(() => (needLanguage.value ? null : route.name))
// Listening before the library is first opened: a blocked upgrade happens then.
useDatabaseStore()
</script>

<template>
  <AppNav v-if="showChrome && ui.chromeVisible" />
  <main>
    <!-- One view leaves before the next arrives, so the two never overlap in
         the layout. The reader keys on the book, so opening a different book
         is a new arrival rather than a silent swap of contents. -->
    <RouterView v-slot="{ Component, route: current }">
      <Transition name="view-fade" mode="out-in">
        <component :is="Component" :key="current.fullPath" />
      </Transition>
    </RouterView>
  </main>
  <Transition name="veil-fade">
    <LanguageFirstRun v-if="askingLanguage" @done="onLanguageChosen" />
  </Transition>
  <Transition name="veil-fade">
    <LanguagePill
      v-if="showLanguagePill"
      @change="languageRequested = true"
      @keep="keepGuessedLanguage"
    />
  </Transition>
  <Transition name="veil-fade">
    <SettingsOverlay v-if="showChrome && ui.overlay === 'settings'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <LangOverlay v-if="showChrome && ui.overlay === 'lang'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <SupportOverlay v-if="showChrome && ui.overlay === 'support'" @close="ui.closeOverlay()" />
  </Transition>
  <!-- Not behind showChrome: the landing page links here too. -->
  <Transition name="veil-fade">
    <PrivacyOverlay v-if="ui.overlay === 'privacy'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <ShelfSearch v-if="showChrome && ui.overlay === 'shelf'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <StatsOverlay v-if="showChrome && ui.overlay === 'stats'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <ReviewOverlay v-if="showChrome && ui.overlay === 'review'" @close="ui.closeOverlay()" />
  </Transition>
  <Transition name="veil-fade">
    <ShortcutsOverlay v-if="ui.overlay === 'shortcuts'" @close="ui.closeOverlay()" />
  </Transition>
  <UpdateNotice />
  <DatabaseNotice />
  <TourGuide />
</template>
