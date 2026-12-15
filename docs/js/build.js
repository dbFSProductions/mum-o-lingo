// Build, the sentence game: an English prompt, a tray of Spanish tiles, put them in order.

import { COURSE_LANGUAGE, FRAMES } from "./content.js";
import { library, settings, buildTally, genderOf, attemptScore, wordScore } from "./store.js";
import {
  PASS_GREAT, PASS_OK, PLAY_SVG, esc, homeLink, normaliseSentence, player, sayAloud, scoreClass, scoreColour, shuffle, state,
  stopEverything, toast, view,
} from "./core.js";
import { Recorder } from "./audio.js";
import { scoring } from "./speech.js";
import { render } from "./app.js";

/* Ported from Deb-o-lingo (her v69–v71) at v38, in The Past's square. There
   it was asked for as a game that gets her "to combine words and build
   sentences": Match trains recognising a word; this trains the step after
   it, going from a meaning to Spanish in the right order. The machinery is
   Deb's unchanged; the frames are Mum's own (FRAMES in content.js), built
   round her Palabras nouns and the trip — the bar, the market, the presents.

   A sentence is a frame from FRAMES (content.js) with one of her nouns in the
   gap. The frame's chunks are one tile each ("me pone", "por favor") because a
   frame is learnt as a unit; the article and the noun are two, because el or
   la — un or una, al or a la — is the one real decision in the sentence. The
   tray carries three tiles too many: the article of the other gender, another
   noun the frame takes, and another frame's opening. Punctuation and capitals
   are off the tiles — "¿Me" would say where it goes — and on the finished
   line.

   Tap a tray tile to place it (it says itself), tap a placed one to send it
   back; no dragging. Check commits. A wrong Check counts a miss, marks every
   placed tile right / wrong place / doesn't belong until a tile moves, and
   gives one line saying why (`hintFor`); two misses offer Show me, which
   counts as one more. A right one is said aloud (Azure only, as in Match)
   and the line shows in full.

   Nothing here writes an attempt: a built sentence is not a card, and level
   two is read off attempts by phrase id. It keeps a lifetime tally in
   `buildTally` (Deb's is inside her prizes; Mum has none). */

export const BUILD_ROUND = 6;
const DECOYS = 3;

const ARTICLES = {
  indef: { m: "un", f: "una" },
  def: { m: "el", f: "la" },
  a: { m: "al", f: "a la" },
};

/* One of her words as a frame needs it, read through the library so her edit
   shows. Null for a word that is gone, or no longer starts with el / la — the
   article rule has nothing to work from — or is one of the el-but-feminine
   nouns (el agua), where un / al would be wrong. */
export function nounFor(frame, id) {
  const phrase = library.phraseById(id);
  if (!phrase) return null;
  const words = phrase.text.trim().split(/\s+/);
  const article = words[0]?.toLowerCase();
  const gender = genderOf(phrase);
  if (!["el", "la"].includes(article) || words.length < 2 || !gender) return null;
  if ((article === "el") !== (gender === "m")) return null;
  const english =
    frame.english?.[id] ??
    String(phrase.translation ?? "")
      .replace(/\([^)]*\)/g, " ")
      .split(/[,;]/)[0]
      .replace(/^\s*the\s+/i, "")
      .replace(/\s+/g, " ")
      .trim();
  if (!english) return null;
  return { id, noun: words.slice(1).join(" "), gender, english };
}

const capFirst = (line) => line.replace(/^([¿¡]?)(\p{L})/u, (m, mark, letter) => mark + letter.toUpperCase());

