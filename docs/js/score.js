// After an attempt: the comparison, the score card, and the waveform and pitch canvases.

import { MELODY_FREE, attemptScore, settings, wordScore, wordsScore } from "./store.js";
import { relativeSemitones, resample } from "./audio.js";
import { scoring } from "./speech.js";
import { PASS_GREAT, PASS_OK, PLAY_SVG, esc, player, sayAloud, scoreClass, scoreColour, state, stripTrailingStop, view } from "./core.js";

export function renderComparison() {
  const attempt = state.attempt;
  const timing = timingSummary();

  return `
    <hr style="border:0;border-top:2px solid var(--line);margin:20px 0">

    <div class="btn-row" id="playback-row">
      <button class="btn btn-primary" id="play-model" ${state.modelBlob ? "" : "disabled"}>🔊 Listen again</button>
      <button class="btn btn-you" id="play-you">You</button>
    </div>

    <div class="card" style="margin-top:14px">
      <div class="wave-label" style="color:var(--accent)">Native speaker</div>
      <canvas id="wave-model" height="56"></canvas>
      <div class="wave-label" style="color:var(--you);margin-top:12px">You</div>
      <canvas id="wave-you" height="56"></canvas>
      ${timing ? `<p class="tiny muted" style="margin:10px 0 0">${esc(timing)}</p>` : ""}
    </div>

    <details class="card" id="pitch-details">
      <summary style="cursor:pointer;font-weight:700">Intonation</summary>
      <canvas id="pitch" height="130" style="margin-top:12px"></canvas>
      <p class="tiny muted" style="margin:8px 0 0">
        Both lines are in semitones relative to each speaker's own median, so the
        comparison is about melody rather than how high or low the voice sits.
      </p>
    </details>

    ${
      state.scoringNow
        ? ""
        : attempt && attemptScore(attempt) != null
        ? renderScore(attempt)
        : scoring.lastError
        ? `<div class="notice bad">${esc(scoring.lastError)}</div>`
        : ""
    }`;
}

function timingSummary() {
  const model = state.modelAnalysis?.duration;
  const you = state.attemptAnalysis?.duration;
  if (!model || !you) return null;
  const ratio = you / model;
  if (ratio < 0.8) return `You're about ${Math.round((1 - ratio) * 100)}% quicker than the native speaker.`;
  if (ratio < 1.2) return "Your timing is close to the native speaker — nicely matched.";
  if (ratio < 1.6) return `You're about ${Math.round((ratio - 1) * 100)}% slower than the native speaker.`;
  return `You're taking about ${ratio.toFixed(1)}× as long. Try running the words together more.`;
}

