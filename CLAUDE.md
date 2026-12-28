# Mum-o-lingo — working notes

A personal Spanish (es-ES) pronunciation trainer for one specific beginner,
Mum: five-minute lessons, Duolingo-flavoured UI, real pronunciation scoring.
You hear a native model, record yourself, and the app shows where the two
differ. Not for release; the audience is exactly two people, on iPhones.

`README.md` is for the people using it. This file is for whoever works on it.
It is deliberately short: the rules, the map, and an index. The reasoning
behind every feature is in `notes/` — read the relevant file before changing
that feature.

---

## Rules

1. **The phone runs the GitHub Pages build of `main` and nothing else.**
   Deployment is Pages from `main`/`docs`. Work goes in through a pull request
   (use `.github/pull_request_template.md`); until it is on `main` nobody can
   try it.
2. **Bump both version strings on any change under `docs/`**: `VERSION` in
   `docs/js/version.js` (`vNN`) and in `docs/sw.js` (`mumolingo-vNN`) — and
   the `--css-version` marker at the end of `docs/app.css` (`stale-css`
   check fails if it lags). Read
   `main`'s values when you merge and bump past them. A change that ships
   nothing to the phone (this file, `notes/`, `tools/`) needs no bump.
3. **Say the two version numbers** in the pull request and again when you
   report the work done — `js/version.js` first, then `sw.js`'s. Settings →
   *Version* (Running / Installed) is checked against them.
4. **A new file under `docs/js/` must be added to `SHELL` in `docs/sw.js`**,
   or the app breaks offline.
5. **Don't undo the service worker's two guards**: precaching with
   `cache: "reload"`, and network-first navigations. `notes/project.md`.
6. **`docs/js/content.js` is hand-written here** — no generator. **Phrase ids
   are stable** and referenced by saved attempts: never renumber, append
   (array position is what displays). `notes/content.md`.
7. **There is no Worker in this repo.** Every AI call goes to the Worker in
   `dbFSProductions/listen-record-learn`, shared by three apps. It validates
   what it is sent: anything calling `/complete-card` sends `deck`,
   `languageCode` and `languageName`; anything built for `chatContext` needs
   `language` and `deck`. A feature that needs a new endpoint needs a change
   and a deploy over there first.
8. **No build step, no `package.json`, no dependencies in the repo.** Vanilla
   ES modules loaded by the browser. Tooling (Playwright, acorn, ESLint) is
   installed outside it.
9. **Never commit a key.** The Azure key and the assistant passcode live only
   in localStorage. Anything touching Azure or the Worker is tested against
   fakes — say so plainly when reporting.
10. **The three sister apps share one browser origin** (`github.io` paths, not
    subdomains). The `STORE` keys, `DB_NAME`, the cache name in `sw.js` and
    the two cache-prefix reads in the version panel (`settings.js`) are all
    prefixed `mumolingo`; never read or write another prefix.
11. **Run the checks before merging**: `tools/checks/run.sh`. Add to them when
    you add a feature.
12. **Report honestly.** "Passes headless against a fake" is not "works on the
    phone". Name what was not tried.

---

## The map

```
docs/                 The PWA. GitHub Pages serves this folder from main.
  index.html          The shell. All UI is rendered from JS into #view.
  app.css             The one stylesheet. Palette shared with the sister apps.
  sw.js               Service worker: precache list (SHELL) and VERSION.
  js/                 See the table below.
  vendor/             Azure Speech SDK, fonts. Vendored on purpose.
tools/checks/         Headless checks (Playwright). run.sh runs them all.
tools/split-app/      The script and config that split app.js at v29.
notes/                Why things are the way they are. Indexed below.
```

### `docs/js/`

`app.js` was one 4,600-line file until v28. It is now the entry point and one
module per page. Older notes that say "in app.js" mean one of these.