/** A frame and a noun made into one question: its answer tiles, its decoys, its two lines. */
export function makeSentence(frame, word) {
  const articles = ARTICLES[frame.article];
  const article = articles[word.gender];
  const wrong = articles[word.gender === "m" ? "f" : "m"];
  const answer = frame.tiles.flatMap((t) => (t === "{np}" ? [article, word.noun] : [t]));
  const np =
    frame.article === "indef"
      ? `${/^[aeiou]/i.test(word.english) ? "an" : "a"} ${word.english}`
      : `the ${word.english}`;
  const taken = new Set(answer);
  const decoys = [];
  /* What each decoy is, so a hint can say why it doesn't belong. */
  const decoyOf = {};
  const offer = (text, why) => {
    if (text && !taken.has(text) && decoys.length < DECOYS) {
      taken.add(text);
      decoys.push(text);
      decoyOf[text] = why;
    }
  };
  offer(wrong, { kind: "article" });
  for (const id of shuffle([...frame.nouns])) {
    const other = id === word.id ? null : nounFor(frame, id);
    if (other && other.noun !== word.noun) {
      offer(other.noun, { kind: "noun", english: other.english });
      break;
    }
  }
  for (const other of shuffle(FRAMES.filter((f) => f.id !== frame.id))) {
    offer(other.tiles[0], { kind: "opener", english: other.gist ?? "" });
    if (decoys.length >= DECOYS) break;
  }
  return {
    frameId: frame.id,
    nounId: word.id,
    rule: frame.article,
    article,
    wrong,
    noun: word.noun,
    gender: word.gender,
    english: word.english,
    decoyOf,
    answer,
    tiles: shuffle([...answer, ...decoys]).map((text, i) => ({ i, text })),
    es: capFirst(frame.es.replace("{np}", `${article} ${word.noun}`)),
    en: capFirst(frame.en.replace("{np}", np).replace("{noun}", word.english)),
  };
}

/* Six sentences, a different frame each where it can be and never the same
   noun twice, so one word doesn't carry the round. */
function dealRound() {
  const frames = shuffle([...FRAMES]);
  const options = frames.map((frame) => ({
    frame,
    words: shuffle(frame.nouns.map((id) => nounFor(frame, id)).filter(Boolean)),
  }));
  const used = new Set();
  const round = [];
  while (round.length < BUILD_ROUND) {
    let added = false;
    for (const { frame, words } of options) {
      if (round.length >= BUILD_ROUND) break;
      const word = words.find((w) => !used.has(w.id));
      if (!word) continue;
      used.add(word.id);
      round.push(makeSentence(frame, word));
      added = true;
    }
    if (!added) break;
  }
  return shuffle(round);
}

export function startBuild() {
  stopEverything();
  const items = dealRound();
  state.build = {
    items,
    index: 0,
    placed: [],
    tries: 0,
    solved: false,
    shown: false,
    marks: null, // what the last Check found, slot by slot — see marksFor
    hint: null, // the one line under the sentence saying why
    slipped: false, // the wrong article was on the line at a Check: say why when solved
    misses: 0,
    startedAt: Date.now(),
    finishedAt: null,
  };
  state.tab = "build";
  render();
}

export function renderBuild() {
  const game = state.build;
  if (!game) {
    state.tab = "learn";
    return render();
  }
  view.innerHTML = `
    <header class="home-head section-head">
      <div class="wordmark">Build</div>
      ${homeLink()}
    </header>
    <p class="muted section-intro">Put the Spanish together. Tap a word to place it, tap it again to take it back — and watch your el and la.</p>
    <div class="match-bar">
      <span><strong id="build-count">${Math.min(game.index + 1, game.items.length)}</strong> of ${game.items.length}</span>
      <span>misses <strong id="build-misses">${game.misses}</strong></span>
      <span>total <strong id="build-total">${buildTally.total}</strong></span>
    </div>
    <div id="build-card"></div>`;
  if (!game.items.length) {
    document.getElementById("build-card").innerHTML = `<div class="card"><p>No sentences to build — the words they need have all been edited or deleted.</p></div>`;
    return;
  }
  paintBuild();
}

/* What a Check found, slot by slot, kept on `game.marks` so a repaint keeps
   it, and cleared the moment she moves a tile — a half-updated set of marks
   would lie. Each has a glyph as well as a colour (CSS), so it never rests
   on colour alone:
     ok     the right word in the right place          green ✓
     place  in the sentence, but not here              amber ↔
     out    not in this sentence at all                red ✕, struck through
   Marking a slot right does not give the answer away: she has committed and
   paid a miss, and nothing in the tray is marked. */
export function marksFor(item, placed) {
  return placed.map((text, slot) =>
    text === item.answer[slot] ? "ok" : item.answer.includes(text) ? "place" : "out"
  );
}

const em = (text) => `<em lang="es-ES">${esc(text)}</em>`;
const strong = (text) => `<strong lang="es-ES">${esc(text)}</strong>`;