function renderScore(attempt) {
  const score = attemptScore(attempt);
  const circumference = 2 * Math.PI * 30;
  const dash = (score / 100) * circumference;

  /* The dial is the whole phrase: each word by its sounds, the words on
     average, a melody under 60 costing a little (`attemptScore`). The
     verdict talks about the phrase. */
  // When the words are there and the tune is not, say that rather than
  // pointing at words that are already green.
  const words = wordsScore(attempt);
  const tuneIsTheGap =
    typeof attempt.intonation === "number" && words >= PASS_GREAT && attempt.intonation < MELODY_FREE;
  const verdict = tuneIsTheGap && score < PASS_GREAT
    ? "The words are there — now copy the tune. Open Intonation and follow the green line."
    : score >= 95
      ? "Lovely — say it just like that."
      : score >= PASS_GREAT
      ? "Really good. That would be understood without a second thought."
      : score >= PASS_OK
      ? "Good — understandable. The tinted words are the ones to polish."
      : score >= 55
      ? "Getting there. Play the model again and copy the rhythm."
      : "Early days with this one. Slow it down and go word by word.";

  /* Azure's aggregates sit here rather than in the dial. All three are
     generous — they average away the one word she got wrong — so they're worth
     seeing and not worth being judged by. */
  const sub = [
    ["Words", words],
    ["Melody", attempt.intonation],
    ["Accuracy", attempt.accuracy],
    ["Fluency", attempt.fluency],
    ["Complete", attempt.completeness],
    ["Azure", attempt.overall],
  ]
    .filter(([, v]) => v != null)
    .map(
      ([label, value]) =>
        `<div><div class="subscore-label">${label}</div><div class="subscore-value">${Math.round(value)}</div></div>`
    )
    .join("");

  const chips = attempt.words
    .map(
      (word, i) =>
        `<button class="chip ${scoreClass(wordScore(word))}" data-word="${i}">${esc(word.word)}</button>`
    )
    .join("");

  /* The weakest word, named under the dial as the one to work on, with a
     button to hear it on its own. Only when it is short of great — five 95s
     have no weakest word — and a tie is not a finding: every word on the
     lowest score is named, or none when more than three are (the whole
     phrase is then the finding). From Xerra. */
  const scored = attempt.words
    .map((word) => ({ ...word, score: wordScore(word) }))
    .filter((word) => typeof word.score === "number");
  const lowest = scored.length ? Math.min(...scored.map((word) => word.score)) : null;
  const tied = lowest === null || lowest >= PASS_GREAT ? [] : scored.filter((word) => word.score === lowest);
  const weakest = tied.length > 3 ? [] : tied;
  const omitted = weakest.length > 0 && weakest.every((word) => word.errorType === "Omission");
  const weakestNames = weakest.map((word) => `“${esc(word.word)}”`).join(" and ");

  return `
    <div class="card">
      <div class="score-head">
        <div class="dial">
          <svg viewBox="0 0 68 68">
            <circle cx="34" cy="34" r="30" fill="none" stroke="var(--surface-2)" stroke-width="7"/>
            <circle cx="34" cy="34" r="30" fill="none" stroke="${scoreColour(score)}"
                    stroke-width="7" stroke-linecap="round"
                    stroke-dasharray="${dash} ${circumference}"/>
          </svg>
          <div class="dial-value">${Math.round(score)}</div>
        </div>
        <div>
          <div style="font-weight:700">${verdict}</div>
          <div class="subscores">${sub}</div>
        </div>
      </div>

      ${chips ? `<div class="section-label" style="margin:16px 4px 8px">Word by word</div><div class="chips">${chips}</div>` : ""}
      <div id="phoneme-detail"></div>

      ${attempt.transcript ? `<p class="tiny muted" style="margin-top:12px">Heard: ${esc(attempt.transcript)}</p>` : ""}
      ${
        weakest.length
          ? `<p class="tiny muted" style="margin-top:6px">${
              omitted
                ? `${weakestNames} didn't come out at all — that's the one to work on`
                : `Your weakest word${weakest.length > 1 ? "s were" : " was"} ${weakestNames}`
            }. Hear ${weakest.length > 1 ? "them" : "it"} on ${weakest.length > 1 ? "their" : "its"} own, or tap a chip for its sounds.</p>
            ${wordSayRow(weakest.map((word) => word.word))}`
          : ""
      }
    </div>`;
}

/* Hear one word on its own. In Xerra, asked for from the phone: *"one word
   in the sentence is marking me down so I just want to hear that word to get
   it right next time."* Listen plays the whole phrase, and the word she needs
   is a fifth of a second somewhere inside it. So the weakest word gets a play
   button under the dial, and every chip's sound box gets one, with Slow
   beside it — the two speeds Listen offers.

   The word is synthesised on its own, not cut out of the model clip: Azure's
   word timings are for her recording, and the model's are not returned. It
   is cached like any other line, so a second tap costs nothing. A word said
   alone is its full form, a touch fuller than inside the sentence, which is a
   fair thing to copy from anyway. Ported from Xerra. */
function wordSayRow(words, { slow = false } = {}) {
  const buttons = words
    .map(
      (word) =>
        `<button class="say-word" data-say-word="${esc(word)}" aria-label="Hear ${esc(word)}">${PLAY_SVG}${esc(word)}</button>`
    )
    .join("");
  const slowButton =
    slow && words.length === 1
      ? `<button class="say-word" data-say-word="${esc(words[0])}" data-rate="slow" aria-label="Hear ${esc(words[0])} slowly">${PLAY_SVG}Slow</button>`
      : "";
  return `<div class="word-say">${buttons}${slowButton}</div>`;
}

function wireWordSay(root) {
  root?.querySelectorAll("[data-say-word]").forEach((button) =>
    button.addEventListener("click", () =>
      sayAloud(button, stripTrailingStop(button.dataset.sayWord), "Couldn't play that word.", {
        rate: button.dataset.rate === "slow" ? settings.slowRate : 1,
      })
    )
  );
}

