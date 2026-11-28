// Match: the pairs game.

import { library, settings, matchTally } from "./store.js";
import {
  esc, homeLink, normaliseSentence, sayAloud, shuffle, state, stopEverything, toast, view,
} from "./core.js";
import { render } from "./app.js";

// ------------------------------------------------------------------- match

/* Ported from Deb-o-lingo (her match.js, v64–v65), machinery only. It is a
   game and not a drill: nothing is recorded, no attempt is written, and a
   round moves neither level two nor the streak. Her medals did not come with
   it — this app has no prizes — but the tallies did, in `matchTally` in
   store.js, to be beaten rather than won. The "she" in the comments below is
   whoever is holding the phone. */
export const MATCH_SIZES = [6, 8, 10]; // pairs a round, chosen on the page

/* Six pairs from everything drillable, Spanish down the left and the English
   shuffled down the right. Tap one of each: a pair turns green and is said
   aloud, a miss shakes and is forgotten. A pair never leaves its slot, so the
   columns stay still under her thumb. Two cards with the same English (or the
   same Spanish) can't share a round — that would be a question with two right
   answers. */
/* Two ways to make it harder, both hers to pick on the page and remembered in
   settings: more pairs a round (MATCH_SIZES), and Listen, where the Spanish
   cards are speakers with no writing on them — tap one to hear it, then find
   its English. Listen needs Azure: the browser voice on iOS can accept an
   utterance and never say it, and a round of silent cards is unplayable. A
   card's writing appears once it is matched. */
function roundSize() {
  return MATCH_SIZES.includes(Number(settings.matchPairs)) ? Number(settings.matchPairs) : MATCH_SIZES[0];
}

function listening() {
  return Boolean(settings.matchListen) && settings.hasAzure;
}

function roundMode(game) {
  return `${game.listen ? "listen" : "read"}-${game.pairs.length}`;
}

export function startMatch() {
  stopEverything();
  const size = roundSize();
  const pool = shuffle(library.drillable().filter((p) => p.text.trim() && (p.translation ?? "").trim()));
  const seen = new Set();
  const pairs = [];
  for (const p of pool) {
    const es = `es:${normaliseSentence(p.text)}`;
    const en = `en:${normaliseSentence(p.translation)}`;
    if (seen.has(es) || seen.has(en)) continue;
    seen.add(es);
    seen.add(en);
    pairs.push({ id: p.id, text: p.text, translation: p.translation });
    if (pairs.length === size) break;
  }
  if (pairs.length < 2) {
    toast("Not enough cards to play Match yet.");
    return;
  }
  state.match = {
    pairs,
    right: shuffle([...pairs]),
    picked: null,
    matched: new Set(),
    misses: 0,
    listen: listening(),
    startedAt: Date.now(),
    finishedAt: null,
  };
  state.tab = "match";
  render();
}

export function renderMatch() {
  const game = state.match;
  if (!game) {
    state.tab = "learn";
    return render();
  }
  const card = (side, p, i) => {
    const matched = game.matched.has(p.id);
    const hidden = side === "es" && game.listen && !matched;
    return `<button class="match-card ${matched ? "matched" : ""} ${hidden ? "match-listen" : ""}" data-side="${side}"
             data-id="${esc(p.id)}" lang="${side === "es" ? "es-ES" : "en"}"
             ${hidden ? `aria-label="Spanish card ${i + 1} — tap to hear it"` : ""}>${
               hidden ? `<span aria-hidden="true">🔊</span>` : esc(side === "es" ? p.text : p.translation)
             }</button>`;
  };
  const size = roundSize();
  const option = (attr, value, on, label, disabled = false) =>
    `<button class="match-option" ${attr}="${value}" aria-pressed="${on}" ${disabled ? "disabled" : ""}>${label}</button>`;

  view.innerHTML = `
    <header class="home-head section-head">
      <div class="wordmark">Match</div>
      ${homeLink()}
    </header>
    <div class="match-options">
      <div class="match-choice" role="group" aria-label="Spanish cards">
        ${option("data-match-listen", "0", !game.listen, "Read")}
        ${option("data-match-listen", "1", game.listen, "Listen", !settings.hasAzure)}
      </div>
      <div class="match-choice" role="group" aria-label="Pairs a round">
        ${MATCH_SIZES.map((n) => option("data-match-pairs", n, n === size, n)).join("")}
      </div>
    </div>
    <p class="muted section-intro">${
      game.listen
        ? "Tap a speaker to hear the Spanish, then tap its English. The words show once you've matched them."
        : "Tap a Spanish card to hear it, then tap its English. Tap a matched card to hear it again."
    }${settings.hasAzure ? "" : " <em>Listen</em> needs the Azure key in Settings."}</p>
    <div class="match-bar">
      <span><strong id="match-count">${game.matched.size}</strong> of ${game.pairs.length}</span>
      <span id="match-clock" class="match-clock">0:00</span>
      <span>total <strong id="match-total">${matchTally.total}</strong></span>
    </div>
    <div class="match-grid">
      <div class="match-col">${game.pairs.map((p, i) => card("es", p, i)).join("")}</div>
      <div class="match-col">${game.right.map((p, i) => card("en", p, i)).join("")}</div>
    </div>
    <div id="match-done"></div>`;

  /* A change starts a fresh round: a round is a minute long, and one that
     changed shape halfway would have no honest time. */
  view.querySelector(".match-options").addEventListener("click", (event) => {
    const button = event.target.closest(".match-option");
    if (!button || button.disabled || button.getAttribute("aria-pressed") === "true") return;
    if (button.dataset.matchListen != null) settings.matchListen = button.dataset.matchListen === "1";
    if (button.dataset.matchPairs != null) settings.matchPairs = Number(button.dataset.matchPairs);
    settings.save();
    startMatch();
  });

  view.querySelector(".match-grid").addEventListener("click", (event) => {
    const button = event.target.closest(".match-card");
    if (button) pickMatch(button);
  });

  clearInterval(state.matchTimer);
  state.matchTimer = setInterval(paintMatchClock, 1000);
  paintMatchClock();
  if (game.finishedAt) paintMatchDone();
}

