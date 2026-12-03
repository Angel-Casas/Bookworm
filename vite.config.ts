import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * The Content-Security-Policy (SEC-01), written into the BUILT index.html
 * only — the dev server's hot reload and devtools run inline scripts and a
 * websocket this policy would rightly refuse.
 *
 * The key lives in localStorage (ADR-010), which is safe only while no script
 * Bookworm did not ship can run; this makes that a rule the browser enforces
 * rather than a promise. Line by line:
 *   script-src   only the app's own files. 'wasm-unsafe-eval' lets pdf.js
 *                decode some image formats in WebAssembly; it does not allow
 *                JavaScript eval.
 *   style-src    inline for Vue's style bindings and the styles epub.js
 *                writes into each page; blob: for a book's own stylesheets,
 *                which epub.js serves as blob URLs.
 *   img/font     the app's own, plus a book's (blob:) and covers (data:).
 *                A tracking pixel inside an EPUB stays unloaded.
 *   connect-src  NanoGPT and nothing else (chat and account on nano-gpt.com,
 *                images on api.nano-gpt.com); blob:/data: are the app reading
 *                its own book files and painted spines.
 *   frame-src    the pages of an EPUB, which epub.js frames from blob URLs.
 * A meta tag cannot set frame-ancestors; that would need a header, which
 * GitHub Pages does not let a site send.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: data: https://nano-gpt.com https://api.nano-gpt.com",
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'bookworm-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) =>
        html.replace(
          '<meta charset="UTF-8">',
          `<meta charset="UTF-8">\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
        ),
    },
  }
}

/**
 * The fonts are redistributed with the site, and their licence (OFL-1.1) asks
 * that the notice travel with them: the repository's THIRD_PARTY_NOTICES.md is
 * written into the build, so the two can never disagree.
 */
function thirdPartyNotices(): Plugin {
  return {
    name: 'bookworm-notices',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_NOTICES.txt',
        source: readFileSync(new URL('./THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8'),
      })
    },
  }
}

/**
 * CHANGELOG.md, written into the build as `changelog.md` and kept out of the
 * offline cache: when a newer Bookworm is waiting, the notice reads the NEW
 * version's changelog from the server for its "What's new" lines.
 */
function changelog(): Plugin {
  return {
    name: 'bookworm-changelog',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'changelog.md',
        source: readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8'),
      })
    },
  }
}

// https://vite.dev/config/
/**
 * Which Bookworm this is, for the version line in Settings and the problem
 * report in Support (LAUNCH-05): package.json's version, the commit it was
 * built from (CI's GITHUB_SHA, else git, else "dev"), and the day.
 */
function buildFacts(): Record<string, string> {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string
  }
  let commit = process.env.GITHUB_SHA?.slice(0, 7) ?? ''
  if (!commit) {
    try {
      commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim()
    } catch {
      commit = 'dev'
    }
  }
  return {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify(commit || 'dev'),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  }
}

export default defineConfig({
  define: buildFacts(),
  plugins: [
    vue(),
    vueDevTools(),
    contentSecurityPolicy(),
    thirdPartyNotices(),
    changelog(),
    VitePWA({
      // 'prompt', not 'autoUpdate'. autoUpdate swaps the app out from under
      // whoever is reading it, and — worse for a bug hunt — does it silently,
      // so a reader testing a fix cannot tell an old build from a new one. The
      // reader is asked instead, and nothing changes until they say so.
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Bookworm',
        short_name: 'Bookworm',
        description: 'A bookshelf that lives in your browser, with a reader inside every book.',
        theme_color: '#f0ae2f',
        background_color: '#050506',
        display: 'standalone',
        // No start_url or scope here on purpose: the plugin fills both from
        // the build's `base`. That is '/' at bookworm.talk and locally, and
        // '/Bookworm/' in the sub-path build — hard-coding either one installs
        // an app that opens the wrong site.
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // jpg for the landing poster, which is what the film falls back to
        // offline (the film itself is too large to precache).
        // woff2: the self-hosted type, so the first offline session already
        // looks like Bookworm. Every script's subset is cached (~1 MB in all),
        // because a reader who switches to Russian offline needs the Cyrillic
        // files then, not later. The .woff fallbacks are for browsers that
        // cannot read woff2 — none that can run a service worker.
        globPatterns: [
          '**/*.{js,css,html,ico,png,jpg,svg,webmanifest,mjs,woff2}',
          // The empty shelf's engraving, so a first visit offline still has it.
          'landing/EmptyLibrary.webp',
          'landing/EmptyLibrary-dark.webp',
        ],
        // The link-preview image is for other sites' crawlers, never shown
        // here; EmptyLibrary.png is the engraving's 1.8 MB source — the page
        // shows the WebP made from it.
        globIgnores: ['og.jpg', 'landing/EmptyLibrary.png'],
        // The pdf.js worker chunk is ~1.3 MB; leave headroom.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Take charge of the page that installed the worker. Without this the
        // FIRST session is never served from the cache: every chunk loaded
        // later (the library, the reader, a language) still goes to the
        // network, so going offline straight after installing — which on iOS
        // is the first session of the Home Screen app — breaks the app.
        //
        // This does not undo 'prompt' above. An UPDATE still waits until the
        // reader says yes; claiming happens on activation, which for an update
        // is that yes — and it is what fires the `controllerchange` the reload
        // in services/pwa.ts waits for.
        clientsClaim: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