/* Why the article is what it is, in one line — the point of the game. */
function articleReason(item) {
  const kind = item.gender === "m" ? "an <strong>el</strong> word" : "a <strong>la</strong> word";
  if (item.rule === "indef") return `${em(item.noun)} is ${kind} — so ${strong(item.article)}, not ${esc(item.wrong)}.`;
  if (item.rule === "a" && item.gender === "m") return `${em(item.noun)} is ${kind}, and a + el squeezes into ${strong("al")}.`;
  if (item.rule === "a") return `${em(item.noun)} is ${kind} — ${strong("a la")}, not al.`;
  return `${em(item.noun)} is ${kind} — ${strong(`${item.article} ${item.noun}`)}.`;
}

/* One hint after a wrong Check, the most useful that applies — several at
   once is a lecture. The wrong noun first: the article hangs on the noun, so
   until the noun is right a hint about its article is about the wrong word —
   asked for in those words, "show that the noun needs correction first and
   then correct the article" (v71; v70 had the article first). Then the wrong
   article, because el or la is what the game is for; then an opening from
   another sentence; then a gap; then the order, which gets more specific on
   the second miss. Written here, never asked of the Worker: one line,
   instant, and read before it shipped. */
export function hintFor(item, placed, tries) {
  const stray = (kind) => placed.find((text) => item.decoyOf[text]?.kind === kind);
  const noun = stray("noun");
  if (noun) return `${em(noun)} is the ${esc(item.decoyOf[noun].english)} — this one wants the ${esc(item.english)}.`;
  if (placed.includes(item.wrong)) return articleReason(item);
  const opener = stray("opener");
  if (opener) return `${em(opener)} is “${esc(item.decoyOf[opener].english)}” — this sentence starts another way.`;
  const short = item.answer.length - placed.length;
  if (short > 0) {
    return short === 1
      ? "One word short — there's still one in the tray for this."
      : `${short} words short — they're still in the tray.`;
  }
  const at = (text) => placed.indexOf(text);
  if (at(item.noun) !== -1 && at(item.noun) < at(item.article)) {
    return `The little word goes first: ${strong(`${item.article} ${item.noun}`)}.`;
  }
  if (tries < 2) return "All the right words — just the order.";
  return `Right words. Start with ${strong(item.answer[0])}.`;
}

/* Everything on the page that changes, repainted on its own — never through
   render(), which would jump the page and cut off the sentence being said. */
function paintBuild() {
  const game = state.build;
  const host = document.getElementById("build-card");
  if (!game || !host) return;
  const count = document.getElementById("build-count");
  const misses = document.getElementById("build-misses");
  if (count) count.textContent = Math.min(game.index + 1, game.items.length);
  if (misses) misses.textContent = game.misses;
  const total = document.getElementById("build-total");
  if (total) total.textContent = buildTally.total;
  if (game.finishedAt) return paintBuildDone(host);

  const item = game.items[game.index];
  const tile = (t, where, mark = "") =>
    `<button class="build-tile ${mark ? `mark-${mark}` : ""}" data-tile="${t.i}" data-where="${where}" lang="es-ES">${esc(t.text)}</button>`;
  const placed = game.placed.map((i) => item.tiles[i]);
  const verdict = game.shown ? "That's how it goes." : game.tries ? "¡Eso es! Got there." : "¡Perfecto!";
  host.innerHTML = `
    <div class="card build-card ${game.solved ? "solved" : ""}">
      <p class="build-prompt">${esc(item.en)}</p>
      <div class="build-line" aria-label="Your sentence">${
        game.solved
          ? `<span class="build-said" lang="es-ES">${esc(item.es)}</span>`
          : placed.map((t, slot) => tile(t, "line", game.marks?.[slot])).join("") ||
            `<span class="build-empty">Tap the words below</span>`
      }</div>
      <p class="build-hint" aria-live="polite" ${game.hint && !game.solved ? "" : "hidden"}>${game.solved ? "" : game.hint ?? ""}</p>
      ${
        game.solved
          ? `<p class="build-verdict">${verdict}</p>
             ${game.slipped ? `<p class="build-why">${articleReason(item)}</p>` : ""}
             ${sayBlock(game)}
             <div class="btn-row">
               <button class="btn btn-primary" id="build-next" ${game.hearing || state.recorder.isRecording ? "disabled" : ""}>${
                 game.index + 1 < game.items.length ? "Next" : "Finish"
               }</button>
             </div>`
          : `<div class="build-tray">${item.tiles
              .map((t) => (game.placed.includes(t.i) ? `<span class="build-tile build-gap" aria-hidden="true">${esc(t.text)}</span>` : tile(t, "tray")))
              .join("")}</div>
             <div class="btn-row">
               ${game.tries >= 2 ? `<button class="btn btn-ghost" id="build-show">Show me</button>` : ""}
               <button class="btn btn-primary" id="build-check" ${game.placed.length && !game.marks ? "" : "disabled"}>Check</button>
             </div>`
      }
    </div>`;

  const card = host.firstElementChild;
  card.addEventListener("click", (event) => {
    const button = event.target.closest("button.build-tile");
    if (!button || game.solved) return;
    const i = Number(button.dataset.tile);
    const placing = button.dataset.where === "tray";
    if (placing) game.placed.push(i);
    else game.placed = game.placed.filter((x) => x !== i);
    game.marks = null;
    game.hint = null;
    paintBuild();
    if (placing) sayTile(item.tiles[i].text);
  });
  document.getElementById("build-check")?.addEventListener("click", checkBuild);
  document.getElementById("build-show")?.addEventListener("click", showBuild);
  document.getElementById("build-next")?.addEventListener("click", nextBuild);
  const listen = document.getElementById("build-listen");
  listen?.addEventListener("click", () => sayAloud(listen, item.es));
  document.getElementById("build-record")?.addEventListener("click", toggleSay);
  card.querySelectorAll("[data-say-chip]").forEach((chip) => chip.addEventListener("click", () => sayChip(chip)));
  document.getElementById("build-yours")?.addEventListener("click", () => {
    if (!game.take?.blob) return;
    stopEverything();
    player.play(game.take.blob).catch(() => toast("Couldn't play that clip."));
  });
  return card;
}