| file | what is in it |
|---|---|
| `app.js` | Entry point. Boot (loads every store), `render()` — the dispatcher that picks a page from `state` — `goHome()`, and the one delegated click listener on `#view`. |
| `core.js` | Shared by everything: `view`, `state`, `player`, `esc`, `toast`, sheets, `armDelete`, `sayAloud`, `noVoice`, `starButton`, `homeLink`, `stopEverything`, `normaliseSentence`, `PASS_GREAT` / `PASS_OK`, the icons and the parrot. **Imports no page module.** |
| `path.js` | The home tiles and the path: `renderPath(section)`, `TILE_UNITS`, `PRACTICE`, `SECTION_TITLES`, the generated units (Lo tuyo, Sobre mí, Your words), `pathUnits` / `unitsFor` / `allUnits`, `findLesson`. |
| `match.js` | Match, the pairs game (ported from Deb-o-lingo, without her prizes). |
| `build.js` | Build, the sentence game (ported from Deb-o-lingo at v38): frames from `FRAMES` in `content.js` filled with Palabras nouns; *Now say it* under a built line (from Xerra, v42). |
| `setup.js` | Setup (ported from Dad-o-lingo at v38): the three steps, the `MUM1-` setup code, every check and its fix-it message. The keys are entered here and nowhere else. |
| `drill.js` | `startLesson`, `startPractice`, `startReview` / `reviewToday`, `loadPhrase`, `renderDrill`, level two, the past-tense gate, recording, the banner, `deletePhrase`, `renderComplete`. |
| `score.js` | After an attempt: the comparison, the score card, the waveform and pitch canvases. |
| `ask.js` | `cardChatPanel` (the ask box in the drill, the sheet and the Add review), `chatContext`, the kept notes. |
| `replies.js` | "What might they say back?": showing, fetching and keeping replies. |
| `pictures.js` | Keyword mnemonics: the picture block, the gender cue and field, drawings, the picture prompts, Imagine it again. |
| `add.js` | Add a word (`renderAddWord`) and Add a card (`renderAdd`). |
| `quick.js` | Quick: the ask box and the card it saves. |
| `phrases.js` | All Phrases, the phrase sheet (`showPhrase`), the editor (`editPhrase`) and its AI rebuild. |
| `settings.js` | Settings, the version panel, the storage line. |
| `store.js` | All persisted data and its rules: `library` (and Review's ladder, `reviewOf` / `reviewSession`), `settings`, `progress`, `aboutMe`, `attemptScore`, `ASPECTS`, `genderOf`, `matchTally`, `buildTally`, IndexedDB. |
| `speech.js` | Azure synthesis and scoring, the browser-voice fallback. Same behaviour in all three apps. |
| `audio.js` | Recorder, Player, the speech detector, waveform and pitch analysis. **Verbatim copy in all three apps.** |
| `card-assistant.js` | The client for every Worker endpoint. Its errors carry `status` / `unreachable` for Setup (as in Dad-o-lingo). |
| `content.js` | `COURSE` (units → lessons → phrases) and Build's `FRAMES`. Hand-written, and the one file that is wholly this app's own. |
| `version.js` | `VERSION`. |

To find where something lives: `grep -n "function name" docs/js/*.js`.

---

## How the app is put together

- **One render loop.** `state` (in `core.js`) says where you are; `render()`
  (in `app.js`) reads it and calls one `renderX()`, which replaces
  `view.innerHTML` and wires its own listeners. To navigate: set `state`,
  call `render()`.
- **`state.tab`** is `learn`, `add`, `add-word`, `match`, `build`, `setup` or `settings` (there is no
  tab bar; the name is historical). Inside `learn`, **`state.stage`** is
  `path`, `drill`, `complete` or `about`, and **`state.section`** is which
  tile you are behind: `null` for home, `practice`, `words`, `past`,
  `phrases`, `quick`. `state.lesson` is the queue being drilled.
- **Tiles are a filter over one path renderer.** `renderPath(section)` draws
  home, Practice, Words and The Past; there is deliberately no second renderer.
- **Course content is code; what Mum does to it is data beside it**, keyed by
  phrase id: her own cards, overrides (a diff of edited fields), favourites,
  attempts, progress, notes, replies, the interview. Read a
  phrase through `library.decorate()` or her edit is invisible.
- **Cards made by features are ordinary cards** carrying a deck name
  (`ABOUT_DECK`, `QUICK_DECK`, `WORDS_DECK`). No flags, no special kinds.
- **Storage** is `localStorage` (`mumolingo.*`) and IndexedDB for blobs
  (recordings, cached model audio, drawings). Export / import in Settings is
  the only backup: if you add a store, add it to both.

---

## Things that have already bitten — check these first

- **`hidden` loses to `display`.** An element whose CSS sets `display: flex`
  needs its own `[hidden] { display: none }` rule (the `.sheet` trap).
- **Never add a listener to `view` inside a render function.** `view` is never
  replaced, so it multiplies. Listeners go on elements the render just made,
  or in the one delegated listener in `app.js`.
- **The lesson queue holds decorated copies, not ids.** After
  `library.setReplies` / `keepNote` the caller assigns the result back onto
  the copy it holds; `setPicture` and `deletePhrase` reach the queue for the
  same reason.
- **Do not call `render()` to update something small in the drill.** It takes
  the attempt and the chat off the screen. Repaint the one element.
- **A value another module must change goes on `state`.** An imported `let` is
  read-only; that is why the recorder is `state.recorder`.
- **`core.js` must not import a page module.** Page modules import each other
  and `app.js` freely (cycles are fine for functions called later), but a
  top-level `const` that needs another page module's `const` at load time
  throws "Cannot access before initialization". The smoke check catches it.
- **A field missing from `EDITABLE` in `store.js` is dropped on save without a
  word** when a course card is edited.
- **"Did the user write this?" cannot be answered by "is it non-empty"** on a
  field the app also writes to. Remember what the app wrote and compare.
- **Stale service worker.** "My change didn't apply" is nearly always this:
  both version strings bumped? The checks run with the worker blocked.
- **Anything added to the drill card must pick a side of the gate.** While a
  question stands (level two, the shape gate) nothing that gives
  the answer may show — Listen, the tip, notes, replies, the ask box.
- **iOS only.** Chromium is where the checks run, not where the app lives.
  Safari has no `SpeechRecognition`, may accept a browser-voice utterance and
  never say it, and may not encode WebP.
- **A DOM assertion proves a control exists; a screenshot proves it can be
  found; only exercising it proves it does anything.** Stub the Worker with
  `page.route` and press the button.

---

## Design decisions to keep

Each has a full argument in `notes/`. Do not reverse one without reading it.

- **The score is the whole phrase** (`attemptScore`): each word the mean of
  its *sounds*, the phrase the mean of its words (an omission is zero), and
  a melody under 60 takes a little off — it never adds. From Deb-o-lingo's
  v76–v77: the weakest word disheartened, and Azure's word scores let an
  English accent through. Xerra keeps the weakest word. `notes/drill.md`.
- **Nothing is locked.** Ticks and the streak record; they never gate.
- **Level two is read off the attempts** (four good goes), and nothing
  demotes.
- **The answer is withheld until you commit**: the Spanish at level two, the
  sentence behind the shape gate.
- **The course is built round one fortnight** — the Christmas trip — and the
  El pasado sentences are Mum's own past, not Deb's.
- **Big Worker outputs get their own endpoint.** `/complete-card` stays small
  and fast; replies, the interview, the batch of cards and the drawing are
  separate calls that can fail separately.
- **Nothing is drawn unasked.** Imagining the scene is the method.
- **Port the machinery between the forks, never the scenes or focusNotes** —
  they are aimed at one mouth and one life.
- **Check audio changes numerically**, on clips with a speech-like crest
  factor, never by recording in a quiet room. `notes/audio.md`.

---

## Running and checking

```bash
cd docs && python3 -m http.server 8765 --bind 127.0.0.1   # http://127.0.0.1:8765
tools/checks/run.sh            # every headless check; serves docs/ itself
tools/checks/run.sh smoke      # one of them
```

`tools/checks/` needs Playwright installed globally (it is not a repo
dependency); `run.sh` sets `NODE_PATH` to the global npm root.

- `smoke.js` walks every page — a lesson with a recording scored by a fake
  Azure, Words and Add a word, the shape gate behind The Past, Sobre mí,
  Quick, All Phrases and the editor, Add a card, Settings —
  and fails on any console error.
- `match.js` plays Match: Read and Listen, the pair sizes, the tallies, the
  strip — against a fake Azure that writes down what it was asked to say. Run it after every change: a missing import
  shows up here.
- `pitch-quiet.js`: a quiet take still draws the blue intonation line
  (a fake microphone playing a synthetic phrase).
- `phrase-score.js`: the phrase score's sums, the melody on synthetic
  tunes, and two goes in the drill with a synthetic model clip.
- `score-accents.js`: the score against real takes of eight phrases said
  three ways (best effort, guiri, impression), kept in `fixtures/`.
- `word-say.js`: the hear-one-word buttons, pressed.
- `eleven-voices.js`: the ElevenLabs voices in Settings, the drill asking
  the Worker as family, and Azure standing in when it can't.
- `stale-css.js`: an old stylesheet served first is replaced; the three
  version strings agree.
- `setup.js`: a fresh profile lands on Setup; bad codes, a good code wrapped
  in a message, `DAD1-` codes, each refusal naming its box, the ElevenLabs
  row (and its warning), the microphone, the banner, `#setup=` links.
- `build.js`: every sentence the frames make, every hint, a whole round, the
  tally and the square on home.
- `content.js`: unique phrase ids, complete cards, the chicken lesson on the
  path, the stall's replies.
- `build-say.js`: Build's *Now say it* — record, Yours, the score and the
  chips, nothing filed.
- `review-fixes.js`: the fixes from Xerra's reviews — the mic on a second
  tap, restore against the real storage quota, a refused save, the restore
  sheet, the cache filter, the download skipping ElevenLabs.
- `codex-review.js`: Codex's review of that port — a backup names its app and
  a sister app's is refused, a take finished after Skip stays with its card,
  and the offline download never reaches ElevenLabs as its rest runs out.
- `history-limit.js`: five goes a phrase, with the same level and Review as
  the whole history gives; a full phone rescued; refused deletes and restores.
- `leftover-audio.js`: a recording no go points at goes after thirty days, and
  not if its go comes back first.
- `take-order.js`: an older take finishing late leaves the newer on screen.
- `ui-refresh.js`: dark-mode lettering measured, the festive look starting and
  ending with the app left open, its ribbon, and nothing scrolling sideways.
- `drill-fixes.js`: the bugs from Xerra's December 2026 review that were here
  too — the Record button mid-take, silent goes, a full phone, sound after
  leaving a page, an English-only word.
- `phrases-fold.js`: All Phrases' concertina — folded at first, unit then
  lesson, kept open through a star and a trip away, opened by a search.
- `review.js`: Review — the ladder, the day's ten, the strip, a session,
  the flame, done for today, the backup.
- `lib.js` has the helpers: `open()` (a fresh phone-sized page, service worker
  blocked, settings seeded under `mumolingo.settings`), `stubWorker()` (answer
  the card assistant), `fakeAzure` (a stand-in Speech SDK), `toneWav()`,
  `tally()`.

**When you add or change a feature, add a check for it** as
`tools/checks/<feature>.js`. What older features were asserted on is in prose
in `notes/checks-history.md`; turn the relevant list into a script when you
next touch that feature.

A static check worth running after moving code between modules (ESLint
installed outside the repo): the `no-undef` rule over `docs/js` must report
nothing.

---

## The sister apps

`dbFSProductions/listen-record-learn` (Xerra, Catalan) came first and holds
the shared Worker; `deb-o-lingo` forked it; this app forked that. `audio.js`
is the same file in all three, `speech.js` the same behaviour, the palette the
same values. Xerra was split into modules at its v130, Deb-o-lingo at its v62
and this app at v29; the module lists differ because the pages do. `notes/project.md` has the lineage
and the deliberate divergences.

---

## Notes index

Read the file before changing the feature. Each is the history and reasoning
as it was written at the time, newest additions at the end.

| file | read it before touching |
|---|---|
| `notes/project.md` | Lineage, the shared origin and what a fork must rename, the two version strings, what is not built, where the forks differ. |
| `notes/home-and-navigation.md` | The header, the six tiles, the path, sections, list colours, page heads. |
| `notes/content.md` | `COURSE`: the trip it is built round, ids, lesson size, focusNotes. |
| `notes/data-and-editing.md` | The stores, overrides, `decorate()`, deleting, the editor and its AI rebuild. |
| `notes/drill.md` | The drill card, the ask panel and kept notes, the phrase score and its melody, level two. |
| `notes/grammar.md` | El pasado: the dot-or-line gate, its colours, its sentences. |
| `notes/vocab-pictures.md` | Palabras, Add a word, keyword pictures, drawings, gender, Imagine it again. |
| `notes/replies-and-add.md` | Replies, the composer, the Add review. |
| `notes/quick.md` | Quick, and what `/complete-card` must be sent. |
| `notes/about-me.md` | Sobre mí: the interview and its cards. |
| `notes/audio.md` | Listen's silent failures, the trim, playback levelling, crest factor. |
| `notes/setup.md` | Setup, from Dad-o-lingo: the `MUM1-` code and the ElevenLabs check. |
| `notes/checks-history.md` | What each feature was asserted on when it shipped. |

**Keep this file short.** When you finish a piece of work, add the reasoning
to the end of the right `notes/` file and, only if a rule, the map or the
state below changed, update this one.

---

## State

- **v51 / `mumolingo-v51`** — `js/version.js` first, `sw.js` second.
- Home is a red "Finish setting up" bar until Setup is done, the Review
  strip, the Match strip, then five tiles: Practice, Words, Quick, Build, and All Phrases across the foot; plus
  the streak and the cog.
- The course is five units behind Practice (Saludos, El cava, El restaurante,
  El mercado — four lessons since v43 — La Navidad) and Palabras (six lessons, twenty-nine words)
  behind Words. El pasado (four lessons) has no tile since v38; its cards are
  in All Phrases, with no shape gate.
- A fresh install opens on Setup. `notes/setup.md`.
- Azure (key on the phone) does voices and scoring. The shared Worker does
  every AI call, the drawings and the ElevenLabs voices.
- v29 was a refactor with no intended change in behaviour: `app.js` split
  into modules, checks added under `tools/checks/`, these notes reorganised.
- v30: Match, the pairs game, ported from Deb-o-lingo without her prizes;
  a strip on the home page. The service worker precaches `url?v=VERSION`.
  `notes/home-and-navigation.md`.
- v31: the blue intonation line draws on quiet takes — the pitch
  tracker's loudness gate is relative to the clip, not fixed. From Xerra's
  v152. `notes/audio.md`.
- v32: the score is the whole phrase — each word by its sounds, a melody
  under 60 costing a little; the weakest word can be heard on its own. From
  Deb-o-lingo's v76–v77. `notes/drill.md`.
- v33: Quick asks where you are, sent as `situation`.
- v34: a stylesheet from another version is fetched again at start-up
  (`--css-version` in app.css). `notes/project.md`.
- v35: five ElevenLabs voices (Monserrat, Alfonso, Borja, Amparo,
  Immaculada) after Elvira and Álvaro, spoken by the Worker on the family
  key (`account: "family"`); Azure of the same gender stands in whenever
  they can't. `notes/audio.md`.
- v36: *Mix them up* (on by default) — each phrase its own voice of the
  seven, picked by its text (`voiceFor`); Save and test says a sentence.
  `notes/audio.md`.
- v37: Match opens on Listen; a phone that had saved Read is moved once
  (`matchListenSet`). `notes/home-and-navigation.md`.
- v38: Setup, from Dad-o-lingo (a `MUM1-` or `DAD1-` code, plus a check
  that the ElevenLabs voices answer); The Past's tile and its switch gone,
  Build (from Deb-o-lingo, with Mum's own frames) in its square.
  `notes/setup.md`, `notes/home-and-navigation.md`.
- Not here, though Deb-o-lingo has them: quiet mode, Prizes,
  Stories. Not built anywhere: "Say it your way". `notes/project.md`.
- v39: from Xerra's code reviews (its v181–v182) — a second tap on Record no
  longer leaves the mic open; a backup is checked whole, Settings shows what
  a restore replaces, and one that fails part way is rolled back; a refused
  save is toasted; the service worker clears only `mumolingo-*` caches;
  Download all lesson audio skips the ElevenLabs voices. `notes/project.md`.
- v40: Codex's review of v39 — a backup says which app wrote it, and
  a sister app's (or fin·o·lingo's) is refused; an untagged one is accepted
  with a warning on the sheet. A take finished after Skip is filed and
  scored against its own card; Download all lesson audio is Azure-only
  (`azureClip`), whatever the ElevenLabs rest is doing. `notes/project.md`.
- v41: a take that finishes after a newer take has started is filed
  and scored but never replaces the newer one on screen (`takeSeq`).
  `notes/project.md`.
- v42: Build's *Now say it*, from Xerra — Listen, the mic and Yours under a
  built line; a take is scored the whole-phrase way with a chip per word
  that says it, and never filed. `notes/home-and-navigation.md`.
- v43: *The chicken, cleaned* (`mercado-4`) — five cards for a whole chicken
  gutted and cleaned, the gizzards (*mollejas*) kept aside for stock.
  `notes/content.md`.
- v44: what she might hear back at the chicken stall — a course card may
  carry `replies`, shown under it unless she has her own (`decorate`).
  `notes/content.md`.
- v45: Review, from Xerra — the day's ten (due on a ladder read off the
  attempts, topped up with met then new cards in path order), a strip on
  home above Match, skipped cards put aside three days, *done for today*,
  and finishing it lights the flame. `notes/drill.md`.
