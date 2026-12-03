# Contributing to Bookworm

Thank you for wanting to help. Bookworm is small on purpose, and a few rules
keep it that way; they are all below.

## Running it

You need Node 22.18+ or 24.12+.

```bash
npm install
npm run dev          # the app at http://localhost:5173
npm run test:unit    # unit tests (Vitest)
npm run lint         # oxlint + ESLint (fixes what it can)
npm run build        # type-check + production build into dist/
npm run preview      # serve that build
```

The shelf, the reader and everything you mark work without a key. To try the
assistant you need your own [NanoGPT](https://nano-gpt.com) key, pasted into
Settings. **Never commit a key, and never put one in an issue, a screenshot or
a test.**

## What Bookworm will not do

These are the product, not preferences:

- **No server and no account.** Books, notes, chats and spend live in the
  reader's IndexedDB; the key lives in their localStorage and is sent only to
  NanoGPT. A change that needs a backend is a different project.
- **No third parties.** No analytics, no CDN, no remote fonts. The built app
  carries a Content-Security-Policy (`vite.config.ts`) that allows scripts
  from the app itself and network requests to NanoGPT only; if your change
  needs another origin, say why in the pull request.
- **No spoilers by accident.** What the assistant is sent stops at the page the
  reader is on unless they choose "The whole book". Changes to
  `src/lib/scopeCut.ts` or `src/lib/prompt.ts` need a test that shows this
  still holds.

## How the code is arranged

```
src/lib/         pure functions only — deterministic, no side effects, no
                 imports from services, stores or Vue. Everything here has
                 unit tests. Business logic (cost maths, prompt building,
                 metadata) lives here.
src/services/    every side effect: IndexedDB (db.ts), file parsing, NanoGPT
                 HTTP. Thin; logic they need goes in src/lib.
src/stores/      Pinia stores: orchestrate services and lib, hold UI state.
src/composables/ shared component behaviour (e.g. the focus trap).
src/views/,      presentation. Components stay thin and never call the
src/components/  database or the network directly.
src/i18n/        one catalogue per language.
```

- TypeScript strict; explicit types on exported functions.
- Vue 3 `<script setup lang="ts">`, Composition API only.
- Small files with one job; past ~300 lines, split.
- Services throw typed errors; stores catch them and expose something a reader
  can act on.
- Anything bound for IndexedDB is copied out of Vue's reactive proxies first
  (`toRaw`, and copy arrays) — a proxy cannot be stored.

## Words and languages

Every string the app shows is in `src/i18n/messages/`. Add a new one to
`en.ts` first — it is the reference, and any language missing a key falls
back to it, so a pull request in English alone is fine. A test holds the
other catalogues to English's placeholders. Numbers, dates and money are
formatted by `Intl` from the reader's language (`src/lib/format.ts`), never
written into a string.

Translations are very welcome, especially from native speakers: the eleven
languages were written carefully, but not all by people who speak them.

## Before you open a pull request

- `npm run lint`, `npm run build` and `npm run test:unit` pass. CI runs the
  same checks (`.github/workflows/ci.yml`) on every pull request, and the site
  is only deployed from a green run on `main`.
- A change to `src/lib` comes with tests.
- A visible change has a screenshot (or a short recording) in the pull
  request, at a phone width and a desktop width.
- Keep markup semantic and accessible: dialogs hold focus, everything works
  from the keyboard, and the app's text is never smaller than it is today.

The maintainer also runs a set of browser walkthroughs (Playwright) that live
outside the repository; you don't need them, but a pull request may get a
comment from one.

## Reporting problems

The app's **Support** menu (and the repository's *New issue* page) opens a
short form for a bug, a question or a feature request. The browser, the
device, and whether Bookworm is installed or in a tab answer most first
questions.

## Licence

By contributing you agree that your contribution is released under the MIT
licence (`LICENSE`). Fonts and libraries Bookworm ships are listed in
`THIRD_PARTY_NOTICES.md`.
