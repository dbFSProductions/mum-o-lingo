# The project: lineage, versions, the forks, what is not built

Moved word for word out of `CLAUDE.md` at v29, when `app.js` was split into
modules. It is the history and the reasoning as written at the time: where it
says "in app.js" it now means one of the modules listed in `CLAUDE.md`. Add
new reasoning at the end.

---

## Mum-o-lingo — working notes

A personal Spanish (es-ES) pronunciation trainer for one specific beginner,
Mum: five-minute lessons, Duolingo-flavoured UI, real pronunciation scoring.
Not for release; the audience is exactly two people.

`README.md` is for the people using it. This file is for whoever works on it.

## Lineage: this is a fork of Deb-o-lingo, which is a fork of Xerra

There are now three of these. `dbFSProductions/listen-record-learn` ("Xerra",
Catalan) came first; `dbFSProductions/deb-o-lingo` forked it for Castilian
Spanish; this repo forked *that* for a second Spanish learner. The engine is
one codebase living in three places, so almost every "keep them in step" note
below is now a three-way instruction rather than a two-way one.

| File | Relationship to the other two |
|---|---|
| `docs/js/audio.js` | **Verbatim copy in all three.** Recording, playback, the speech detector, the waveform and the pitch tracker. Change one, change the others, and re-verify numerically (below). |
| `docs/js/speech.js` | Same behaviour everywhere. Port bug fixes all ways. |
| `docs/js/store.js` | Deb-o-lingo's, with the storage prefix changed — see the next section, which is the one thing a new fork must not get wrong. |
| `docs/js/app.js` | Deb-o-lingo's, with the name and the cache prefix changed. The path, lessons, banners and celebration are its shape; the drill, canvas and scoring internals came from Xerra originally. |
| `docs/js/card-assistant.js` | Copied from Deb-o-lingo, and therefore *behind* Xerra, which has grown call timing (`aiLog` + a Settings panel, its PR #29). Don't "fix" the three back into agreement without porting that deliberately. It talks to the **same deployed Worker** as the other two: the Worker takes the language per request, and Pages serves all three from the one `github.io` origin its CORS list already allows, so **this app needed no Worker change at all**. There is no `worker/` directory here — the code lives in Xerra's repo. |
| `docs/js/version.js` | Same file, own numbering. Reset to v1 here, because nobody has an old cache of this app. |
| `docs/js/content.js` | **Hand-written here, and the only file that is genuinely this app's own.** No Swift twin, no generator. Deb's course and Mum's course share a shape and nothing else — see *Content model*. |
| `docs/app.css` | Shared palette. Change a colour here and change it in the other two. |
| `docs/icons/` | Reused unchanged: the parrot carries no lettering, so it needed no rework. |

## The three apps share one browser origin

This is the trap, and it is invisible until two of these are on one phone.
GitHub Pages project sites are *paths*, not subdomains — all three live on
`https://dbfsproductions.github.io`, so `localStorage`, IndexedDB and the
CacheStorage are **one shared pot**. A fork that only changes the visible name
quietly shares Mum's progress, attempts, cards, interview transcript and Azure
key with Deb's.

So a fork has to rename four things, and the fourth is the one people miss:

1. The nine `STORE` keys in `store.js` (`mumolingo.*`).
2. `DB_NAME` in `store.js`.
3. `VERSION` in `sw.js`, whose value is also the cache name (`mumolingo-v1`).
4. **The two cache-prefix reads in `app.js`'s version panel** —
   `keys.filter((key) => key.startsWith("mumolingo-"))` and the matching
   `replace(/^mumolingo-/, "")`. Miss these and Settings → *Version* reads the
   sibling app's cache and reports a number this app never had, which is
   precisely the confusion that panel exists to prevent.

The export filename in `app.js` carries the name too, so a backup says which
app it came from.

Xerra gotchas that still apply here: the `.sheet` `display:flex` vs `hidden`
trap (comment preserved in app.css), service-worker staleness (bump **both**
`VERSION`s — `sw.js` and `js/version.js` — when shipping changed assets), and
never commit an Azure key — it lives only in localStorage, entered in Settings.

### Two version strings, bumped together

`VERSION` in `sw.js` and `VERSION` in `docs/js/version.js` aren't derived from
each other — `sw.js` is a classic worker and can't import an ES module, and
inlining one into the other needs the build step this app deliberately doesn't
have. Settings shows both instead, as *Running* (the executing JavaScript) and
*Installed* (read back from `caches.keys()`), so forgetting one shows up as two
different numbers on the screen rather than silently. That panel is also the
answer to "is the fix in, or has the phone not caught up?" — after a deploy the
installed number moves first, and the gap is the reload still owed.

**Say the two numbers out loud whenever you hand work over.** Every pull
request and every merge should end with the pair written out — `js/version.js`
first, then `sw.js`'s — because Settings → *Version* is the only way to tell
"the fix is in" from "the phone hasn't caught up", and that check is worthless
without knowing what number to expect. So: state them in the PR body, and state
them again when reporting a change as done. Mum should never have to go and
read the diff to find out what she's looking for.
`.github/pull_request_template.md` has a slot for them so the PR half is
structural rather than a thing to remember.

Bumping it is necessary and was once not sufficient. The install handler used
to precache with `cache.add(url)`, whose fetch goes through the browser's own
HTTP cache — and Pages serves everything `max-age=600`. So for ten minutes
after a deploy, a brand-new version's cache could be filled with pre-deploy
copies of some files and post-deploy copies of others, and cache-first then
served that mix until the *next* version bump, with no amount of reloading
fixing it. (That is Xerra's story; this repo shipped the fix before it
happened here.) Precaching now uses `new Request(url, { cache: "reload" })` so
a version's cache is all of one version, and navigations are network-first
(cache only as the offline fallback) so the HTML can never be staler than the
scripts it names. **Don't undo either one for "fewer requests."**

## Deliberately not built yet (v2 ideas)

- **"Say it your way"** — the requested next feature: Mum attempts her own
  guess at how to say something, the app transcribes it (Azure STT), and
  explains — kindly — what a native would say instead, especially word-order
  habits carried over from British English (adjective placement, "¿Puedo
  tener...?" → "¿Me pone...?", unnecessary subject pronouns, etc.). Needs
  design: probably free-recording against a *situation* prompt rather than a
  fixed phrase, plus a small rules/examples table for common EN→ES transfer
  errors.
- Spaced repetition beyond the simple Repaso shuffle. Level two is the first
  half of it — cards get harder once known — but nothing decays, so a card
  learned in March is still "level 2, done" in August. A decay rule (and a
  demotion when a level-2 card is peeked at or failed) is the next step, and it
  belongs here rather than as a special case inside the drill.
- Xerra's Practice tab groups a deck's rows with a progress meter and an
  average. Mum's path shows per-lesson bests instead; if free-practice ever
  needs more shape than Repaso + Favourites, that's the pattern to port.
- More units as Mum's world grows (pharmacy, taxi, phone calls).

### Where the three forks still differ

- **Match has no medals here.** Deb-o-lingo's Match feeds her prizes; this
  app has none, so its tallies stand alone in `matchTally` (v30), as Xerra's
  do. See `notes/home-and-navigation.md`.

Nothing is waiting to be ported now. What's left is deliberate:

- **The composer's dictate buttons.** Xerra has them; here they are gone,
  because Safari has no `SpeechRecognition` and they only ever pointed at the
  keyboard's own microphone. See *The composer has no dictate buttons*.

- **The editor's AI rebuild handles replies differently.** Here `wireEditorAI`
  reports whether the card in the boxes is the assistant's rewrite, and Save
  drops the replies if it is, so the card offers *What might they say back?*
  again. Xerra fetches a replacement set instead and lets Undo restore the
  originals — better, and more moving parts. Either is defensible; don't
  "fix" one into the other without deciding which.
- **Deck list versus path.** Xerra browses by deck with an accordion and a
  merged search page; here everything hangs off the path plus a flat Phrases
  list. Sobre mí is a home tile in both now; behind it, its cards are a deck
  there and `ownPhrases` in a named deck here.
- **The content.** All three courses now differ on purpose. Xerra teaches
  Catalan. Deb-o-lingo teaches Castilian to an American speaker, around her
  week: the doorman, coffee, tapas, *para llevar*. This one teaches Castilian
  to a British speaker, around one specific fortnight (below). Nothing in
  `content.js` should be ported between the three without rewriting the
  focusNotes, which are the pedagogy and are aimed at a different mouth in
  each repo.
- **A fifth unit.** Deb-o-lingo has four everyday units; this has five, because
  the Christmas trip is a fixed occasion with its own vocabulary and deserved
  its own strand rather than being scattered through the others. Both then
  carry Palabras on top.
- **The keyword pictures are in these two and not in Xerra at all.** The
  Palabras unit and the `sounds`/`picture` pair are additive — a unit, two
  fields in `EDITABLE`, one render helper and a hint button — so porting them
  to Xerra is a day's work and mostly writing scenes. The machinery here is
  Deb-o-lingo's, line for line; the pictures deliberately are not.

## v29: app.js split into modules

`app.js` had reached 4,600 lines. At v29 it was split into an entry point and
one module per page, the way Xerra's was at its v130 and Deb-o-lingo's at its
v62, with the same tool (`tools/split-app/split.js`, copied from Xerra's repo)
and this app's own plan (`tools/split-app/mumolingo.config.js`). No behaviour
was meant to change.

- **The tool moves code; it does not rewrite it.** One edit was made by hand
  first, because the tool demanded it: `let recorder` became `state.recorder`,
  since `toggleRecording` in `drill.js` replaces it and an imported `let` is
  read-only. The other two apps made the same change for the same reason.
- **`core.js` imports no page module**, so every page can lean on it at load
  time. `goHome` and `render` live in `app.js` because they need the pages.
- **The two cache-prefix reads a fork must rename are now in `settings.js`**
  (`showVersion`), not `app.js`.
- Checked with `tools/checks/smoke.js` before and after, `node --check`,
  ESLint `no-undef`, a line-for-line comparison against the old file, and an
  upgrade from v28 with its service worker installed, then offline. All of it
  headless, with Azure faked and the Worker stubbed.

### v34 — a stale stylesheet fetches itself again

Mum's phone showed the home page with the Match strip unstyled: a grey
button, two huge black rounded cards (the strip's icon, unsized), and the
title, subtitle and *Play ›* run together. New scripts (v30+, which draw the
strip) beside a stylesheet from before Match. The `?v=VERSION` precache was
meant to stop exactly this; it does stop a *mixed cache*, but not a page that
loads its stylesheet under the old worker and its scripts under the new one,
which skips waiting and claims the page mid-load. That is the most likely
route here; it was not reproduced on a phone, so the guard is written not to
care which route it was.

- **`app.css` ends with `:root { --css-version: "vNN" }`.** `app.js` reads it
  at start-up (module scripts run after the stylesheet before them has loaded)
  and, if it is not `VERSION`, adds a second `<link>` to
  `app.css?v=VERSION&fresh=…` and removes the old one once it loads.
- **The service worker sends any request with `fresh` to the network**, with
  `cache: "reload"`, and does not store the answer. Its cache is what handed
  over the wrong file, and a `fresh` URL stored there would be one more copy
  for `ignoreSearch` to find.
- **The marker is a third version string.** `checks/stale-css.js` fails if it
  disagrees with `js/version.js` or `sw.js`, because a marker left behind
  would refetch the stylesheet on every boot (harmless, but a wasted request).
- Offline, the refetch fails and the old stylesheet stays — no worse than
  before.

Checked: `stale-css.js` serves the stylesheet from before Match
(`a7755ef^`) as the first copy; the strip comes out styled, the stale link is
removed, and a current stylesheet is not fetched twice. With the guard taken
out the same check reproduces Mum's screen (an icon 334px wide). Not tried:
the real race on an iPhone.

## v38: Setup from Dad-o-lingo

Mum's phone was found still speaking in the phone's own voice: the Azure key
had never gone in, or went in in Safari and not the Home Screen app (which
keeps its own storage). Dad-o-lingo's Setup page was built for exactly that,
so it was ported whole: `js/setup.js`, the boot rule in `app.js` (open on
Setup while neither key is set, or a `#setup=` link arrives), the red *Finish
setting up* banner on home, and Settings' keys replaced by an *Open Setup*
button and a *Hear it* voice test. `notes/setup.md` has the detail and what
differs from Dad's.

`card-assistant.js` now puts `status` / `unreachable` on its errors so Setup
can name the box to fix — the same divergence Dad-o-lingo made from Xerra's
copy.

---

## v39: fixes from Xerra's code reviews (December 2026)

Two outside reviews of Xerra (its `notes/reviews/`) found bugs in code this
app shares. Ported here, the high-priority ones only:

- **The microphone.** `Recorder.start()` could not be cancelled while it
  waited for the mic, and `stopEverything` cancelled only a recorder already
  recording — so a second tap on Record, or leaving the page, during that wait
  left a live mic with nothing pointing at it. `audio.js`'s Recorder is
  Xerra's again (verbatim, as the file is meant to be); `stopEverything`
  cancels a starting recorder; the drill passes over the AbortError.
- **Backup and saves.** `writeJSON` swallowed a full phone with a console
  warning, and `importJSON` checked only that the lists were lists, then wrote
  key after key — a failure part way left half a library and said
  "Imported.". Now: `backupProblem` checks every record first; Settings shows
  the counts with Replace / Cancel; a failed write rolls every `mumolingo.*` key
  back (all of them, since a key the import created can hold the room the old
  data needs) and reads it back; a refused save is toasted once a minute.
- **The service worker** deleted every cache on the origin but its own —
  the sister apps' too, against rule 10. It now deletes only `mumolingo-*`.
- **Download all lesson audio** sent every card the mix gives an ElevenLabs
  voice to the Worker — the family key, for the whole course in one tap. It
  now downloads only what Azure says, counts a clip only once it reads back
  from the cache, stops after five failures in a row, and says what it skipped.

Checked by `tools/checks/review-fixes.js`, headless in Chromium against a fake
Azure and a stubbed Worker; not tried on a phone.

## v40: Codex's review of the v39 port (December 2026)

Codex read the merged port and found what Xerra itself had not been asked:

- **A backup from a sister app replaced this one's library.** The four apps
  keep much the same fields, so nothing told one app's file from another's.
  A backup now carries `app` (the storage prefix, `mumolingo`) and `format`
  (1). A file naming another app is refused by name; an untagged one shaped
  like fin·o·lingo's (`phrases`) is refused too; an untagged one of this
  app's shape is accepted — every backup before v40 is one — but the
  Replace sheet says the file can't say where it came from. A newer format
  is refused with "update first". Xerra does the same from its v184.
- **A take finished after Skip was filed against the next card.** The port
  of Xerra's v182 fix: `toggleRecording` reads the card, the question's
  state and the model's melody before awaiting Stop; `handleRecording`
  files and scores the take under its own card and only touches the screen
  if that card is still showing.
- **The offline download could still ask ElevenLabs.** Which cards were
  ElevenLabs' was decided with the ten-minute rest in mind, then each clip
  went through `modelAudio`, which checks the rest again: a batch started
  during the rest asked ElevenLabs once it ran out. Now a card is ElevenLabs'
  if its voice is and the card assistant is set up, and each clip is made by
  `speech.azureClip`, which cannot reach the Worker.

Pinned in `tools/checks/codex-review.js`, which fails on v39 for every
finding above.

## v41: the newer take stays on screen (December 2026)

Codex, on v40: the take fix checked only that the take's *card* was still
showing, so take A, slow to process, could finish after take B on the same
card and replace it on screen. Each Record now bumps `takeSeq` in `drill.js`;
a take is shown, and its score put up, only if no newer take has started.
Both are still filed and scored under the card. Pinned in
`tools/checks/take-order.js`, which fails on v40. Xerra had the same code
and got the same fix (its v185).

Codex on Xerra's #178: with the counter also guarding the *score*, a retake that
failed to start or was too short left the take on screen "scoring" for good.
The counter now decides only whether a new take may be put up; a score goes
to whichever take is on screen (`state.attempt.id`). `take-order.js` holds A's
score back and cancels B: on the first version the screen stayed pending.

## v50 — the history has a limit, and a refused save changes nothing

From Xerra's v190, after its review of 28 December 2026 (*"We should be able to
purge old attempts, there's no point keeping recordings beyond 5 old"*).

**The newest five goes of each phrase are kept**, and everything from today
until tomorrow, because a score may still be on its way. Every go used to stay
for good, about 1 KB each in a localStorage of about 5 MB, so a few thousand
goes filled the phone and nothing saved. `library.prune` runs at start, before
anything else saves, and for a phrase each time a go is recorded. What it lets
go is folded into `library.past`: how many, how many good, the best and first
score, and the Review ladder as far as the last finished day. The shorter list is written before the
summary, since on a full phone nothing fits until it has been; if either is
refused, both go back. The recordings are deleted afterwards from a list on
disk (`purgedAudio`), so closing the app part way leaves none behind.
`prune` only lists them: a restore starts the deleting once all of it has
fitted, or a rolled-back one would lose the audio of a go it put back.

**The sounds go, their score stays.** Xerra scores a go by its words, but here a
word is the mean of its sounds. The sound-by-sound detail is most of what a go
weighs and is dropped after its day, so `slimWord` keeps the mean as
`soundScore`. Without it an old word would fall back to Azure's own score, far
kinder, and old goes would go up by themselves.

**A refused save changes nothing.** `removePhrase` and `removeAttempt` save the
lists first and delete the audio after; if the phone refuses, everything goes
back. A restore that is rolled back freezes saving until the reload
(`storageHealth.frozen`), because memory still holds the backup, and the next
save would have put it over the library.

**Backups are format 2**, since an older app would drop `past` and the levels
with it. Older files are still read. Xerra's other backup fix, keeping decks
newer than the file, isn't needed: the course here is code, not saved data.

## v51 — leftover recordings are cleared after thirty days

From Xerra's v191. `clearPurgedAudio` deletes the recordings of goes the app let go, so it only
knows the ones it had listed. Two kinds stayed for good, unseen: a go recorded
while the phone was too full to save it (the audio is written first), and a go
missing from a backup that was then restored. `library.sweepRecordings` runs
once at start and looks for recordings no go points at. dbFS agreed to it on
28 December 2026.

**It notes them first (`leftoverAudio`, id to date) and deletes one only when it
has had no go for `LEFTOVER_DAYS`.** The first version deleted at once, and did
nothing if the history was missing or unreadable. Claude's review showed that
held for one opening: the next go writes a list of one, every older recording
then looks like a leftover, and the backup restored afterwards has no audio left
to go with it. Waiting covers that, restoring the wrong backup and then the
right one, a go another tab holds but hasn't saved, and a go still being saved.
The list isn't in the backup. Lost with the rest, it only starts the thirty
days again.
