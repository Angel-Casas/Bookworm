/**
 * Every word Bookworm says, in English.
 *
 * This file is the reference: the other ten languages are checked against it,
 * and any key they are missing falls through to what is written here. So it is
 * the one catalogue that must always be complete, and the one place a new
 * string is added first.
 *
 * Conventions a translator should know:
 *
 *   `{name}` is a value filled in at run time. Keep them, move them where the
 *   sentence needs them, and never translate what is inside the braces.
 *
 *   A message written as `{ one: …, other: … }` changes with a count. Give
 *   your language the forms it actually has — `other` is required because
 *   every language has one, and `zero`, `two`, `few` and `many` are there for
 *   the languages that need them. The count itself is `{count}`.
 *
 *   Numbers, dates, percentages and money are NOT in here: they are shaped by
 *   `Intl` from the reader's language (see src/lib/format.ts). Only words.
 */
import type { Catalogue } from '@/lib/i18n'

const en = {
  // ————————————————————————— the bar at the top —————————————————————————
  'nav.library': 'Bookworm library',
  'nav.home': 'Bookworm — home',
  'nav.actions': 'Application',
  'nav.support': 'Support',
  'nav.supportClose': 'Close support',
  'nav.language': 'Language',
  'nav.languageClose': 'Close language menu',
  'nav.toLight': 'Switch to light mode',
  'nav.toDark': 'Switch to dark mode',
  'nav.settings': 'Settings',
  'nav.settingsClose': 'Close settings',
  'nav.langHint': 'Change the language from here, whenever you like.',
  'nav.dismiss': 'Dismiss',

  // ————————————————————————————— the shelf —————————————————————————————
  'library.title': 'Library',
  'library.totalSpent': 'Total spent: {amount}',
  // Spent and left, side by side. The balance is a button: the only thing
  // anyone wants from a figure like that is a fresher one.
  'library.balance': 'Balance: {amount}',
  'library.balanceLoading': 'Balance: …',
  'library.balanceUnknown': 'Balance: —',
  'library.balanceRefresh': 'Check your NanoGPT balance again',
  'library.add': 'Add books',
  'library.adding': 'Importing books',
  'library.addingShort': 'Importing…',
  'library.viewCompact': 'Switch to compact view with book details',
  'library.viewBig': 'Switch to big covers view',
  'library.viewCompactShort': 'Compact view',
  'library.viewBigShort': 'Big covers',
  'library.search': 'Search every book and everything you marked',
  'library.searchShort': 'Search the shelf',
  'library.sort': 'Sort books',
  'library.sortBy': 'Sort books by',
  'library.backup': 'Backup',
  'library.export': 'Export library',
  'library.import': 'Import backup',
  'library.dismissErrors': 'Dismiss',
  'library.exportFailed': 'Export failed.',
  'library.importFailed': 'Import failed.',
  'library.unsupported':
    'Bookworm reads PDF, EPUB, plain text and Markdown. “{file}” is none of these.',
  'library.cannotRead': '“{file}” could not be read.',
  'library.duplicate': '“{title}” is already on your shelf.',
  'library.duplicateOpen': 'Open it',
  'library.storageFull':
    'There is no room for “{file}”: your browser’s storage for Bookworm is full ({used} of {quota}). Removing a book you have finished frees its space.',
  'library.storageFullPlain':
    'There is no room for “{file}”: your browser’s storage for Bookworm is full. Removing a book you have finished frees its space.',
  'library.emptyLine': 'No books yet. Add a PDF, an EPUB or a text file to start your shelf.',
  'library.emptySub': 'Somewhere on your shelf, a worm is waiting to dream of you.',
  'language.pillLabel': 'Language',
  'language.pillReading': 'Reading in {language}',
  'language.pillChange': 'Change',
  'language.pillKeep': 'Keep {language}',
  'library.emptyTitle': 'Your shelf is empty',
  'library.dropLine': 'Drop books here — PDF, EPUB or text',
  'library.dropSub': 'or click to choose files — nothing is uploaded',
  'library.trySample': 'Try the sample book',
  'library.restoreBackup': 'Restore a backup',
  'library.sampleFailed': 'The sample book could not be made. Try adding a book of your own.',
  'continue.actions': 'More for “{title}”',

  'sort.reading': 'Reading',
  'sort.finished': 'Finished',
  'sort.added': 'Date added',
  'sort.format': 'Format',

  // ————————————————————————— a book on the shelf —————————————————————————
  'card.cover': 'Cover of {title}',
  'card.finished': 'Finished',
  'card.remove': 'Remove',
  'card.select': 'Select “{title}”',
  'card.selectShort': 'Select',
  'card.removeTitle': 'Remove “{title}”',
  'card.shelvesTitle': 'Shelves for “{title}”',
  'card.finishedTitle': 'Mark “{title}” finished',
  'library.removed': 'Removed “{title}”.',
  'library.removedWork': 'Its highlights, notes and conversation go with it.',
  'library.undo': 'Undo',
  'library.select': 'Select books to remove',
  'library.selectShort': 'Select books',
  'library.selected': { one: '{count} book selected', other: '{count} books selected' },
  'library.selectPrompt': 'Choose the books to remove',
  'library.selectAll': 'Select all',
  'library.selectNone': 'Select none',
  'library.selectDone': 'Stop selecting',
  'library.selectDoneShort': 'Done',
  'library.removedMany': { one: 'Removed {count} book.', other: 'Removed {count} books.' },
  'library.removedWorkMany': 'Their highlights, notes and conversations go with them.',
  'backup.nudgeNever':
    'Your books, marks and conversations live only in this browser, and browsers sometimes clear what a site keeps. A backup file keeps them safe.',
  'backup.nudgeStale':
    'Your last backup is from {date}, and your shelf has changed since. Save a fresh one?',
  'backup.save': 'Save a backup',
  'backup.later': 'Not now',
  'backup.ready': 'Your backup is ready.',
  'backup.readySave': 'Save it',
  'restore.title': 'Restore this backup?',
  'restore.made': 'Made {date}.',
  'restore.booksNew': {
    one: '{count} book to add',
    other: '{count} books to add',
  },
  'restore.booksNewer': {
    one: '{count} book read further in the backup — brought up to date',
    other: '{count} books read further in the backup — brought up to date',
  },
  'restore.keptHere': {
    one: '{count} book is newer here and stays as it is',
    other: '{count} books are newer here and stay as they are',
  },
  'restore.marks': {
    one: '{count} mark or note to add',
    other: '{count} marks and notes to add',
  },
  'restore.chats': {
    one: '{count} conversation to add or bring up to date',
    other: '{count} conversations to add or bring up to date',
  },
  'restore.promise': 'Nothing newer on this device is replaced, and nothing here is removed.',
  'restore.nothing': 'This device already has everything in this backup, or something newer.',
  'restore.confirm': 'Restore',
  'restore.cancel': 'Not now',
  'restore.close': 'Close',
  'restore.working': 'Restoring…',
  'card.progressOf': 'Progress through {title}',
  'card.read': '{duration} read',
  'card.pageTurns': { one: '{count} page turn', other: '{count} page turns' },

  // Heads the strip of everything on the go, said once for all of them.
  'continue.eyebrow': 'Continue reading',
  'continue.progress': 'Progress through this book',
  'continue.uncounted': 'Not counted yet',
  'continue.justOpened': 'Just opened',
  // The shelf at the top of the library, and the spines on it (lib/spine).
  'continue.resume': 'Continue reading',
  'continue.start': 'Start reading',
  'continue.notStarted': 'Not started',
  'continue.shelf': 'Your shelf',
  'continue.shelfHint':
    'Your books, spine out. The arrow keys move along the shelf; Enter opens the book in front.',
  'continue.previous': 'Previous book',
  'continue.next': 'Next book',
  'spine.infoLabel': 'What is painting a spine?',
  'spine.info':
    'Every spine on the shelf is made from its cover, for free. Painting sends the cover to an image model, using your NanoGPT key, and it paints a spine in the same style; Bookworm still sets the title. You pay once per book, it counts in your spend, and you can switch back to the cover’s spine whenever you like without losing it.',
  'spine.thisOne': 'This spine',
  'spine.remaining': { one: 'The {count} remaining', other: 'The {count} remaining' },
  'spine.pressAgain': 'Press again',
  'spine.unpaint': 'Use the cover’s spine',
  'spine.usePainted': 'Use the painted spine',
  'spine.paid': 'paid',
  'spine.painting': 'Painting the spine of “{title}”…',
  'spine.paintingOf': '{done} of {count}',
  'spine.needKey': 'Spines can be painted to match each cover, with your NanoGPT key.',
  'spine.openSettings': 'Open settings',
  'spine.noImage':
    'NanoGPT answered without a picture. Try again, or choose another model in Settings.',
  'spine.dismiss': 'Dismiss',
  'settings.extras': 'Extras',
  'settings.spineTitle': 'Painted spines',
  'settings.spineHint':
    'Used when you paint a spine on the shelf. The cover is sent as a reference and Bookworm still sets the title itself. Each spine is counted in your spend.',
  'settings.spineAbout': 'About {amount} a spine with this model.',

  // ———————————————————— units, for the number layer ————————————————————
  // Appended to a number: "3h 12m". Keep them short — they sit in a shelf card.
  'time.hour': 'h',
  'time.minute': 'm',
  'time.underAMinute': '<1m',
  'time.unknown': '—',

  // ————————————— when the assistant cannot answer —————————————
  // Two of these keep phrasing a reader would search the web with; translate
  // the sense, not the wording, and keep the product names as they are.
  'failure.no-key':
    'The assistant runs on your own NanoGPT key — Bookworm has no server and no account of its own. Add one and this book can talk.',
  'failure.no-key.action': 'Open settings',
  'failure.no-model': 'Choose which model should answer, and the assistant is ready.',
  'failure.no-model.action': 'Open settings',
  'failure.bad-key':
    'Your NanoGPT API key was rejected. It may have been revoked, or copied with a character missing.',
  'failure.bad-key.action': 'Open settings',
  'failure.no-balance':
    'Your NanoGPT balance appears to be empty. Top it up and the assistant carries on from here — nothing has been lost.',
  'failure.no-balance.action': 'Open settings',
  'failure.offline':
    'Bookworm could not reach NanoGPT. Check your internet connection and try again — your books and everything you marked are on this device and need no connection at all.',
  'failure.offline.action': 'Try again',
  'failure.busy': 'NanoGPT is asking for a moment’s pause. Wait a few seconds and try again.',
  'failure.busy.action': 'Try again',
  'failure.server':
    'NanoGPT had trouble at its end (HTTP {status}). That is not something Bookworm can fix from here — it is usually over in a minute.',
  'failure.server.action': 'Try again',
  'failure.unknown':
    'The request failed{status}. Try it again; if it keeps happening, check your key and model in settings.',
  'failure.unknown.action': 'Try again',

  // ————————————— the file a reader saves their marks to —————————————
  'marks.bookmark': 'Bookmark',
  'marks.highlight': 'Highlight',
  'marks.note': 'Kept answer',
  'marks.annotation': 'Annotation',
  'marks.sketch': 'Drawing',
  'marks.countOne': 'mark',
  'marks.countOther': 'marks',
  'marks.savedOn': 'Saved from Bookworm on {date}',
  'marks.page': 'Page {n}',
  'marks.nothing': 'Nothing was marked in this book.',

  // ————————————————————————— overlays —————————————————————————
  'overlay.settings': 'Settings',
  'overlay.support': 'Support',
  'overlay.language': 'Language',
  'overlay.close': 'Close',

  'settings.keyTitle': 'NanoGPT API key',
  'settings.keyIntro1':
    'Bookworm’s assistant runs on {link}: you pay only for the tokens you use, with no subscription.',
  // Three steps, in the order they happen. The reader is not short of an
  // explanation of what a key is; they are short of knowing there are exactly
  // three things to do.
  'settings.setup1Title': 'Open NanoGPT',
  'settings.setup1':
    'Go to {link} and sign in — create an account, or use it without one: NanoGPT works with no account at all.',
  'settings.setup2Title': 'Add some balance',
  'settings.setup2':
    'Top it up by card, Apple Pay or Google Pay, or with digital currency — Bitcoin, Monero, Solana and others. A dollar or two lasts a long time.',
  'settings.setup3Title': 'Create a key, and paste it here',
  'settings.setup3':
    'At {link}, create an API key and paste it in the box below. It is kept in this browser only, and sent only to NanoGPT.',
  // Said plainly, beside the link itself: an invitation passed off as a plain
  // URL is the kind of small dishonesty this project has no use for. It is
  // also worth something to the reader, and that half is said first.
  'settings.referral':
    'The link above is our invitation link: going through it takes 5% off every model call you ever make, for as long as the account lasts. It also returns a small share to the project — the only support Bookworm asks for.',
  'settings.keyPlaceholder': 'Paste your NanoGPT API key',
  'settings.keyLabel': 'NanoGPT API key',
  'settings.show': 'Show',
  'settings.hide': 'Hide',
  'settings.keySaved': 'Key saved on this device.',
  'settings.noKey': 'No key yet — the chat assistant is disabled.',
  'settings.checkBalance': 'Check balance',
  'settings.checking': 'Checking…',
  'settings.balance': 'Balance: {amount}',
  'settings.keyChecking': 'Trying the key…',
  'settings.saveKey': 'Save',
  'settings.keyUnsaved': 'Not saved yet — press Save to keep this key and check it.',
  'settings.keyWorks': 'Key works',
  'settings.checkKey': 'Try the key again',
  'settings.questionPrice': {
    one: 'A typical question costs about {amount} with this model — {dollar} buys about {questions} question.',
    other:
      'A typical question costs about {amount} with this model — {dollar} buys about {questions} questions.',
  },
  'settings.questionFree': 'Questions to this model are free.',
  'settings.modelDefault':
    'Bookworm starts you on GPT-4o mini: in our tests it answered questions about a book as well as models twenty times its price.',
  'settings.modelTitle': 'Model',
  'settings.modelHint':
    'This is the model every book starts with. Pin the ones you return to and they rise to the top here and in the assistant, where any book can be given a model of its own.',

  'support.lead':
    'Bookworm is free and open source; its source code lives on GitHub. Choose a request — each opens a new issue in the repository, no account data attached.',
  'support.bugLabel': 'Report a problem',
  'support.bugDesc': 'Something misbehaves — a page, a book, an answer.',
  'support.questionLabel': 'Ask a question',
  'support.questionDesc': 'Anything unclear about keys, models, or your shelf.',
  'support.featureLabel': 'Request a feature',
  'support.featureDesc': 'Tell us what the worm should learn next.',
  'support.fine': 'Free & open source · MIT · powered by NanoGPT',
  'shortcuts.title': 'Keyboard shortcuts',
  'shortcuts.inBook': 'In a book',
  'shortcuts.onShelf': 'On the shelf',
  'shortcuts.everywhere': 'Everywhere',
  'shortcuts.help': 'Show these shortcuts',
  'shortcuts.close': 'Close what is open, one layer at a time',
  'shortcuts.findOnShelf': 'Find a book on the shelf',
  'shortcuts.pageTurn': 'Turn the page',
  'shortcuts.searchBook': 'Search this book',
  'shortcuts.assistant': 'Open or close the assistant',
  'shortcuts.bookmark': 'Bookmark this page, or remove its bookmark',
  'shortcuts.notes': 'Notes and marks',
  'shortcuts.focus': 'Focus mode: the book and nothing else',
  'shortcuts.fine':
    'Keys do nothing while you are typing, and Ctrl, ⌘ and Alt keys stay with your browser.',
  'chat.save': 'Save',
  'chat.saveTitle': 'Save this conversation as a Markdown file',
  'chatExport.you': 'You',
  'chatExport.countOne': 'question',
  'chatExport.countOther': 'questions',
  'chatExport.sentWith': 'Sent with: {labels}',
  'chatExport.interrupted': 'Cut off before it finished.',
  'return.label': 'Welcome back',
  'return.lead': 'Last opened {when}',
  'return.ask': 'Remind me where I was',
  'return.dismiss': 'Not now',
  'library.stats': 'Reading stats',
  'library.review': 'Flashcards',
  'library.reviewDue': 'Flashcards due: {n}',
  'stats.title': 'Your reading',
  'stats.today': 'Today',
  'stats.week': 'Last 7 days',
  'stats.streak': 'Days in a row',
  'stats.longest': 'longest {n}',
  'stats.finished': 'Finished this year',
  'stats.chart': 'The last four weeks',
  'stats.goal': 'Daily goal',
  'stats.goalNone': 'None',
  'stats.goalMinutes': '{n} min',
  'stats.goalProgress': 'Today against your goal',
  'stats.mostRead': 'Most read',
  'stats.empty': 'Nothing counted yet. Time is counted while a book is open in front of you.',
  'stats.fine':
    'Counted only while a book is open and in front of you — not in a background tab, and not after ten minutes without a page turned. Kept in this browser.',
  'reader.translate': 'Translate into English',
  'lookup.into': 'Into English',
  'import.part': 'Part {n}',
  'reader.readAloud': 'Read aloud',
  'readAloud.pause': 'Pause',
  'readAloud.resume': 'Go on',
  'readAloud.stop': 'Stop reading aloud',
  'readAloud.back': 'Back a sentence',
  'readAloud.forward': 'On a sentence',
  'readAloud.speed': 'Speed',
  'readAloud.voice': 'Voice',
  'readAloud.voiceAuto': 'Automatic',
  'readAloud.nothing': 'There are no words to read aloud here.',
  'readAloud.failed': 'This browser could not read aloud.',
  'shortcuts.readAloud': 'Read aloud, or stop',
  'cast.tab': 'People',
  'cast.offer':
    'Keep a list of who is who as you read. After each chapter you finish, that chapter alone — never anything further on — is sent to your model to note the people in it.',
  'cast.offerPrice': 'About {amount} a chapter with your model. Turn it off at any time.',
  'cast.offerNoPrice':
    'Each chapter costs about as much as a short question. Turn it off at any time.',
  'cast.enable': 'Keep a cast list',
  'cast.resume': 'Keep adding to it',
  'cast.working': 'Reading {chapter} for people…',
  'cast.search': 'Find someone',
  'cast.firstMet': 'First met: {chapter}',
  'cast.empty':
    'The list grows as you finish chapters. Finish this one, and its people will be here.',
  'cast.catchUp': 'Add the {n} chapters you read before (≈ {amount})',
  'cast.catchUpNoPrice': 'Add the {n} chapters you read before',
  'cast.kept': '{n} chapters read for people.',
  'cast.disable': 'Stop keeping it',
  'failure.providerSaid': 'NanoGPT said: “{detail}”',
  'quiz.unwrittenCut':
    'The model ran out of room before the quiz was finished — a thinking model spends much of it thinking. Bookworm now gives this model more room: try again, or ask for fewer questions.',
  'quiz.unwrittenEmpty':
    'The model sent back nothing to play. Try again, or let it quiz you in the chat.',
  'quiz.whatWasSent': 'What the model sent',
  'quiz.tryAgain': 'Try again',
  'privacy.title': 'Where your things live',
  'privacy.lead':
    'Bookworm has no server of its own. What it keeps, it keeps in this browser, on this device; what leaves goes to NanoGPT, and only when you ask.',
  'privacy.colWhat': 'What',
  'privacy.colWhere': 'Where it is kept',
  'privacy.colLeaves': 'Does it leave your device?',
  'privacy.rowBooks': 'Books, covers, reading positions',
  'privacy.rowMarks': 'Highlights, bookmarks, kept answers',
  'privacy.rowChats': 'Conversations and what they cost',
  'privacy.rowKey': 'Your NanoGPT API key',
  'privacy.rowPassages': 'The passages you choose to send',
  'privacy.rowCovers': 'A cover, when you paint its spine',
  'privacy.inBrowser': 'In this browser (IndexedDB)',
  'privacy.inThisBrowser': 'In this browser (localStorage)',
  'privacy.notKept': 'Not kept',
  'privacy.no': 'No',
  'privacy.keyLeaves': 'Only to NanoGPT, with your questions',
  'privacy.passagesLeave':
    'To NanoGPT, only when you ask: Send, a gloss or a translation — or, if you turned on a cast list, each chapter you finish',
  'privacy.coversLeave': 'To NanoGPT’s image model, only when you paint',
  'privacy.none':
    'No analytics, no telemetry, no account, no cookies. The app, its fonts and its pictures come from Bookworm itself; the only other address it talks to is NanoGPT’s.',
  'privacy.clear':
    'Clearing this site’s data in your browser deletes everything here — save a backup first.',
  'privacy.report':
    'A problem report leaves only if you send it: Support shows the report in full before you copy it. Never your key, a title or a word of a book.',
  'privacy.licences':
    'Bookworm is MIT-licensed. The libraries and fonts it ships are listed, with their licences, in {link}.',
  'privacy.close': 'Close',
  'support.reportHint':
    'For a problem report: the app’s version, your browser and screen, how many books (not which) and the last few errors. Never your key, titles or text.',
  'support.reportShow': 'See what it contains',
  'support.reportCopy': 'Copy diagnostic report',
  'support.reportCopied': 'Copied ✓',
  'support.licences': 'Licences',
  'support.whatsNew': "What's new",
  'settings.version': 'Bookworm {version} · {commit}',

  'firstRun.lede': 'Choose the language you would like Bookworm in.',
  'firstRun.state':
    'Bookworm speaks all of these. Where a translation is still short of a word, English stands in for it.',
  'firstRun.after': 'You can change this any time from the globe in the top bar.',

  // —————————————————————————— the reader ——————————————————————————
  'reader.notFound': 'Book not found.',
  'reader.backToLibrary': 'Back to library',
  'reader.loading': 'Loading…',
  'reader.readInPages': 'Read in pages',
  'reader.scrollWholeBook': 'Scroll the whole book',
  'reader.singlePage': 'Single page',
  'reader.twoPage': 'Two-page spread',
  'reader.type': 'Text size and font',
  'reader.typeSettings': 'Text settings',
  'reader.size': 'Size',
  'reader.smaller': 'Smaller text',
  'reader.larger': 'Larger text',
  'reader.font': 'Font',
  'reader.fontBook': 'Book’s own',
  'reader.fontSerif': 'Serif',
  'reader.fontSans': 'Sans',
  'reader.focusEnter': 'Focus mode',
  'reader.moreTools': 'More tools',
  'reader.focusLeave': 'Leave focus mode',
  'reader.pageLight': 'Light page',
  'reader.pageDark': 'Dark page',
  'reader.lookUp': 'What does “{word}” mean here?',
  'reader.markPassage': 'Mark this passage',
  'reader.ink': 'Highlight ink',
  'reader.inkGroup': 'Ink',
  'reader.highlightIn': 'Highlight in {colour}',
  'reader.useInk': 'Use {colour} ink',
  'reader.highlightWith': 'Highlight · {colour}',
  'reader.inkWith': 'Ink · {colour}',
  'reader.marksPanel': 'Bookmarks, highlights and notes',
  'reader.searchBook': 'Search this book',
  'reader.bookmark': 'Bookmark',
  'reader.bookmarkAdd': 'Bookmark this spot',
  'reader.bookmarkRemove': 'Remove bookmark',
  'reader.page': 'Page ',
  'reader.editHighlight': 'Edit highlight',
  'pen.ochre': 'Ochre',
  'pen.green': 'Green',
  'pen.blue': 'Blue-black',
  'pen.oxblood': 'Oxblood',
  'pen.graphite': 'Graphite',
  'ink.done': 'Done',
  'ink.redo': 'Redo',
  'ink.undo': 'Undo',
  'ink.eraser': 'Eraser',
  'ink.bold': 'Broad nib',
  'ink.medium': 'Medium nib',
  'ink.fine': 'Fine nib',
  'ink.penIn': 'Write in {colour}',
  'ink.tools': 'Drawing tools',
  'reader.drawStop': 'Stop drawing',
  'reader.draw': 'Draw on this page',
  'reader.annotateHighlight': 'Annotate this highlight',
  'reader.pageAnnotation': 'This page’s annotation',
  'reader.annotatePage': 'Annotate this page',
  'reader.annotatePassage': 'Annotate this passage',
  'reader.recolour': 'Recolor · {colour}',
  'reader.recolourTo': 'Recolor to {colour}',
  'reader.removeHighlight': 'Remove highlight',
  'reader.sectionLabel': 'Section {n}',
  'reader.pageLabel': 'Page {n}',
  'reader.pageOf': 'Page {current} of {total}',

  // The pastel inks, named. Short words: they appear inside a tooltip.
  'ink.butter': 'Butter',
  'ink.mint': 'Mint',
  'ink.sky': 'Sky',
  'ink.rose': 'Rose',
  'ink.lavender': 'Lavender',

  // ————————————————————— pager, contents, in-book search —————————————————————
  'pager.previous': '← Previous',
  'pager.next': 'Next →',
  'pager.pageOf': 'Page {current} of {total}',
  'pager.goTo': 'Go to…',
  'pager.goToPage': 'Go to page',
  'pager.go': 'Go',
  'toc.title': 'Table of contents',
  'toc.word': 'Contents',
  'toc.chapters': 'Chapters',
  'toc.close': 'Close the contents',
  'search.title': 'Search in book',
  'search.close': 'Close search',
  'search.placeholder': 'Search this book…',
  'search.label': 'Search query',
  'search.go': 'Search',
  'search.searching': 'Searching…',
  'search.failed': 'Search failed.',
  'search.noMatches': 'No matches found.',
  'reader.pdfFailed': 'This PDF could not be opened.',
  'reader.pdfPageFailed': 'This page could not be drawn.',
  'reader.epubFailed': 'This EPUB could not be opened.',

  // ————————————————————— bookmarks, highlights, kept answers —————————————————————
  'panel.marks': 'Bookmarks, highlights and kept answers',
  'panel.marksTitle': 'Marks in this book',
  'panel.save': 'Save these marks as a markdown file',
  'panel.saveShort': 'Save as markdown',
  'panel.close': 'Close panel',
  'panel.filter': 'Filter saved items',
  'panel.all': 'All',
  'panel.bookmarks': 'Bookmarks',
  'panel.highlights': 'Highlights',
  'panel.notes': 'Notes',
  'panel.emptyAll':
    'Nothing saved yet. Bookmark your spot or highlight text in the book, then save it here.',
  'panel.emptyBookmarks': 'No bookmarks yet.',
  'panel.emptyHighlights': 'No highlights yet.',
  'panel.emptyNotes': 'No kept answers yet. Keep one from the assistant and it lands here.',
  'panel.elsewhere': { one: '{count} other mark saved', other: '{count} other marks saved' },
  'panel.goTo': 'Go to {label}',
  'panel.removeBookmark': 'Remove bookmark',
  'panel.removeHighlight': 'Remove highlight',
  'panel.removeNote': 'Remove kept answer',
  'annotate.hint': 'Ctrl/⌘ + Enter saves',
  'annotate.drawHint': 'The drawing is kept as you draw; Undo takes strokes back.',
  'annotate.noVision': 'To read handwriting into words, choose a model that reads images.',
  'annotate.reading': 'Reading…',
  'annotate.readTitle':
    'Send this drawing to the model to read your handwriting. One request, paid like a question.',
  'annotate.readWith': 'Read into words · {model}',
  'annotate.draw': 'Draw',
  'annotate.write': 'Write',
  'annotate.delete': 'Delete annotation',
  'annotate.cancel': 'Cancel',
  'annotate.save': 'Save',
  'annotate.placeholder': 'What came to mind here?',
  'annotate.field': 'Your annotation',
  'annotate.title': 'Annotation',
  'panel.annotateHighlight': 'Annotate',
  'panel.editAnnotation': 'Edit',
  'panel.removeAnnotation': 'Remove annotation',
  'panel.emptyAnnotations':
    'No annotations yet. Write one on a page, or on a passage you have chosen.',
  'panel.annotations': 'Annotations',
  'panel.remove': 'Remove',
  'panel.expand': 'Expand',
  'panel.collapse': 'Collapse',
  'panel.askAbout': 'Ask about this',
  'cite.button': 'Copy as citation',
  'cite.copied': 'Copied',
  'cite.failed': 'Could not copy',
  'cite.details': 'Details for citing…',
  'cite.detailsNote': 'Used in every citation of this book, in place of what its file says.',
  'cite.publisher': 'Publisher',
  'cite.year': 'Year',
  'cite.edition': 'Edition',
  'cite.editionPlaceholder': 'e.g. 2nd',
  'cite.save': 'Save',

  // —————————————————————————— a word looked up ——————————————————————————
  'lookup.of': 'Meaning of {word}',
  'lookup.close': 'Close',
  'lookup.working': 'Looking it up…',
  'lookup.askMore': 'Ask the book about this',

  // ————————————————————————— the assistant —————————————————————————
  'chat.open': 'Ask the book',
  'chat.close': 'Close the assistant',
  'chat.resize': 'Resize the assistant',
  'chat.spoilersOn': 'spoilers on',
  'chat.spoilerSafe': 'spoiler-safe',
  'chat.clear': 'Clear',
  'chat.clearTitle': 'Clear this conversation',
  'chat.toSide': 'Move to the side',
  'chat.toBottom': 'Lay across the bottom',
  'chat.lede':
    'Ask anything about this book — or start with one of these. What travels with your question is set just above; nothing else leaves your device.',
  'chat.placeholder': 'Ask about this book…   (Enter to send, Shift+Enter for a new line)',
  // No keyboard hint where there is no keyboard: on a phone the
  // parenthetical is three lines of placeholder nobody can act on.
  'chat.placeholderTouch': 'Ask about this book…',
  'chat.send': 'Send',
  'chat.confirmSend': 'Send · {amount}: confirm',
  'chat.confirmShort': 'Confirm · {amount}',
  'chat.estimateMax':
    'About {amount} with a typical answer; at most {max} if it runs to its full length.',
  'settings.capLabel': 'Ask me first when a question would cost more than',
  'settings.capHint':
    'Over this, the button shows the price and needs a second press. Leave it empty never to be asked.',
  'settings.explainLabel': 'How the assistant explains',
  'settings.explainSimple': 'Simple',
  'settings.explainDetailed': 'Detailed',
  'settings.explainSimpleHint': 'Plain, everyday words, with an example where it helps.',
  'settings.explainDetailedHint': 'In depth, with the proper terms, the reasoning and the context.',
  'chat.stop': 'Stop',
  'chat.stopTitle': 'Stop and keep what has arrived',
  'chat.dropSelection': 'Don’t send the highlighted passage',
  'chat.remove': 'Remove',
  'chat.visitSpend': 'this visit {amount}',
  'chat.visitSpendTitle':
    'What the questions about this book have cost since you opened it this time',
  'chat.sends': 'Sends',
  'chat.scopeNone': 'Nothing but the question',
  'chat.scopeSelection': 'The highlighted passage',
  'chat.scopeSectionPage': 'This page',
  'chat.scopeSectionChapter': 'This chapter, up to here',
  'chat.scopeSoFar': 'Everything I’ve read',
  'chat.scopeWhole': 'The whole book · spoilers',
  'chat.scopeShortNone': 'Question only',
  'chat.scopeShortSelection': 'Passage',
  'chat.scopeShortPage': 'Page',
  'chat.scopeShortChapter': 'Chapter',
  'chat.scopeShortSoFar': 'So far',
  'chat.scopeShortWhole': 'Whole book',
  'chat.estimate': 'Estimated size and price of this message',
  'chat.overBudget': 'Larger than this model can take — the tail will be trimmed.',
  'chat.wontFit': 'won’t fit · ',
  'chat.tokens': 'tokens',
  'chat.model': 'Model',
  'chat.notesChip': 'Your annotations ({count})',
  'chat.withNotes': 'With my annotations ({count})',
  'chat.modelForBook': 'Model for this book',
  'chat.modelDefault': 'Default',
  'chat.modelNoneYet': 'none chosen yet',
  'chat.selectionLabel': 'Highlighted text',
  'chat.trimmed': 'That scope did not fit the model; the tail was trimmed.',
  'chat.historyTrimmed': {
    one: 'Each question carries the last exchange of this conversation, not the earlier ones.',
    other:
      'Each question carries the last {count} exchanges of this conversation, not the earlier ones.',
  },
  'chat.noText': 'Could not read the book text; sending the question on its own.',
  'chat.unreadable':
    'This book has no text the assistant can read — it looks like a scan, pages of pictures. Its answers cannot come from these pages; you can still ask with “Nothing but the question”.',
  'chat.noTextHere':
    'There is no text on this page the assistant can read — a picture, or a scanned page. Choose a wider scope, or ask with “Nothing but the question”.',
  'chat.keptAnswer': 'Kept answer',

  // The four things a reader actually wants from a book that can talk. Only
  // the buttons are translated: what is SENT to the model stays in English,
  // where models follow instructions best, and the answer comes back in the
  // reader's language because the system prompt says so.
  'opening.recap': 'Where was I?',
  'opening.explain': 'Explain this passage',
  'opening.summary': 'Make a summary',
  'opening.who': 'Who is this again?',
  'opening.quiz': 'Quiz me',
  'opening.cards': 'Flashcards',
  'opening.meaning': 'What does this mean here?',
  'opening.plain': 'Say it plainly',
  'opening.scene': 'Set the scene',
  'opening.notice': 'What should I notice?',
  'opening.threads': 'Threads still open',
  'opening.overall': 'What did it add up to?',
  'opening.words': 'Words to know',
  'opening.context': 'Background',
  'opening.ponder': 'Questions to think about',
  'opening.timeline': 'What happened, in order',

  // ————————————————————————— setting up a quiz —————————————————————————
  'quiz.setup': 'Set up a quiz',
  'quiz.title': 'Quiz me',
  'quiz.lede': 'on what you have read',
  'quiz.close': 'Close the quiz setup',
  'quiz.howMany': 'How many',
  'quiz.count': 'Number of questions',
  'quiz.overWhat': 'Over what',
  'quiz.estimate': 'Estimated size and price of this quiz',
  'quiz.playAgain': 'Play again',
  'quiz.timeUp': 'Time’s up',
  'quiz.summaryTimed': '{n} s each',
  'quiz.timerHint':
    'per question — when it runs out, what you typed is answered, or the question counts as missed',
  'quiz.timerSeconds': '{n} s',
  'quiz.timerOff': 'Off',
  'quiz.timerTitle': 'Timer',
  'quiz.formatTitle': 'Kind of question',
  'quiz.formatMixed': 'A mix',
  'quiz.formatMixedHint': 'mostly multiple choice, with some of every other kind',
  'quiz.formatChoice': 'Multiple choice',
  'quiz.formatChoiceHint': 'four options, one right — marked at once',
  'quiz.formatTrueFalse': 'True or false',
  'quiz.formatTrueFalseHint': 'a statement about the book to judge — marked at once',
  'quiz.formatGap': 'Fill the gap',
  'quiz.formatGapHint': 'a real line from the book with a word missing',
  'quiz.formatOpen': 'Open answer',
  'quiz.formatOpenHint': 'you answer in your own words; the assistant reads it',
  'quiz.levelTitle': 'How hard',
  'quiz.levelGentle': 'Gentle',
  'quiz.levelGentleHint': 'what you will remember from a first read',
  'quiz.levelStandard': 'Standard',
  'quiz.levelStandardHint': 'some straightforward, some that need a moment',
  'quiz.levelSearching': 'Searching',
  'quiz.levelSearchingHint': 'details, inferences and connections',
  'quiz.focusTitle': 'About what',
  'quiz.focusEvents': 'What happens',
  'quiz.focusEventsHint': 'events and the order of things',
  'quiz.focusWhy': 'Why',
  'quiz.focusWhyHint': 'motives, causes, what is implied',
  'quiz.focusCharacters': 'Characters',
  'quiz.focusCharactersHint': 'who they are and how they change',
  'quiz.focusQuotes': 'Quotes',
  'quiz.focusQuotesHint': 'a line is quoted; you place it',
  'quiz.focusThemes': 'Themes',
  'quiz.focusThemesHint': 'the ideas the book is concerned with',
  'quiz.focusWords': 'Words',
  'quiz.focusWordsHint': 'vocabulary from the text, in context',
  'quiz.optionsTitle': 'While you play',
  'quiz.hints': 'Offer hints',
  'quiz.hintsHint': 'a nudge on each question, if you want one',
  'quiz.cite': 'Show the passage',
  'quiz.citeHint': 'after each answer, the line it rests on and a way to turn to it',
  'quiz.noteTitle': 'Anything else?',
  'quiz.notePlaceholder': 'e.g. only about Elizabeth — or: like a pub quiz',
  'quiz.seeRequest': 'See the instruction that is sent',
  'quiz.summary': {
    one: '{count} question · {format} · {level}',
    other: '{count} questions · {format} · {level}',
  },
  'quiz.newTab': 'New quiz',
  'quiz.historyTab': 'Played ({n})',
  'quiz.historyEmpty':
    'Every quiz you finish on this book is kept here, to look back on and play again.',
  'quiz.historyQuestions': {
    one: '{count} question',
    other: '{count} questions',
  },
  'quiz.historyScore': '{points} of {out}',
  'quiz.keepInNotes': 'Keep in notes',
  'quiz.keptInNotes': 'In your notes',
  'quiz.historyRemove': 'Remove from the history',
  'quiz.historyStopped': 'Stopped at {at} of {out}',
  'quiz.carryOn': 'Carry on',
  'cards.title': 'Flashcards',
  'cards.lede': 'Cards to keep, that come back just before you would forget them.',
  'cards.deckTab': 'This book ({n})',
  'cards.newTab': 'New cards',
  'cards.howMany': 'How many cards',
  'cards.notePlaceholder': 'e.g. only the dates',
  'cards.write': 'Write the cards',
  'cards.cancel': 'Cancel',
  'cards.writing': 'Writing your cards…',
  'cards.stop': 'Stop',
  'cards.drafted': 'Written: {n}. Untick any you don’t want to keep.',
  'cards.keep': 'Keep ({n})',
  'cards.discard': 'Discard',
  'cards.unwritten':
    'The cards came back in a form Bookworm can’t read. Try again, or choose another model.',
  'cards.tryAgain': 'Try again',
  'cards.kept': 'Kept: {n}. They are due now.',
  'cards.deckSummary': 'Cards: {n} · due now: {due}',
  'cards.review': 'Review',
  'cards.start': 'Start',
  'cards.hideAnswers': 'Hide answers',
  'cards.remove': 'Remove this card',
  'cards.deckEmpty': 'No cards for this book yet — write some under New cards.',
  'review.title': 'Flashcards',
  'review.of': '{at} of {out}',
  'review.show': 'Show the answer',
  'review.howWell': 'How well did you know it?',
  'review.again': 'Didn’t know',
  'review.hard': 'Barely',
  'review.good': 'Knew it',
  'review.easy': 'Easily',
  'review.inMinutes': '{n} min',
  'review.inDays': '{n} d',
  'review.inMonths': '{n} mo',
  'review.inYears': '{n} y',
  'review.openBook': 'Open the book there',
  'review.remove': 'Remove this card',
  'review.done': 'Done for now — reviewed: {n}.',
  'review.nothing': 'Nothing is due. Each card comes back on its own day.',
  'quiz.historyClear': 'Remove all',
  'quiz.historyClearConfirm':
    'Remove all {n} quizzes on this book? Any kept in your notes stay there.',
  'quiz.spoilerWarn':
    'This quiz can ask about anything in the book, including what you have not reached.',
  'quiz.cancel': 'Cancel',
  'quiz.start': 'Start the quiz',
  'quiz.writing': 'Writing your quiz…',
  'quiz.stop': 'Stop',
  'quiz.unwritten':
    'This model did not write the quiz in a form Bookworm can play. It can still quiz you in the chat.',
  'quiz.askInChat': 'Quiz me in the chat',
  'structured.tryWith': 'Try with {model}',
  'structured.otherModel': 'Another model',
  'structured.failedBefore': '{model} couldn’t write this in a form Bookworm can use last time.',
  'structured.useInstead': 'Use {model} this time',
  'structured.usingInstead': 'Using {model} this time',
  'quiz.closeQuiz': 'Close',
  'quiz.progress': 'Question {n} of {total}',
  'quiz.scoreSoFar': '{points} right',
  'quiz.true': 'True',
  'quiz.false': 'False',
  'quiz.gapPlaceholder': 'The missing word',
  'quiz.openPlaceholder': 'Your answer',
  'quiz.answer': 'Answer',
  'quiz.hint': 'Hint',
  'quiz.marking': 'Reading your answer…',
  'quiz.selfMarkLead': 'This one could not be marked — how did you do?',
  'quiz.selfRight': 'I had it',
  'quiz.selfWrong': 'I didn’t',
  'quiz.right': 'Right',
  'quiz.partly': 'Partly right',
  'quiz.wrong': 'Not quite',
  'quiz.answerWas': 'The answer: {answer}',
  'quiz.passage': 'Show me the passage',
  'quiz.next': 'Next question',
  'quiz.finish': 'See my score',
  'quiz.doneTitle': '{points} out of {out}',
  'quiz.doneAll': 'Every one right.',
  'quiz.missedTitle': 'Worth another look',
  'quiz.retryMissed': 'Try the ones I missed',
  'quiz.keep': 'Keep this quiz',
  'quiz.kept': 'Kept — play it again from your notes',
  'quiz.newQuiz': 'Another quiz',
  'quiz.noteHead': 'Quiz — {points} out of {out}',
  'quiz.noteLabel': 'Quiz · {place}',
  'quiz.scopeSection': 'This chapter',
  'quiz.scopeSectionHint': 'what you are reading now',
  'quiz.scopeSoFar': 'Everything I’ve read',
  'quiz.scopeSoFarHint': 'up to where you are',
  'quiz.scopeWhole': 'The whole book',
  'quiz.scopeWholeHint': 'spoilers — including what you have not reached',

  // ————————————————— a message in the conversation —————————————————
  'message.goTo': 'Go to {label}',
  'message.kept': 'Kept in your marks',
  'message.keep': 'Keep this answer with your marks',
  'message.you': 'You',
  'message.copy': 'Copy',
  'message.copied': 'Copied',
  'message.copyTitle': 'Copy this answer',
  'message.keepShort': 'Keep',
  'message.keptShort': 'Kept',
  'message.answering': 'Answering…',
  'chat.panelLabel': 'Book assistant',
  'model.order': 'Order',
  'model.houses': 'Houses',
  'model.favourites': 'Favourites',
  'model.elsewhere': 'Elsewhere',
  'model.allModels': 'All models',
  'model.sort.house': 'By house',
  'model.sort.name': 'By name',
  'model.sort.cheapest': 'Cheapest',
  'model.sort.priciest': 'Priciest',
  'message.interrupted':
    'Cut off — the connection dropped before this answer finished. Try again to ask once more.',
  'spend.estimated':
    'Includes estimates for answers that were stopped or cut off before NanoGPT reported their cost.',

  // ———————————————————————— choosing a model ————————————————————————
  'model.choose': 'Choose a model',
  'model.list': 'Models',
  'model.searchPlaceholder': 'Search models…',
  'model.search': 'Search models',
  'model.close': 'Close the model list',
  'model.favourite': 'A favourite',
  'model.addFavourite': 'Add to favourites',

  // ————————————————————— searching the whole shelf —————————————————————
  'shelf.title': 'Search the shelf',
  'shelf.label': 'Search every book, and everything you marked',
  'shelf.placeholder': 'A title, a name, a sentence you remember…',
  'shelf.hint':
    'Type two letters or more. Titles, authors and everything you have marked answer as you type; the books themselves are read when you ask.',
  'shelf.books': 'Books',
  'shelf.marks': 'Your marks',
  'shelf.passages': 'In the books',
  'shelf.nothing':
    'Nothing on the shelf goes by that name, and nothing you marked says it. The words may still be inside a book.',
  'shelf.deep': 'Search inside every book',
  'shelf.deepRunning': 'Reading the books…',
  'shelf.progress': { one: '{done} of {count} book', other: '{done} of {count} books' },
  'shelf.unreadable': 'Could not read: {titles}.',

  // ————————————————————————— the landing film —————————————————————————
  // Each headline leans on ONE word, which is drawn with a hand-made swash
  // under it. `{swash}` is where that word goes — put it wherever your
  // language wants it, and write the word itself in the matching …Word key.
  'landing.tag': 'Of the many creatures a book may hold, only one {swash}.',
  'landing.tagWord': 'answers',
  'landing.descend': 'descend',

  'landing.importHead': 'Every library deserves a {swash}; yours finally has one.',
  'landing.importWord': 'librarian',
  'landing.importBody':
    'Bring your PDFs and EPUBs and read each one with a personal LLM at your side — a librarian for a single book, ready to talk about it whenever you are.',

  'landing.readHead': 'To read is to dream with your {swash} open.',
  'landing.readWord': 'eyes',
  'landing.readBody':
    'Bookmarks, highlights, discussions with your personal LLM assistant, everything saved. Each book remembers exactly where you left the dream.',

  'landing.contextHead': 'Half the adventure is not knowing what the next page {swash}.',
  'landing.contextWord': 'holds',
  'landing.contextBody':
    'Choose a sentence, a chapter, everything read so far or the entire book, and let your LLM assistant answer your questions with this as the base. You draw the line, and nothing beyond your selection is ever revealed to your LLM assistant.',

  'landing.groundHead': 'Nothing is answered that your pages did not {swash}.',
  'landing.groundWord': 'write',
  'landing.groundBody':
    'Your question travels with the very passage that raised it, and the reply is drawn from those lines — your book’s actual words, not a summary from somewhere else.',

  'landing.mindsHead': 'One book, many {swash} to read it with.',
  'landing.mindsWord': 'minds',
  'landing.mindsBody':
    'Bring a small NanoGPT key and choose among many minds — a different one for each book, if you like. You pay by the token, never by the month.',

  'landing.converseHead': 'A book read twice is two books; a book {swash} is a thousand.',
  'landing.converseWord': 'questioned',
  'landing.converseBody':
    'Converse, dispute, demand a quiz on last night’s chapter — the conversation is saved inside the book.',

  'landing.costHead': 'In this market, every answer shows its {swash}.',
  'landing.costWord': 'receipt',
  'landing.costBody1': 'Every reply is priced ',
  'landing.costEm': 'to the fraction of a cent',
  'landing.costBody2':
    ' and tallied per book, your balance always in sight. No subscription — only the tokens you spend.',

  'landing.closeHead': 'Somewhere on your shelf, a worm is {swash} of you.',
  'landing.closeWord': 'dreaming',
  'landing.openLibrary': 'Open your library',
  'landing.readSource': 'Read the source',
  'landing.fine': 'Free & open source · MIT · powered by NanoGPT',
  'landing.filmAlt': 'A glowing open book alone in darkness',

  // ————————————————————— a newer Bookworm is waiting —————————————————————
  // Shown only when a new version has been fetched and is waiting to take
  // over. It is an offer, never an announcement of something already done.
  'update.ready': 'A new version of Bookworm is ready.',
  'update.take': 'Reload',
  'update.taking': 'Reloading…',
  'update.later': 'Not now',
  'update.whatsNew': 'New in {version}:',
  'update.allChanges': 'All changes',
  'database.waiting':
    'Bookworm is being updated. Close Bookworm in your other tabs or windows to finish — your library opens as soon as they are closed.',
  'database.superseded':
    'Bookworm was updated in another tab. Reload this one to keep reading — until then, nothing here can be saved.',
  'database.reload': 'Reload',

  // ———————————————————————— the first-run tour ————————————————————————
  // The tour points at ROWS, not buttons: one card per row, with a line for
  // each control in it. Keep the lines short — they are read at a glance,
  // beside the thing they describe.
  // ————————————————————— living on the device —————————————————————
  // Said once, under the nav, and then only ever in settings. A browser hands
  // over the install dialogue unannounced and exactly once; this is the app
  // asking in its own words rather than letting a strip of browser chrome ask
  // over the book.
  'install.hint': 'Bookworm can live on this device like an app.',
  // The same offer where there is no button to make it with.
  'install.hintByHand':
    'Bookworm can live on this device like an app: Share, then “Add to Home Screen”.',
  'install.action': 'Install',
  'install.dismiss': 'Not now',
  'install.title': 'Install Bookworm',
  'install.settingsHint':
    'Installed, it opens in a window of its own and keeps working with no connection. Your books do not move: they are already on this device.',
  'install.already': 'Bookworm is installed on this device.',
  'install.manual':
    'Your browser keeps this in its own menu: an install icon at the end of the address bar, or on an iPhone or iPad, Share and then “Add to Home Screen”.',

  'tour.next': 'Next',
  'tour.back': 'Back',
  'tour.skip': 'Skip the tour',
  'tour.finish': 'Done',
  'tour.count': '{n} of {total}',
  'tour.settingsTitle': 'The tour',
  'tour.settingsHint':
    'A walk through the shelf and the reader, pointing at each row of controls in turn. It runs once on a first visit; from here you can run it again whenever you like.',
  'tour.settingsButton': 'Take the tour',

  // The first card is a question: the long way round, or the short one. Keep
  // both answers to a line — they are read standing in a doorway.
  'tour.choose.title': 'Welcome to Bookworm',
  'tour.choose.lead':
    'Your books live on this device, and each one comes with an assistant that has read it. Two ways to begin:',
  // A name and a number of steps, and nothing else: the two buttons are read
  // in the second before a reader decides, and a sentence in each is a
  // sentence neither of them gets.
  'tour.choose.quickTitle': 'Quick start',
  'tour.choose.fullTitle': 'The whole tour',
  'tour.choose.steps': '{n} steps',

  'tour.quick.shelf.title': 'This is your shelf',
  'tour.quick.shelf.b1': 'Adds books — any PDF, EPUB, text or Markdown file on your device.',
  'tour.quick.shelf.b2': 'A cover opens the book, and underneath it is how far in you are.',
  'tour.quick.shelf.b3':
    'Everything stays on this device. Nothing is uploaded, and there is no account.',

  'tour.quick.chat.title': 'The book, and the assistant',
  'tour.quick.chat.b1':
    'Every book opens with the LLM assistant’s chat beside it: ask about a passage, a chapter, or the whole thing.',
  'tour.quick.chat.b2':
    'The dropdown “Sends” decides how much of the book travels with your question — send only what you have read and nothing later can be spoiled.',
  'tour.quick.chat.b3': 'Beside it, the price of the answer, worked out before you send it.',

  'tour.quick.key.title': 'Three steps to a working assistant',
  'tour.quick.key.b1': 'Open NanoGPT and sign in — or use it without an account, which it allows.',
  'tour.quick.key.b2':
    'Add a little balance: card, Apple Pay or Google Pay, or Bitcoin, Monero, Solana and others.',
  'tour.quick.key.b3':
    'Create an API key and paste it into the key box, then Save. You are done — the assistant answers from then on.',
  'tour.quick.key.b4':
    'Our invitation link takes 5% off every model call, forever. It is the link in step one.',

  'tour.welcome.title': 'Welcome to Bookworm',
  'tour.welcome.b1':
    'Your books live on this device, in this browser. Nothing is uploaded, and there is no account.',
  'tour.welcome.b2':
    'Each book comes with an assistant that has read it — it answers from your pages, not from somewhere else.',
  'tour.welcome.b3':
    'We have put a short book on your shelf to try all this on. Remove it whenever you like.',

  'tour.controls.title': 'The shelf’s controls',
  'tour.controls.b1': 'Adds books — any PDF, EPUB, text or Markdown file on your device.',
  'tour.controls.b2': 'Switches between big covers and covers with details.',
  'tour.controls.b3': 'Searches every book at once, and everything you have marked in them.',
  'tour.controls.b4': 'Sorts the shelf: reading, finished, date added, format.',
  'tour.controls.b5':
    'Export your whole library to a file, and read one back — your books, marks and conversations together.',

  'tour.card.title': 'A book on the shelf',
  'tour.card.b1': 'The cover opens it. A book with no cover art gets one drawn from its title.',
  'tour.card.b2': 'Underneath it: how far in you are.',
  'tour.card.b3':
    'From there you can mark it finished, put it on a shelf of your own, or remove it.',

  'tour.nav.title': 'The top bar',
  'tour.nav.b1': 'Opens support — every link opens an issue on GitHub.',
  'tour.nav.b2': 'Changes the language, any time.',
  'tour.nav.b3': 'Switch between light and dark.',
  'tour.nav.b4': 'Holds your NanoGPT key, your model, and this tour if you want it again.',

  'tour.open.title': 'Let’s open it',
  'tour.open.b1': 'Press Next and we will go inside the book, where most of Bookworm lives.',

  'tour.toolbar.title': 'The reader’s tools',
  'tour.toolbar.b1':
    'Pages side by side, or one at a time — on a phone, a single strip you scroll.',
  'tour.toolbar.b2': 'Sets the size and the typeface.',
  'tour.toolbar.b3': 'Hides everything but the book.',
  'tour.toolbar.b4': 'Lights the page itself, apart from the app around it.',
  'tour.toolbar.b5': 'Chooses your highlighter, and marks the passage you have selected.',
  'tour.toolbar.b6': 'Everything you have saved in this book, and a search through it.',

  'tour.page.title': 'Your place in the book',
  'tour.page.b1': 'Pull its chain to bookmark this spot. Pull it again to remove the bookmark.',
  'tour.page.b2': 'The corner folds over when a page is bookmarked.',
  'tour.page.b3':
    'Above the page: the book’s name, where you are in it, and what it has cost you so far.',

  'tour.selection.title': 'Select any words',
  'tour.selection.b1': 'Highlight a passage and this offers five colours for it.',
  'tour.selection.b2':
    'Select a single word and this appears beside it: ask what it means, here, in this sentence.',
  'tour.selection.b3': 'Tap the left or right edge of the page to turn it. Swipe works too.',

  'tour.pager.title': 'Moving through it',
  'tour.pager.b1':
    'Previous and Next, or the arrow keys — on a phone, a tap or a swipe at the page’s edge.',
  'tour.pager.b2': 'Contents lists the chapters and shows your current position.',
  'tour.pager.b3': 'In a PDF you can also type a page number and jump straight to it.',

  'tour.assistant.title': 'Ask the book',
  'tour.assistant.b1':
    'It answers from the pages you send it — a passage, this chapter, everything you have read, or the whole book.',
  'tour.assistant.b2':
    'Spoilers are yours to allow: send only what you have read and nothing later can be revealed.',
  'tour.assistant.b3':
    'Every answer is priced to the fraction of a cent, before you send the request.',

  'tour.chat.title': 'This is the assistant',
  'tour.chat.b1':
    'I have opened the chat so you can see it: the conversation above, the box you write in below, and the book still there beside it.',
  'tour.chat.b2':
    'Under the box, “Sends” decides how much of the book travels with your question, and beside it, the total cost — ready for you to check the price before you hit send.',
  'tour.chat.b3':
    'The model is chosen per book, so a difficult one can be given a better reader than a light one.',
  'tour.chat.b4':
    'Drag the edge to give the book more room, or move the panel to the side; the header keeps your place in the book and says whether spoilers are allowed.',
  'tour.chat.b5':
    'It is empty until you have a NanoGPT key — nothing is sent, and nothing is charged, until you ask something.',

  'tour.done.title': 'That is the end of the tour',
  'tour.done.b1': 'The book you were just in waits here, at the page you left.',
  'tour.done.b2':
    'To talk to a book you will need a NanoGPT key — the settings menu accessible from the top explains how, this tour can also be taken again through there if you need to. Enjoy your stay!',

  // —————————————————— the short book the tour brings ——————————————————
  // A book, not an instruction manual: it is there to be read, marked and
  // asked about. Translate it as prose — it is the first thing a reader sees
  // inside the reader, and it should sound like a book in their language.
  'sample.title': 'The Worm in the Library',
  'sample.author': 'A resident worm',
  'sample.ch1.title': 'In which a worm is introduced',
  'sample.ch1.p1':
    'There was once a worm who lived in a library, which is a common enough arrangement and rarely remarked upon. He had been born between the endpapers of an atlas and had eaten his way outward in every direction, so that by the time he was grown he knew the shape of the world without ever having seen any of it.',
  'sample.ch1.p2':
    'The librarians never troubled him. Worms are quiet tenants, and this one paid his rent by keeping the paper from growing too still. He had opinions about every book he had passed through, and no one at all to tell them to.',
  'sample.ch1.p3':
    'This is the ordinary tragedy of a reading life, and it is not usually thought of as a tragedy at all: you finish a book, you close it, and the only person who has read exactly what you have read is you.',
  'sample.ch2.title': 'In which a book answers back',
  'sample.ch2.p1':
    'One evening — and it is always one evening, in stories of this kind — the worm reached the last page of a long novel and found, written under the final line, a question. Not a printed question. A question addressed to him, about the book he had just finished.',
  'sample.ch2.p2':
    'He answered it, because it would have been rude not to. The book answered his answer. They argued about the middle chapters until the reading lamps went out, and by morning the worm understood the novel rather better than its author had.',
  'sample.ch2.p3':
    'It was not that the book knew more than he did. It knew exactly what he knew — it had only the same pages he had — but it was willing to be asked, and no book had ever been willing before.',
  'sample.ch3.title': 'In which you are, apparently, expected',
  'sample.ch3.p1':
    'The worm has been in the library a long while now, and he has grown used to being asked things. What he has never grown used to is how much a book will give up when someone finally puts a question to it.',
  'sample.ch3.p2':
    'So: this is a book. It is short, and it is yours, and you may delete it the moment it has served its purpose. But while you are here — highlight a line of it, bookmark this page, and ask it something. That is the whole of what Bookworm is for.',

  'landing.medallion':
    'Bookworm medallion: a worm tied into an endless knot, hung as a gold charm with a tassel',
  'library.arrangeTopics': 'Arrange books on shelves by topic',
  'library.arrangeAll': 'Show all books together',
  'library.newShelfFirst': 'Make a shelf for your books',
  'card.shelves': 'Shelves',
  'shelves.loose': 'Not on a shelf',
  'shelves.count': { one: '{count} book', other: '{count} books' },
  'shelves.edit': 'Edit',
  'shelves.editNamed': 'Edit the “{name}” shelf',
  'shelves.fold': 'Fold away the “{name}” shelf',
  'shelves.unfold': 'Open the “{name}” shelf',
  'shelves.empty': 'No books on this shelf yet.',
  'shelves.fill': 'Put books on it',
  'shelves.new': 'New shelf',
  'shelves.newPlaceholder': 'Fiction, Poetry, To read…',
  'shelves.make': 'Make shelf',
  'shelves.rename': 'Name',
  'shelves.save': 'Save',
  'shelves.books': 'Books on this shelf',
  'shelves.moveUp': 'Move up',
  'shelves.moveDown': 'Move down',
  'shelves.remove': 'Remove shelf',
  'shelves.removeConfirm': 'Press again — the books stay',
  'shelves.done': 'Done',
  'shelves.forBook': 'Shelves',
  'shelves.addNew': 'Add',
  'shelves.suggested': 'Found in the book',
  'shelves.noneYet': 'No shelves yet. Name one below.',
  'shelf.summaryBooks': { one: '{count} book', other: '{count} books' },
  'shelf.found': { one: '{count} place', other: '{count} places' },
  'shelf.booksFound': 'Books with answers',
  'shelf.back': 'All books',
  'shelf.kindBook': 'Title or author',
  'shelf.kindMark': 'Your mark',
  'shelf.kindPassage': 'In the text',
} satisfies Catalogue

export default en
