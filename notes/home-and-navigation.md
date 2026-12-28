# Home, the tiles, the path and the page heads

Moved word for word out of `CLAUDE.md` at v29, when `app.js` was split into
modules. It is the history and the reasoning as written at the time: where it
says "in app.js" it now means one of the modules listed in `CLAUDE.md`. Add
new reasoning at the end.

---

## The home screen: a wordmark, six tiles, and the path

The tab bar is gone. Four buttons for four things that were never peers —
Learn was the home screen, Phrases and Add things you do occasionally, Settings
rarer still. Ported from Xerra, where the same bar had the same problem.

- **The header carries the brand and the two controls.** The parrot at 34px
  beside the wordmark, then the streak and a cog. The big parrot stays in the
  greeting card below: one is the logo, the other is the mascot talking to you.
- **The cog is a toothed cog, not the spoked circle the tab bar used**, and it
  sits on a tinted disc. Under the word *Settings* the old mark read fine;
  alone on a header it reads as a brightness icon, and on Xerra it was reported
  as simply not being findable. Fixed there first, ported already fixed.
- **Every page below home prints `homeLink()`** — *‹ Home* — behind one
  delegated listener on `view`, so a page only has to print the link.

### Home is six tiles; the path is one tap in

The first cut put the tiles *above* the path, so the home screen was still the
winding course with four squares on top of it. Now home is the header, the
greeting and six tiles, and nothing else — the path lives behind **Practice**.

- **`PRACTICE` is a section like the others**, not a special case of "no
  section". Three places test for it, which is why it is a named constant: a
  typo in any of them draws an empty path rather than erroring.
- **Sobre mí is a square, not a unit on the path.** It was a unit led by a
  workshop node that opened the interview — and buried under Mézclalo it was
  the last thing on the longest page, for a deck that is not a lesson you work
  through any more than the past tense is. So the tile does what the node did:
  it opens the interview page, which lists the cards. `pathUnits` leaves
  `ABOUT_UNIT_ID` out alongside `TILE_UNITS`; `allUnits` keeps it, so Repaso's
  pool and `findLesson` still see the cards. It is the one tile carrying
  `data-about` rather than `data-section`, because it opens a page and not a
  path, and it is green — the one strong colour the other five don't use.
  **It is always shown**, unlike the unit, which stayed away with no assistant
  and no cards: a tile that comes and goes leaves a hole in a grid, so the
  tile says *Needs the card builder* instead and the page it opens links to
  Settings. All Phrases still lists the cards under their own label, because
  that page is every card. Ported from Xerra, where the same row came out of
  Decks the same day.
- **Sobre mí sits where The Past was, and The Past went down beside Phrases.**
  The order is Practice, Words, Sobre mí, Quick, The Past, Phrases. Asked for
  from the phone; the two you reach for most belong on the top two rows.
- **Phrases is a square too, and that is what makes six.** It was `.tile-wide`,
  a button across the bottom on the argument that the whole library outranks a
  slice of it; five squares and a strip read worse than six squares, and the
  argument was never strong. `.tile-wide` is gone with it.
- **`SECTION_TITLES` is what a section is called on the way in, and it is
  deliberately not the unit's own title.** The Palabras unit is still called
  Palabras in `content.js`; **Words** is what the tile says and what the page
  says once you are in it. A tile reading Words that opens a page reading
  Palabras is two names for one place, and that is exactly what the first cut
  did. One table, read by both the tile and the section head — change a name
  there and both follow.
- **Mézclalo moved with the path.** It is the end of the course, so it belongs
  behind Practice rather than on a home screen that no longer shows lessons.

### Every list wears a colour, and Home is in the same place everywhere

Ported from Xerra the day it landed there, asked for as *"mum-o and Deb-o now
look dull without all the colours"*. Words and The Past were never dull — they
are the path's own units, banners and all — so what changed is the pages that
listed white rows under grey labels.

- **Phrases groups its rows under a one-row banner in the group's colour**
  (`group()` in `renderPhrases`, `.list-banner` in app.css), with the rows
  under it striped in the same colour (`.row.striped`) and spaced out as
  cards (`.rows-spaced`) rather than fused into one list. A course lesson
  takes its unit's `color` off the path, so a lesson looks the same here as
  its banner does there; Favourites are gold and Sobre mí green, as their
  tiles are; own phrases are blue; a jotted-down capture is orange, the
  colour of the Add page it is waiting to be finished on. Gold takes dark
  lettering, as the tile does. The colours are set inline (`--hue`,
  `--hue-dark`, `--hue-on`) because a unit's colour is a hex in `content.js`
  rather than a palette variable.