function paintMatchClock() {
  const el = document.getElementById("match-clock");
  const game = state.match;
  if (!el || !game) {
    clearInterval(state.matchTimer);
    state.matchTimer = null;
    return;
  }
  const s = Math.floor(((game.finishedAt ?? Date.now()) - game.startedAt) / 1000);
  el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function pickMatch(button) {
  const game = state.match;
  if (!game) return;
  const { side, id } = button.dataset;
  /* A matched Spanish card says itself again on a tap — asked for by Deb the
     day Match shipped. The English stays inert. An explicit tap goes through
     `sayAloud` whatever the voice is, like every Listen button, so a browser
     voice that fails says so rather than nothing. */
  if (button.classList.contains("matched")) {
    if (side === "es") sayAloud(button, game.pairs.find((p) => p.id === id)?.text ?? button.textContent);
    return;
  }
  if (game.finishedAt) return;
  const picked = game.picked;

  /* A Spanish card says itself when it is picked, in Read as in Listen —
     asked for by Deb: the card is for saying, and hearing it as you choose it
     is half the point. In Listen a second tap says it again and keeps it
     picked, since hearing it again is the whole game there; in Read a second
     tap unpicks it quietly. Only with Azure, as on a match: the browser voice
     on iOS fails silently, and its toast would fire on every tap. */
  const again = picked?.side === "es" && picked.id === id && side === "es";
  if (side === "es" && settings.hasAzure && (game.listen || !again)) {
    sayAloud(button, game.pairs.find((p) => p.id === id)?.text ?? "", "");
  }
  if (game.listen && again) return;

  // Same side: a second tap on the same card unpicks it, any other switches.
  if (!picked || picked.side === side) {
    picked?.button.classList.remove("picked");
    if (picked && picked.id === id && picked.side === side) {
      game.picked = null;
      return;
    }
    button.classList.add("picked");
    game.picked = { side, id, button };
    return;
  }

  picked.button.classList.remove("picked");
  game.picked = null;
  if (picked.id === id) {
    const esButton = side === "es" ? button : picked.button;
    for (const b of [picked.button, button]) b.classList.add("matched");
    if (game.listen) {
      esButton.classList.remove("match-listen");
      esButton.textContent = game.pairs.find((p) => p.id === id)?.text ?? "";
    }
    game.matched.add(id);
    matchTally.recordPair();
    const count = document.getElementById("match-count");
    const total = document.getElementById("match-total");
    if (count) count.textContent = game.matched.size;
    if (total) total.textContent = matchTally.total;
    /* Hear it as it lands — the pair is a card, and a card is for saying.
       Only with Azure: the browser voice on iOS fails silently and the toast
       that names that failure would fire on every pair. */
    /* Said again as it lands, in both modes — unless it is still being said
       from the tap that picked it, which would only cut it off. */
    if (settings.hasAzure && esButton.dataset.busy !== "1") {
      sayAloud(esButton, game.pairs.find((p) => p.id === id)?.text ?? "", "");
    }
    esButton.setAttribute("aria-label", `${esButton.textContent} — tap to hear it again`);
    if (game.matched.size === game.pairs.length) finishMatch();
  } else {
    game.misses += 1;
    for (const b of [picked.button, button]) {
      b.classList.remove("miss");
      void b.offsetWidth; // restart the shake
      b.classList.add("miss");
      setTimeout(() => b.classList.remove("miss"), 500);
    }
  }
}

function finishMatch() {
  const game = state.match;
  game.finishedAt = Date.now();
  const seconds = Math.round((game.finishedAt - game.startedAt) / 1000);
  /* Was this the best clean round of its kind? Asked before the tally takes
     it, so a round that only equals the best is not announced as one (Xerra's
     fix, after Deb's). */
  const previous = matchTally.bestFor(roundMode(game));
  game.best = game.misses === 0 && (previous == null || seconds < previous);
  matchTally.recordRound({ misses: game.misses, seconds, mode: roundMode(game) });
  clearInterval(state.matchTimer);
  state.matchTimer = null;
  paintMatchClock();
  paintMatchDone();
}

function paintMatchDone() {
  const game = state.match;
  const host = document.getElementById("match-done");
  if (!game?.finishedAt || !host) return;
  const seconds = Math.round((game.finishedAt - game.startedAt) / 1000);
  const clean = game.misses === 0;
  const best = matchTally.bestFor(roundMode(game));
  const kind = `${game.pairs.length}-pair ${game.listen ? "listening " : ""}round`;
  const total = matchTally.total;
  host.innerHTML = `
    <div class="card match-result">
      <h2>${
        clean
          ? `Perfect! ${game.pairs.length} of ${game.pairs.length}, no misses.`
          : `Done — ${game.misses} miss${game.misses === 1 ? "" : "es"}.`
      }</h2>
      <p class="muted" style="margin:6px 0 12px">${seconds}s${
        game.best ? ` — your best clean ${kind}` : best != null ? ` · best clean ${kind} ${best}s` : ""
      }. ${total} pair${total === 1 ? "" : "s"} matched all told.</p>
      <div class="btn-row">
        <button class="btn btn-primary" id="match-again">Another round</button>
        <button class="btn btn-ghost" data-go-home="1">Home</button>
      </div>
    </div>`;
  document.getElementById("match-again").onclick = startMatch;
  host.scrollIntoView({ behavior: "smooth", block: "end" });
}
