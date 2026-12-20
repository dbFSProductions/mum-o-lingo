# The content model

Moved word for word out of `CLAUDE.md` at v29, when `app.js` was split into
modules. It is the history and the reasoning as written at the time: where it
says "in app.js" it now means one of the modules listed in `CLAUDE.md`. Add
new reasoning at the end.

---

## Content model

`content.js` exports `COURSE`: units → lessons → phrases. Rules:

The course is built around one fortnight rather than a general syllabus: Mum
and Dad flying out for Christmas, a fish restaurant, a market run for fish,
cheese, ham and chicken, and cava — the only thing Mum drinks, which is why
the drinks unit is a cava unit and not a coffee one. Five units of three
lessons (El mercado four since v43), five phrases each bar one: **Saludos**, **El cava**,
**El restaurante**, **El mercado**, **La Navidad**. When the trip is over,
that fifth unit is the one to replace.

The cards name real people — Katrina, and John, who drinks red wine and beer.
That is why `cava-3` carries six phrases rather than five: neither of his
drinks was worth dropping to hold the count. Its extra card is **`cava-3-6`,
sitting second in reading order** — array position is what displays, ids are
append-only, so a card added later does not have to sit last on screen. If the
names ever change, they are in `saludos-2-2`, `saludos-2-3` and `cava-3-6`.

- **Phrase ids are stable and referenced by saved attempts.** Never renumber;
  append.
- The **Palabras** cards carry `sounds` and `picture` — see *A word, a sound
  and one ridiculous picture* below. Both are editable fields, so they are
  hers to rewrite and any card may have them, not only a Palabras word. A
  third, `gender`, decides whether the picture paints that word's object blue
  or pink; it is almost always read off the article instead and is written on a
  card only where the article lies.
- A lesson is ~5 phrases — one cup of tea. Keep them that size.
- Every phrase has a `focusNote` written for a **British** English speaker
  learning **Castilian** Spanish — soft d's, silent h, b=v, the 'th' in
  ce/ci/z, tapped r. The notes are the pedagogy, not decoration.
- If Mum's target ever shifts to Latin American Spanish, the focusNotes need
  rewriting (no 'th'), not just the voice — `VOICES` in store.js is
  deliberately es-ES only, and `settings.load()` resets any voice not in
  that list, so add new voices there when the content is ready for them.

Progress (`mumolingo.progress` in localStorage): completed lessons with best
average, and a streak counted in *local* days.

**Nothing is locked.** Every node on the path is open from first launch; the
ticks and the streak record what Mum has done, they don't gate what she may do
next. The old sequential unlocking and its "Unlock all" testing toggle are
gone — don't reintroduce gating as a "fix" for the path looking uniformly
available.

## v43 — The chicken, cleaned

*"Mum wants to order the whole chicken but obviously with the guts out and
cleaned. But still wants the gizzards for stock. If we can split this into a
few extra phrases."* A new lesson, **`mercado-4`, "The chicken, cleaned"**,
after "Chicken, and paying" rather than squeezed into it, so both stay five
cards long:

- *Un pollo entero, limpio, por favor.* — at a pollería *limpio* is gutted
  and cleaned, the one word that does it.
- *Sí, limpio, pero guárdeme las mollejas.* — the answer to *¿Se lo limpio?*,
  which is what she'll be asked.
- *Sin las tripas, por favor.* — belt and braces.
- *Las mollejas me las pone aparte.* — the gizzards in their own bag.
- *Son para hacer caldo.* — why.

*Mollejas* are gizzards at a chicken stall (at a butcher's, of veal or lamb,
they are sweetbreads — not her case). The unit is now 5 / 3 / 3+1 lessons:
El mercado has four. `tools/checks/content.js` asserts unique ids, complete
cards, and that the lesson is on the path and opens.

## v44 — What she might hear back at the chicken stall

*"Add the phrases she might hear back at the stall."* Not new cards: the app
already has the place for these — *You might hear back* under a card (and in
its sheet), each line with a play button and *Keep as a card*. Until now it
was only ever filled by asking the assistant. A course card may now carry
`replies` (`{ text, translation }`) in `content.js`, and `decorate()` /
`repliesFor()` read **hers first** (`library.replies`, fetched or kept),
**then the card's**. So a list she fetches still replaces them, and clearing
hers brings the course's back. They are code, so not in the backup.

Written for the stall, in the `usted` the stallholder will use:

- `mercado-3-1` (*Un pollo entero*): *¿Se lo limpio?*, *¿Lo quiere entero o
  troceado?*, *¿Lo quiere grande o pequeño?*
- `mercado-4-1`: *¿Le dejo los menudillos?*, *¿Se lo preparo para asar?*,
  *Muy bien, un momentito.*
- `mercado-4-2`: *¿Y el hígado y el corazón también?*, *¿Las quiere
  limpias?*, *Vale, se las pongo en una bolsita.*
- `mercado-4-3`: *Sí, claro, se lo dejo limpio.*, *¿Le quito también la
  cabeza y las patas?* (Spanish stalls often leave both on.)
- `mercado-4-4`: *¿El cuello también?*, *Ahí las tiene, en esta bolsa.*
- `mercado-4-5`: *¿Quiere unas carcasas para el caldo?*, *Pues le pongo
  también el cuello.*, *¿Algo más?* (answered by `mercado-3-3`).

They sit behind the same gate as fetched replies: not while a level-two
question stands. `tools/checks/content.js` asserts them, the drill showing
them without asking the assistant, hers winning, and *Keep as a card*.

## v47 — The liver and heart as a card

*"We recently added a line about hearts and livers, for some reason that line
alone was only playing in the phone voice. I deleted it. Can you re-add it."*
The line is v44's reply under `mercado-4-2`, *¿Y el hígado y el corazón
también?*. A reply can't be deleted, so what went was the card she had made
from it with *Keep as a card*: hers, on the phone only, out of reach of the
repo. Re-added as a course card instead, **`mercado-4-6`**, appended to *The
chicken, cleaned* (six cards now, like `cava-3`), with a focusNote. Being in
the course, it ships with the app and can't be lost with the phone's data;
the reply stays where it was and now reads *Kept as a card ✓*.

The phone voice was not explained. With the voices mixed the line is dealt
Immaculada (ElevenLabs; 26 other course lines have her too), with Elvira
standing in. The browser voice is only reached when *both* give nothing back
(`modelAudio` returns null), and neither failure is cached, so the next
press asks again. If it recurs, the drill shows Azure's error in red under
the card (`speech.lastError`), and that message is the thing to look at.