// ------------------------------------------------------------- say it

/* Now say it — from Xerra's Build (its v167–v176), where it was asked for as
   "a record and listen action after it is entered correctly, so I can
   practise saying the phrase". Under the built line: Listen (the model,
   filled green), the mic, and Yours (her last take, filled blue, faded until
   there is one). With the Azure key a take is scored this app's way — the
   whole phrase, each word by its sounds (`attemptScore`; there is no model
   melody here, so the words alone) — and its words shown as chips, each of
   which says its word when tapped (again for slow). Without the key she can
   still hear herself. As many goes as she likes; each replaces the last.

   Nothing is filed. A built sentence is not a card, and level two is read off
   attempts by phrase id — the rule Build kept from the start. Next waits
   while she records or it scores; leaving (Next, Home) stops a take. */
const MIC_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z"/><path d="M19 11a7 7 0 0 1-14 0" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 18v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;

function sayBlock(game) {
  const recording = state.recorder.isRecording;
  return `
    <div class="say-box">
      <span class="say-label">Now say it</span>
      <div class="say-row">
        <button class="btn btn-primary say-listen" id="build-listen"><span class="say-btn-main">${PLAY_SVG}Listen</span></button>
        <button class="record say-record${recording ? " recording" : ""}" id="build-record"
                aria-label="${recording ? "Stop recording" : "Record yourself saying it"}" aria-pressed="${recording}"
                ${game.hearing ? "disabled" : ""}>
          <span class="record-ring"></span>${MIC_SVG}
        </button>
        <button class="btn btn-you say-yours" id="build-yours" ${game.take?.blob && !recording ? "" : "disabled"}><span class="say-btn-main">${PLAY_SVG}Yours</span></button>
      </div>
      <p class="tiny muted say-note" id="build-say-note">${esc(
        game.sayNote ??
          (settings.hasAzure
            ? "Tap the mic, say it, tap again. As many goes as you like."
            : "Tap the mic, say it, tap again, then play Yours. Scoring needs the speech key — finish Setup.")
      )}</p>
      <div id="build-say-result">${takeResult(game)}</div>
    </div>`;
}

const sayable = (word) => String(word ?? "").replace(/^[¿¡"«“(]+|[.,!?;:…»"”)]+$/g, "");