export function wireComparison() {
  document.getElementById("play-model")?.addEventListener("click", () => {
    // Bring the playback row to the top so the score and word-by-word detail
    // below it are on screen while she listens.
    document.getElementById("playback-row")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (state.modelBlob) player.play(state.modelBlob);
  });
  document.getElementById("play-you")?.addEventListener("click", () => {
    if (state.attemptBlob) player.play(state.attemptBlob);
  });
  document.getElementById("pitch-details")?.addEventListener("toggle", drawCanvases);
  wireWordSay(view.querySelector(".score-head")?.parentElement);

  view.querySelectorAll("[data-word]").forEach((chip) =>
    chip.addEventListener("click", () => {
      const word = state.attempt.words[Number(chip.dataset.word)];
      const box = document.getElementById("phoneme-detail");
      if (!word) return;
      // The play buttons are there whether or not Azure gave the word any
      // sounds: hearing it is the point of tapping it.
      const say = wordSayRow([word.word], { slow: true });
      box.innerHTML = word.phonemes?.length
        ? `<div class="phoneme-box">
             <div class="tiny muted" style="margin-bottom:6px">Sounds in “${esc(word.word)}”</div>
             ${word.phonemes
               .map(
                 (p) =>
                   `<span class="phoneme"><code>${esc(p.phoneme)}</code><span style="color:${scoreColour(
                     p.score
                   )}">${p.score == null ? "" : Math.round(p.score)}</span></span>`
               )
               .join("")}
             ${say}
           </div>`
        : `<div class="phoneme-box"><p class="tiny muted" style="margin:0">No sound-level detail for “${esc(word.word)}”.</p>${say}</div>`;
      wireWordSay(box);
    })
  );
}

// ----------------------------------------------------------------- canvases

export function drawCanvases() {
  drawWave(document.getElementById("wave-model"), state.modelAnalysis?.envelope, "--accent");
  drawWave(document.getElementById("wave-you"), state.attemptAnalysis?.envelope, "--you");
  drawPitch(document.getElementById("pitch"));
}

function prepare(canvas, height) {
  if (!canvas || !canvas.clientWidth) return null;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, canvas.clientWidth, height);
  return ctx;
}

function drawWave(canvas, envelope, colourVar) {
  const height = 56;
  const ctx = prepare(canvas, height);
  if (!ctx) return;
  if (!envelope?.length) {
    ctx.fillStyle = "rgba(128,128,128,0.25)";
    ctx.fillRect(0, height / 2 - 0.5, canvas.clientWidth, 1);
    return;
  }
  const colour = getComputedStyle(document.documentElement).getPropertyValue(colourVar).trim();
  const width = canvas.clientWidth;
  const barWidth = width / envelope.length;
  ctx.fillStyle = colour;
  envelope.forEach((value, i) => {
    // A floor of 1px keeps silent stretches visible as a hairline rather than
    // vanishing, so the clip's full length reads.
    const barHeight = Math.max(1, value * height * 0.95);
    ctx.fillRect(i * barWidth, height / 2 - barHeight / 2, Math.max(0.8, barWidth - 0.8), barHeight);
  });
}

/* ---------------------------------------------------------------- intonation

   How closely the rise and fall of her take follows the model's: 0–100, or
   null when either clip has too little voiced sound to say. It is the Melody
   sub-score, and below MELODY_FREE it takes a little off the phrase score
   (`attemptScore` in store.js).

   Each contour is put in semitones from its own speaker's median, so a voice
   pitched higher or lower is not marked down, and cut to the stretch from its
   first voiced frame to its last, so a pause before she starts does not shift
   her line against the model's. Both are stretched to the same length and
   compared by correlation: the shape of the melody, not its size — a rise
   where the model rises and a fall where it falls is the whole of it for a
   beginner, and a smaller swing than a native's is not wrong. A correlation
   of INTONATION_FULL or better is 100, none or negative is 0, linear between.
   Since v77 it only takes points off, below MELODY_FREE (store.js).
   A flat, sing-song or upside-down line correlates with nothing and scores
   low; that is the point.

   It is rough: a pitch tracker on a phone recording, compared without lining
   syllables up — on real takes a best effort read anywhere from 49 to 100.
   Hence it can cost a little and never give. */
const INTONATION_POINTS = 60;
const INTONATION_FULL = 0.8;
const INTONATION_MIN_OVERLAP = 12;

/* The tracker throws single frames an octave or more off at the edges of a
   syllable (+17 semitones on the synthetic phrase), and one of those swamps a
   correlation. A frame that jumps more than SPIKE semitones from both its
   neighbours goes, as does anything further than RANGE from the speaker's
   median, which no spoken phrase reaches. */
const INTONATION_SPIKE = 3;
const INTONATION_RANGE = 8;

function cleanSemitones(contour) {
  const semis = relativeSemitones(contour ?? []);
  return semis.map((v, i) => {
    if (v == null || Math.abs(v) > INTONATION_RANGE) return null;
    const before = semis[i - 1], after = semis[i + 1];
    const far = (n) => n == null || Math.abs(n - v) > INTONATION_SPIKE;
    return far(before) && far(after) && (before != null || after != null) ? null : v;
  });
}

export function alignedContours(modelPitch, youPitch, points = INTONATION_POINTS) {
  const span = (contour) => {
    const semis = cleanSemitones(contour);
    const first = semis.findIndex((v) => v != null);
    if (first < 0) return [];
    let last = semis.length - 1;
    while (semis[last] == null) last--;
    return semis.slice(first, last + 1);
  };
  const model = span(modelPitch), you = span(youPitch);
  if (!model.length || !you.length) return null;
  return { model: resample(model, points), you: resample(you, points) };
}

export function intonationScore(modelPitch, youPitch) {
  const aligned = alignedContours(modelPitch, youPitch);
  if (!aligned) return null;
  const pairs = aligned.model
    .map((m, i) => [m, aligned.you[i]])
    .filter(([m, y]) => m != null && y != null);
  if (pairs.length < INTONATION_MIN_OVERLAP) return null;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const mm = mean(pairs.map(([m]) => m)), my = mean(pairs.map(([, y]) => y));
  let cov = 0, vm = 0, vy = 0;
  for (const [m, y] of pairs) {
    cov += (m - mm) * (y - my);
    vm += (m - mm) ** 2;
    vy += (y - my) ** 2;
  }
  // A model with no rise and fall gives nothing to copy: no reading. Her
  // line flat against a moving model is a reading, and it is zero.
  if (!(vm > 0)) return null;
  if (!(vy > 0)) return 0;
  const r = cov / Math.sqrt(vm * vy);
  return Math.round(100 * Math.max(0, Math.min(1, r / INTONATION_FULL)));
}

function drawPitch(canvas) {
  const height = 130;
  const ctx = prepare(canvas, height);
  if (!ctx) return;

  // Lined up as the Melody score lines them up: each from its first voiced
  // frame to its last.
  const aligned = alignedContours(state.modelAnalysis?.pitch, state.attemptAnalysis?.pitch, 160);
  const model = aligned?.model ?? resample(relativeSemitones(state.modelAnalysis?.pitch ?? []), 160);
  const you = aligned?.you ?? resample(relativeSemitones(state.attemptAnalysis?.pitch ?? []), 160);
  const voiced = [...model, ...you].filter((v) => v != null);

  if (!voiced.length) {
    ctx.fillStyle = "rgba(128,128,128,0.6)";
    ctx.font = "12px system-ui";
    ctx.fillText("Not enough voiced sound to read the pitch.", 8, height / 2);
    return;
  }

  const low = Math.min(...voiced);
  const high = Math.max(...voiced);
  const pad = Math.max(1, (high - low) * 0.15);
  const min = low - pad;
  const max = high + pad;
  const width = canvas.clientWidth;
  const y = (value) => height - ((value - min) / (max - min)) * height;

  // Zero line: each speaker's own median, the reference both are measured against.
  if (min < 0 && max > 0) {
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(128,128,128,0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y(0));
    ctx.lineTo(width, y(0));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const styles = getComputedStyle(document.documentElement);
  drawContour(ctx, model, width, y, styles.getPropertyValue("--accent").trim());
  drawContour(ctx, you, width, y, styles.getPropertyValue("--you").trim());
}

function drawContour(ctx, contour, width, y, colour) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  const step = width / (contour.length - 1);
  let penDown = false;
  contour.forEach((value, i) => {
    // Unvoiced frames break the line rather than being drawn through, so
    // consonants and pauses don't invent pitch that wasn't there.
    if (value == null) {
      penDown = false;
      return;
    }
    const point = [i * step, y(value)];
    if (penDown) ctx.lineTo(...point);
    else ctx.moveTo(...point);
    penDown = true;
  });
  ctx.stroke();
}
