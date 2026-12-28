# The drill: the card, asking about it, scoring, level two

Moved word for word out of `CLAUDE.md` at v29, when `app.js` was split into
modules. It is the history and the reasoning as written at the time: where it
says "in app.js" it now means one of the modules listed in `CLAUDE.md`. Add
new reasoning at the end.

---

### The English was the half you had to hunt for

`.drill-translation` was 1rem against the word's 1.55rem, and a full shade
lighter. On a Words card — **Hoy** large, *today* small and grey underneath —
the half you are actually trying to learn was the half you had to look for.
Reported from the phone. It is 1.12rem and one step of weight up now, still
quieter than the word but no longer hiding under it.

## Asking about the card you are practising, and keeping the answer

Getting a card right and not knowing *why* it is right is where practice
stalls. So the lesson carries the same `cardChatPanel` the phrase sheet and the
Add tab use, at the bottom of the page, and an answer worth having can be kept
on the card.

- **Kept per answer, not per conversation.** A chat wanders; the one paragraph
  that explained why it's *me pone* is the part you want under the card next
  time. The button lives inside the answer bubble, and the question that drew
  it is stored with it — an answer with no question in front of it reads like a
  note someone else left.
- **Both halves pick their side of the level-two line, and they pick
  differently.** The printed notes are reference material: out while a question
  is standing *and* out while the meaning is hidden, because a note about a
  card quotes it and always explains it. The ask box shows nothing until you
  type, so it only goes out while the question is standing — but it does have
  to go, because the answer it fetches is built from the card and would
  otherwise be the way round the question.
- **Keeping a note repaints `#drill-notes` in place rather than
  re-rendering.** A `render()` in the drill takes the attempt you are looking
  at off the screen — and throws the conversation away with it.
- **The panel sees the replies, and that needed a Worker change.** They are
  printed under the card she is looking at, so "what does *marchando* mean?"
  is a question about this card — but `validateChat` built its `card` from
  five string fields and dropped everything else, so the tutor was answering
  with no idea what she was pointing at. `card.replies` is now accepted
  (optional, capped at `MAX_REPLIES`, sanitised like any other list) and the
  prompt says what they are. Additive: a card without them sends an empty list
  and the prompt omits the paragraph, so the old Worker and the new client are
  compatible in both directions and the deploy order doesn't matter.
- The sheet is where a note can be dropped again (*Forget this*). The lesson
  prints them and otherwise keeps out of the way.

## The score is your weakest word

Azure has no strictness setting worth having, and every number it returns is
an aggregate. `pronunciationScore` is the worst: for a read phrase in a locale
without prosody assessment — which is every locale but en-US, so es-ES too —
it is `0.6·s0 + 0.2·s1 + 0.2·s2` over accuracy, fluency and completeness
sorted lowest first, and completeness is 100 whenever you say all the words
while fluency on a five-word phrase is nearly always 95+. Two of the three
slots are pinned near the top. `accuracyScore` is a mean over the phrase, so
four good words carry a mangled fifth.

So `attemptScore()` in store.js returns **the lowest word score in the
attempt**, with an `Omission` counting as zero — not saying a word is the
worst way of saying it. The doorman doesn't average Mum; he hears the word she
got wrong. Word detail has been stored on every scored attempt since the first
version, so this reads back over the whole history with no migration; the
aggregates are the fallback for an attempt that somehow has none.

**Know what the bands now mean before you touch them.** `PASS_GREAT` (90) means
*every word in the phrase* cleared 90, and `RECALL_PASS` (75) in store.js means
every word cleared 75, four times over, before a card goes to level two. That is
meant to be hard, and it is a real change in difficulty rather than a bug fix —
the old numbers were 80/60 over Azure's blend, which is roughly 72/50 of actual
worst-word. All four aggregates stay on the card as sub-scores (Azure's own
blend included, labelled), and the card names the weakest word so the dial
points at the chip that earned it.