function takeResult(game) {
  const scored = game.take?.scored;
  if (!scored) return "";
  const score = attemptScore(scored);
  const words = (scored.words ?? [])
    .map((word) => ({ word: word.word, score: wordScore(word) }))
    .filter((word) => typeof word.score === "number");
  const lowest = words.length ? Math.min(...words.map((w) => w.score)) : null;
  const tied = lowest === null || lowest >= PASS_GREAT ? [] : words.filter((w) => w.score === lowest);
  const weakest = tied.length > 3 ? [] : tied;
  const verdict =
    score == null
      ? "Heard, not scored."
      : score >= 95
      ? "Lovely — say it just like that."
      : score >= PASS_GREAT
      ? "Really good. That would be understood without a second thought."
      : score >= PASS_OK
      ? "Good — understandable. The tinted words are the ones to polish."
      : score >= 55
      ? "Getting there. Play Listen again and copy the rhythm."
      : "Early days with this one. Slow it down and go word by word.";
  const circumference = 2 * Math.PI * 30;
  const dial =
    score == null
      ? ""
      : `<div class="dial">
          <svg viewBox="0 0 68 68">
            <circle cx="34" cy="34" r="30" fill="none" stroke="var(--line)" stroke-width="7"/>
            <circle cx="34" cy="34" r="30" fill="none" stroke="${scoreColour(score)}" stroke-width="7" stroke-linecap="round"
                    stroke-dasharray="${(score / 100) * circumference} ${circumference}"/>
          </svg>
          <div class="dial-value">${Math.round(score)}</div>
        </div>`;
  return `
    <div class="say-result">
      ${dial}
      <div class="say-result-text">
        <b>${verdict}</b>
        ${weakest.length ? `<span class="muted">Weakest: ${weakest.map((w) => `“${esc(sayable(w.word))}”`).join(" and ")}</span>` : ""}
        ${scored.transcript ? `<span class="muted">Heard: ${esc(scored.transcript)}</span>` : ""}
      </div>
    </div>
    ${
      words.length
        ? `<div class="chips say-chips">${words
            .map(
              (w) =>
                `<button class="chip say-chip ${scoreClass(w.score)}" data-say-chip="${esc(sayable(w.word))}" lang="es-ES"
                         aria-label="Hear ${esc(sayable(w.word))}">${PLAY_SVG}${esc(sayable(w.word))} <b>${Math.round(w.score)}</b></button>`
            )
            .join("")}</div>
           <p class="tiny muted say-chip-note">Tap a word to hear it; tap it again to hear it slowly.</p>`
        : ""
    }`;
}

/* A chip says its word alone (Xerra's v168): a second tap on the same chip
   says it at Slow's rate, the next at full speed again — one control rather
   than a row of Slow buttons under every chip. */
function sayChip(chip) {
  const game = state.build;
  if (!game || state.recorder.isRecording) return;
  const word = chip.dataset.sayChip;
  const slow = game.lastChip === word && !game.lastChipSlow;
  game.lastChip = word;
  game.lastChipSlow = slow;
  sayAloud(chip, word, "Couldn't play that word.", { rate: slow ? settings.slowRate : 1 });
}

async function toggleSay() {
  const game = state.build;
  if (!game?.solved || game.hearing) return;
  const item = game.items[game.index];
  const note = (text) => {
    game.sayNote = text;
    const el = document.getElementById("build-say-note");
    if (el) el.textContent = text;
  };
  const still = () => state.build === game && game.items[game.index] === item && game.solved;
  if (state.recorder.isRecording) {
    clearInterval(state.levelTimer);
    state.levelTimer = null;
    game.hearing = true;
    const result = await state.recorder.stop();
    if (!still()) return;
    if (!result) {
      game.hearing = false;
      game.sayNote = "Too short — try again.";
      paintBuild();
      return;
    }
    game.take = { blob: result.blob, scored: null };
    if (!settings.hasAzure) {
      game.hearing = false;
      game.sayNote = "Play Yours to hear it beside Listen.";
      paintBuild();
      return;
    }
    game.sayNote = "Scoring…";
    paintBuild();
    const scored = await scoring.score(result.blob, { text: item.es, language: COURSE_LANGUAGE }, settings);
    if (!still()) return;
    game.hearing = false;
    game.take.scored = scored;
    game.sayNote = scored ? "Again? Tap the mic." : scoring.lastError || "Couldn't score that. Try again.";
    paintBuild();
    return;
  }
  stopEverything();
  state.recorder = new Recorder();
  try {
    await state.recorder.start();
  } catch (error) {
    // Cancelled while waiting for the mic (a second tap, or leaving): not an error.
    if (error?.name === "AbortError") return;
    toast(
      String(error?.name) === "NotAllowedError"
        ? "Microphone blocked. Allow it in Safari's site settings."
        : "Couldn't start recording."
    );
    return;
  }
  if (!still()) {
    state.recorder.cancel();
    return;
  }
  game.sayNote = null;
  paintBuild();
  const listening = () => note(`Listening… ${state.recorder.elapsed().toFixed(1)}s. Tap again when you've said it.`);
  listening();
  state.levelTimer = setInterval(listening, 100);
}