- v46: Sobre mí removed — no square, no interview; the cards it wrote stay
  in All Phrases and Review, and the `aboutMe` store stays in the backup.
  `notes/about-me.md`.
- v47: All Phrases folds like a concertina — every section starts closed, a
  course unit opens onto its lessons and a lesson onto its cards; a search
  opens whatever matches. `notes/home-and-navigation.md`. And the liver and
  heart (`mercado-4-6`), the stall's reply as a card of its own.
  `notes/content.md`.
- v48: Warm Mediterranean & Tactile UI refresh (Plus Jakarta Sans + Fraunces
  vendored fonts, elevated cards, fixed Review strip contrast) plus
  auto-expiring seasonal festive overlay (Dec 15 – Jan 11: Navidad / Año Nuevo /
  Reyes, Perico's golden Three Kings crown, `?festive=0 | xmas | newyear | kings`
  preview switches).
- v49: bugs shared with Xerra (its v189) — the Record button follows the
  recorder, a go Azure heard nothing in no longer counts (`scoringFailed`),
  sound asked for on a page you have left is dropped (`soundTicket`).
  `notes/drill.md`.
- v50: the newest five goes of each phrase are kept, older ones folded into
  `library.past` so levels and Review don't change; a delete or a
  restore the phone refuses changes nothing (backup format 2). From Xerra's
  v190. `notes/project.md`.
- v51: recordings no go has pointed at for thirty days are deleted
  (`library.sweepRecordings`). From Xerra's v191. `notes/project.md`.