- **Quick's answer card and its *Asked for before* rows are striped in
  Quick's orange, and Sobre mí's cards in its green.** Same stripe, same
  spaced rows.
- **Every page below Home opens with the same `home-head section-head` —
  the title where the wordmark goes and *‹ Home* beside it.** Phrases,
  Settings and Add had the link on a line above an `h1`, and Sobre mí had a
  ✕ in a lesson bar: four pages, three shapes of the same control. Reported
  as the Home button being different in Sobre mí. `.page-back`,
  `.list-intro`, `.about-head` and `.about-lede` went with it; Sobre mí
  keeps its `#about-back` id and handler.

Xerra's version of this also paints its deck rows as filled banners and its
print sheet; neither has a counterpart here, since this app has no deck list
and no print page.

### El pasado and Palabras came off the path

`TILE_UNITS` is the whole of it: those two units are reached through a tile
instead of the path.

- **They were never "next".** One is a grammar drill, the other a vocabulary
  pile you dip into — neither is a thing you work through in order. Strung out
  along the winding path they buried the everyday lessons under twenty more
  nodes, so the path stopped reading as progress.
- **They are still ordinary units.** Same shape, same lessons, same progress
  ticks, drawn by the same `renderPath` — `section` simply filters which units
  it draws. **There is deliberately no second renderer**: a copy would drift,
  and the first thing to drift would be the node states.
- **`pathUnits()` and `unitFor(section)` answer two different questions.** The
  first is what the path draws, the second is what one tile opens. Mixing them
  up is how a unit ends up in both places or neither.
- **A tile whose unit is empty is not shown.** `tiles()` filters on the count,
  so a fork without one of these units gets three tiles rather than a dead
  square.

### Adding is something you do to a section

The Phrases page carries *Add a card*; there is no Add destination of its own
any more. Palabras and El pasado offer nothing to add, because in this fork they
are course content — unlike Xerra, where Vocab is decks you can file into and
therefore has an *Add a word*.

## Match, and its strip on the home page (v30)

Ported from Deb-o-lingo's Match (her v64–v65, with Xerra's v132 fix to the
best-time line), machinery only. Asked for as *"add the match game to
mum-o-lingo"*.

- **A strip, not a seventh square.** Six squares fill their grid and a
  seventh would hang off the end. `matchStrip` in path.js prints it between
  the parrot and the squares: white with a gold stripe, Deb's strip shape. It
  carries `data-open-match`, handled by the delegated listener in app.js.
- **`state.tab === "match"`** is the page, as in Deb-o-lingo, with
  `state.match` the round in play. `goHome` clears it and `stopEverything`
  stops its clock.
- **It is a game and not a drill.** No attempt is written, so a round moves
  neither level two nor the streak (the streak is lessons).
- **Her prizes did not come with it**: this app has none. The tallies did,
  in `matchTally` in store.js (`mumolingo.match`): pairs, rounds, clean
  rounds, and a best clean time per kind of round (`bests`, keyed `read-6`,
  `listen-10`…). They ride in export/import; a backup without them leaves
  the tallies as they are.
- **Everything else is Deb's**: six pairs from every drillable card, never two
  with the same Spanish or the same English; Read / Listen and 6 / 8 / 10 as
  pills, kept in `settings.matchListen` and `settings.matchPairs`, a change
  dealing a fresh round; Listen needs the Azure key and is disabled without
  it; a Spanish card is said when picked and again when matched, Azure only,
  and is a Listen button once matched.
- **The service worker precaches `url?v=VERSION`**, Deb's v64 fix: her Match
  pills reached her phone unstyled, new scripts beside an old `app.css`.
  Every lookup already used `ignoreSearch`; the offline fallback to
  `./index.html` does now too.

Asserted in `tools/checks/match.js`.

### v37 — Match opens on Listen

Asked for by the owner: Match's default is Listen (the Spanish cards are
speakers until matched), not Read. `save()` writes every default, so every
phone already had `matchListen: false` saved; a plain change of default would
have reached none of them. `settings.load()` therefore moves a phone to
Listen once and records `matchListenSet`; Read chosen in Match after that
stays. Without an Azure key Listen still can't be chosen, and Match reads.
Checked: `match.js` asserts the default, the one-off move of a saved Read,
and that Read chosen afterwards survives a reload.

## v38: Build takes The Past's square

The Past is gone from home, asked for by the owner along with Deb-o-lingo's
Build. Build is a pink square in the same place (fifth: Practice, Words,
Sobre mí, Quick, Build, All Phrases), opened with `data-open-build` like
Deb's. Its count is `buildTally.total` ("n sentences built").