/* A tile says itself as it goes onto the line — asked for so that she hears
   the words as she builds. Placing only: taking one back is undoing, and
   silence keeps the two gestures apart. Every tile speaks alike, decoys too,
   so the sound carries no verdict. Azure only, as in Match: the iOS browser
   voice can fail silently, and its toast would fire on every tap. The busy
   flag goes on the tile just painted onto the line, which the next repaint
   replaces — so a quick second tap is never refused as busy; it stops the
   first and is said instead. */
function sayTile(text) {
  if (!settings.hasAzure) return;
  const line = document.querySelectorAll(".build-line .build-tile");
  const el = line[line.length - 1];
  if (el) sayAloud(el, text, "");
}

function checkBuild() {
  const game = state.build;
  const item = game.items[game.index];
  const placed = game.placed.map((i) => item.tiles[i].text);
  if (placed.includes(item.wrong)) game.slipped = true;
  if (normaliseSentence(placed.join(" ")) === normaliseSentence(item.answer.join(" "))) {
    solve();
    return;
  }
  game.misses += 1;
  game.tries += 1;
  game.marks = marksFor(item, placed);
  game.hint = hintFor(item, placed, game.tries);
  paintBuild();
  // The shake is the moment it lands; the marks are what stays.
  document.querySelectorAll(".build-line .build-tile:not(.mark-ok)").forEach((el) => {
    el.classList.add("miss");
    setTimeout(() => el.classList.remove("miss"), 500);
  });
}

function showBuild() {
  const game = state.build;
  const item = game.items[game.index];
  game.misses += 1;
  game.shown = true;
  game.marks = null;
  game.hint = null;
  const free = [...item.tiles];
  game.placed = item.answer.map((text) => {
    const at = free.findIndex((t) => t && t.text === text);
    const t = free[at];
    free[at] = null;
    return t.i;
  });
  solve();
}

function solve() {
  const game = state.build;
  game.solved = true;
  if (!game.shown) buildTally.recordBuilt();
  const card = paintBuild();
  /* Said as it lands, like a matched pair — Azure only, because the browser
     voice on iOS fails silently and its toast would fire on every sentence.
     Listen beside it goes through sayAloud whatever the voice. */
  const listen = document.getElementById("build-listen");
  if (settings.hasAzure && listen) sayAloud(listen, game.items[game.index].es, "");
  card?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
}

function nextBuild() {
  const game = state.build;
  if (game.index + 1 >= game.items.length) {
    stopEverything();
    game.finishedAt = Date.now();
    buildTally.recordBuildRound({ misses: game.misses });
    paintBuild();
    return;
  }
  stopEverything();
  Object.assign(game, {
    index: game.index + 1, placed: [], tries: 0, solved: false, shown: false, marks: null, hint: null, slipped: false,
    take: null, hearing: false, sayNote: null, lastChip: null, lastChipSlow: false,
  });
  paintBuild();
}

function paintBuildDone(host) {
  const game = state.build;
  const seconds = Math.round((game.finishedAt - game.startedAt) / 1000);
  const n = game.items.length;
  const total = buildTally.total;
  host.innerHTML = `
    <div class="card match-result">
      <h2>${game.misses ? `Done — ${game.misses} miss${game.misses === 1 ? "" : "es"}.` : `Perfect! ${n} of ${n}, no misses.`}</h2>
      <p class="muted" style="margin:6px 0 12px">${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}. ${total} sentence${total === 1 ? "" : "s"} built all told.</p>
      <div class="btn-row">
        <button class="btn btn-primary" id="build-again">Another round</button>
      </div>
    </div>`;
  document.getElementById("build-again").onclick = startBuild;
}