One thing deliberately left alone: `progress.lessons[].best` still holds
averages recorded under the old scale, so a lesson's stored best can read
higher than anything Mum could score today. Migrating them would mean
inventing numbers; they age out as she repeats lessons.

Xerra scores Catalan through the same call with the same function and the same
constants. Keep them in step.

## Level two: drilling from memory

A card is read aloud until `library.goodAttempts()` reaches `RECALL_AFTER` (4),
then `library.recallReady()` flips it to a memory question: the drill prints
the *English* where the Spanish normally goes and withholds three things, all
of which would answer it — the Spanish text, the `focusNote`, and the
Listen/Slow buttons (the model audio says it out loud). **If you add anything
to the drill card, decide which side of that line it falls on.**

Three flags in `state` carry it: `recall` (this card is a question), `revealed`
(the answer is on screen — always true at level one) and `peeked` (Show me was
used rather than remembering). Recording reveals; so does Show me. Attempts now
carry `mode` — `"listen"`, `"recall"` or `"recall-shown"`. Older attempts have
no `mode`, which reads as `"listen"`, because that is what they were.

An attempt counts toward the four if it scored a pass **or wasn't scored at
all** — with no Azure key there is no score to judge by, and the alternative is
that nothing ever leaves level one on the degraded path.

Deliberately *not* done: peeking doesn't demote a card, and nothing ever comes
back down. Spaced repetition is still the unbuilt feature below, and a decay
rule is the shape it should take, not a special case bolted onto this.

Xerra has the same feature in the same shape — same constants, same flags, same
`mode` values. Keep them in step.

---

## The phrase score: words by their sounds, the melody only costs (v32)

Ported from Deb-o-lingo's v76 and v77, where the long argument is. In short:

- **The score was the weakest word.** In Deb-o-lingo one stubborn sound
  failed the whole card every time and she was disheartened.
- **Averaging Azure's word scores instead let a broad English accent
  through** at 90 and more: Azure's *word* score is far kinder than the
  *sounds* inside it. In a guiri *Un vaso de agua, por favor* the words
  scored 94–100 over sounds as low as 11, 28 and 31.
- So `attemptScore` (store.js): **each word is the mean of its sounds**
  (`wordScore`; Azure's word score only when it gave none; omitted 0;
  inserted words left out); **the phrase is the mean of its words**; and
  **the melody can only cost** — under 60 (`MELODY_FREE`) it takes a fifth
  of the shortfall, at most twelve, and never counts on a take with no words
  heard. The melody is `attempt.intonation`, from `intonationScore` in
  score.js: the correlation of the two pitch lines, each in semitones from
  its own speaker's median and cut to its voiced span. It is too noisy to
  give credit (best efforts read 49–100 on real takes), so it only costs.
- Chips are coloured, and the weakest word is chosen, by `wordScore`. The
  weakest word is named only under 90; a tie names every word on the
  minimum, or none past three. Each named word has a button to hear it on
  its own, and a chip's sounds box has the word and *Slow* (from Xerra).
- Level two reads the new score; `RECALL_PASS` (75) and the bands
  (90 / 75) are unchanged. Every attempt in the history is re-read this way.

Tested against real takes of eight café phrases said three ways on one
phone (best effort, a UK guiri accent, an American impression): best effort
mean 92, guiri 57 and all under 75, impression 41.
`tools/checks/score-accents.js` holds the score to that, from
`tools/checks/fixtures/accent-takes.json` (scores only — no audio, no text).
`phrase-score.js` covers the sums and the melody on synthetic tunes;
`word-say.js` presses the play buttons. One speaker, one evening; the
learner's own best will sit wherever it sits.

Xerra keeps the weakest word.

## v45 — Review, from Xerra

*"Add the review section to mum-o-lingo. Help her practice regularly."*
Review was one of the things Deb-o-lingo and Xerra had and this app did not
(`notes/project.md`). Ported from Xerra's (its v131–v162), on this app's
score and shape:

- **The ladder** (`library.reviewOf`), read off the attempts, never stored.
  A day at a time: a good day one rung up (1, 2, 4, 8, 16, 32, 64 days), a
  day with a miss in it (a go under 75, `RECALL_PASS`) two rungs down, and
  three miss days running rest the card a week. Due from midnight. A go with
  no score counts as said. A card never said has no review.
- **The day's ten** (`reviewSession`, `reviewToday` in drill.js): what is
  due, most overdue first; topped up with cards met before and not said
  today (soonest due first); then the next unsaid cards **in path order**
  — not at random as in Xerra, because Mum is a beginner and the next new
  card is the one she would meet anyway. El pasado is left out (off the
  path). Shuffled when it starts.
- **Put aside**: Skip in Review puts the card away three days, so tomorrow
  is not the same ten (`library.aside`, stored as `mumolingo.reviewAside`,
  in the backup as `reviewAside`). Saying it takes it back out.
- **Done for today**: a go said in Review carries `review: true`; those and
  today's skips count toward the ten (`reviewedToday`). At ten the strip says
  *Done for today ✓ — tap for a few more*, never a backlog count.
- **The strip** is the first thing under the parrot, above Match, purple,
  always there: *10 cards · 2 come back today*, *10 cards to keep your hand
  in*, *4 more to finish today's ten*.
- **The flame**: finishing the day's review lights the day as a lesson does
  (`progress.markDay`), if at least one card was said — the point is coming
  back every day. Repaso and Favourites still don't.
- Level two still applies inside Review: a card that is ready is asked from
  memory, as in a lesson.

Not ported: Xerra's three ways of asking a due card, Weak spots, retiring a
card, the Daily Review size setting, queued-first seed cards. Checked by
`tools/checks/review.js` (ladder, the ten, the strip, a session, the flame,
done for today, the backup), against the fake Azure and microphone.

## The Record button, silent goes, and sounds that follow you (v48)

Xerra's December 2026 code review (its v188) found bugs in code this app
shares. The ones that were here too, and what was done:

- **The Record button went out while still recording** if the card was
  repainted mid-take (the last go's score landing, or the model's voice). The
  button and its line are now looked up each time they are written to
  (`paintRecord`), and `renderDrill` paints them from the recorder.
- **A go the phone couldn't store hung on "Working on it…"**. It is now shown,
  scored and filed, and a toast says the audio wasn't kept. A write the
  browser *aborts* with no error is caught too (`idbPut`'s `onabort`).
- **A go Azure heard nothing in counted as a good one**. It is still filed,
  marked `scoringFailed`, but no longer moves level two, Review or the day's ten.
  A go that couldn't be scored for any other reason (no key, no signal) counts
  as before.
  "Heard nothing" is kept by recording (`scoring.heardNothing`), not in one
  flag: with two goes being scored at once, one read the other's answer.
- **A card missed in Review could vanish for three days**: Retry, then SKIP,
  put it aside. Not if it has had a go today.
- **Listen carried on after you left the page.** `soundTicket` in `core.js`: a
  sound asked for on one page is dropped if you have moved on or stopped it
  before it arrives. `Player.playToken` does the same while a clip is being
  levelled (`audio.js`, still identical in the three sister apps).
- **"No sound came out" for a voice you had cut off**: `browserSpeech.stop()`
  now cancels that warning too, and an error the phone sends a voice because
  it was cut off is no longer taken for silence.
- **Save and practise now with only the English** threw you off the page with
  "Nothing to practise yet". Now nothing is saved, what is typed stays, and it
  says what is missing (or to keep just the English with the other button).

Not here: Xerra's chat, reader, books and Castells bugs (no such pages), the
one-tap delete of a card (deletes already ask twice) and the empty drill with no way out
(an empty lesson already goes back to the path). `tools/checks/drill-fixes.js`.
