// The type, served from Bookworm itself (LAUNCH-04): no request to Google on
// every load, no render-blocking stylesheet from another origin, and the fonts
// are in the offline cache from the first visit. Exactly the families and
// weights the app uses — the reader's pages are set in the system's fonts.
// Each file covers every script the family has (Latin, Cyrillic, Greek,
// Vietnamese) behind unicode-range, so a browser fetches only what a page
// actually shows.
import '@fontsource/cinzel/500.css'
import '@fontsource/cinzel/600.css'
import '@fontsource/eb-garamond/500.css'
import '@fontsource/eb-garamond/500-italic.css'
import '@fontsource/eb-garamond/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/spectral/300.css'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { installDiagnostics } from './services/diagnostics'

// The last few errors, kept in memory for a problem report the reader sends themselves.
installDiagnostics()

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