El pasado is still in `content.js` and still in `TILE_UNITS`, which keeps it
off the Practice path; its cards are in All Phrases, Repaso and Match as
plain sentences. The shape-gate switch left Settings, and `settings.load()`
sets `aspectGate` false whatever was saved — every phone had saved `true`,
and with no switch an El pasado card opened from All Phrases would otherwise
still ask for a shape. `notes/grammar.md` describes the gate; its code is
still in `drill.js`, unreachable.

Build itself is Deb-o-lingo's `build.js` (her v69–v71) with two changes: the
tally is `buildTally` in `store.js` (Deb's lives in her prizes, and this app
has none; it is in Export / Import as `build`), and the frames are Mum's own.
Seven frames in `FRAMES` (`content.js`) — *¿Me pone …, por favor?*, *¿Me
trae …, por favor?*, *¿Dónde está …?*, *Necesito …*, *Aquí está …*,
*¿Cuánto cuesta …?*, *Me gusta …* — over eleven of the thirteen Palabras
nouns (not *el avión* or *el dolor*, which no frame suits). There is no a /
al frame: none of her nouns is a place. `BUILD_PRINT=1
tools/checks/build.js` prints every sentence to read by eye.

Like Match, a built sentence writes no attempt.

One thing Deb's Build never met: Mum's voices are mixed, so the tile said
as it is placed can come from an ElevenLabs voice by way of the Worker while
the finished sentence comes from Azure. The tile's clip then came back last
and cut the sentence off. `sayAloud` (core.js) now lets only its latest call
play; an overtaken clip is cached but not played. Asserted in `build.js`,
which fails without it.

## v42: Build — Now say it

Xerra's Build grew a *Now say it* box under a built line (its v167, asked
for as *"a record and listen action after it is entered correctly, so I can
practise saying the phrase"*; its chips at v168; its look at v173–v176).
Brought here: Listen (filled green; the sentence is still said as it lands),
the mic, and Yours (filled blue, the same size, faded until there is a take).
Any number of goes, each replacing the last. Next waits while recording or
scoring; Next, Finish and Home stop a take.

Scored this app's way, not Xerra's: `attemptScore` on the take — the whole
phrase, each word by its sounds. There is no model clip analysed here, so no
melody; the words alone. The verdicts are `renderScore`'s; the weakest word is
named under the same guards (none at or above `PASS_GREAT`, none when more
than three tie). Each word is a chip with its score that says the word alone
when tapped, slowly on a second tap of the same chip. Without the speech key
she can record and play Yours; the note says scoring needs Setup.

**Nothing is filed**: a built sentence is not a card, and level two is read
off attempts by phrase id. `tools/checks/build-say.js` asserts the box, the
equal buttons, no key / with key, a chip asking for its word alone, Next
clearing the take, Home stopping one, and that no attempt is written.

## All Phrases folds up (v47)

Asked for as *"concertina the sections and phrases on the all phrases page"*.
At 130 cards the page was one long scroll of banners and rows. Now every
banner is a button and everything starts folded, so the page opens as a short
column of coloured headings. Favourites, Jotted down and Mum's own open
straight onto their cards; a course unit folds twice — it opens onto its
lessons (a step smaller, indented, in a wash of the unit's colour rather than
its fill, so the two levels read apart), and each lesson onto its cards. A
unit's count is the sum of its lessons'.

What she opens stays open (`openFolds` in `phrases.js`, a module-level set,
so for as long as the app is open — not saved): starring a card repaints the
list and must not snap it shut, and coming back from a card should find the
page as she left it. A search opens every fold that has a match, so results
never hide behind a tap, and taps made while searching are not remembered;
clearing the search goes back to what was open before. Toggling flips
`hidden` on the one body rather than repainting (`.fold-body[hidden]` has its
own `display: none`, the `.sheet` trap). `tools/checks/phrases-fold.js`.

## The refreshed look: what its review found (December 2026)

- **Lettering has its own reds, greens and blues.** `--red`, `--green-dark` and
  `--blue-dark` are fills; as words on the dark surfaces they fell as low as
  1.8:1. Words use `--red-ink`, `--ok-ink`, `--link-ink` and `--phrases-ink`,
  each with a light version for dark mode.
- **`render()` calls `applyFestiveTheme()`**, so the festive colours come and go
  with the ribbon when the app is left open past midnight.
- **The ribbon is one line.** When its small text has no room beside the
  greeting it wraps to a second line that the fixed height hides.
- **`.card` is defined twice**, and the later, plainer one flattens any coloured
  edge set by a single class. `.card.aspect-verdict` and friends sit after it.
- `.rows-spaced` is a grid with a `minmax(0, 1fr)` column, or one long row
  pushes the page sideways.

`tools/checks/ui-refresh.js` measures all of it, with the clock pinned.
