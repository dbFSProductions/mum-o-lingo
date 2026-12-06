// The phrase score (v76, v77). The dial was the weakest word; it is now the
// mean of the words, each the mean of its sounds (an omitted word counts
// zero), less a fifth of how far the melody falls under 60 —
// `attemptScore` in store.js, `intonationScore` in score.js.
//
// In the page: the arithmetic, and the melody measure on synthetic phrases
// (the same tune in another voice, slower, quieter, later; flat; upside down).
// Through the drill, twice: the fake Azure is given a synthesiser that returns
// a synthetic statement as the model clip, and the fake microphone says either
// the same tune in another voice (Melody ~100, dial 95: a melody adds nothing)
// or the tune upside down (Melody 0, dial 95 − 0.2·60 = 83). The fake gives
// no sounds, so each word falls back to its word score of 95. Synthetic voices against a fake
// Azure: it says the sums and the wiring are right, not that a real voice
// scores sensibly. Set SHOTS to keep a screenshot of the score card.
const fs = require("fs"), os = require("os"), path = require("path");
const { open, stubWorker, fakeAzure, tally } = require("./lib.js");
const { ok, done } = tally("phrase-score");

/* A spoken-ish phrase: five syllables of a glottal pulse train through two
   formants, consonant noise before each, F0 from `tune(u)` with u running
   0 → 1 over the phrase. Scaled to `level` RMS over the syllables. */
function phrase(sr, { level = 0.05, tune = null, stretch = 1, lead = 0, seed = 1 } = {}) {
  const statement = (u) => (u < 0.4 ? 110 + 100 * u : 150 - 110 * (u - 0.4));
  const f0 = tune || statement;
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const n = Math.floor(sr * (2 * stretch + lead)), out = new Float32Array(n);
  const syl = [[0.15, 0.35], [0.42, 0.62], [0.7, 0.95], [1.05, 1.3], [1.38, 1.7]].map(([a, b]) => [a * stretch + lead, b * stretch + lead]);
  const res = (f, bw) => { const r = Math.exp(-Math.PI * bw / sr); return { a1: 2 * r * Math.cos(2 * Math.PI * f / sr), a2: -r * r, y1: 0, y2: 0 }; };
  const formants = [res(700, 120), res(1200, 150)];
  let phase = 0, sum = 0, count = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = Math.max(0, (t - lead) / stretch) / 2;
    phase += f0(u) / sr; let v = 0;
    if (phase >= 1) { phase -= 1; v = 1; }
    const on = syl.find(([a, b]) => t >= a && t < b);
    v *= on ? Math.sin(Math.PI * (t - on[0]) / (on[1] - on[0])) ** 0.6 : 0;
    for (const f of formants) { const y = v + f.a1 * f.y1 + f.a2 * f.y2; f.y2 = f.y1; f.y1 = y; v = y; }
    out[i] = v + (syl.some(([a]) => t >= a - 0.06 && t < a) ? rnd() * 0.3 : 0) + rnd() * 0.002;
    if (on) { sum += out[i] ** 2; count++; }
  }
  const k = level / Math.sqrt(sum / count);
  return out.map((v) => v * k);
}

function wavBytes(samples, sr) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  return b;
}

function micFile(samples, sr, name) {
  const pad = new Float32Array(sr);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lingo-check-")), name);
  fs.writeFileSync(file, wavBytes(Float32Array.from([...pad, ...samples, ...pad]), sr));
  return file;
}

// The model: the statement at 24 kHz, as Azure would hand back, in base64.
const MODEL = wavBytes(phrase(24000, { level: 0.1 }), 24000).toString("base64");

/* fakeAzure, then a synthesiser that answers every request with MODEL. */
const init = `(${fakeAzure})();
(() => {
  const bytes = Uint8Array.from(atob(${JSON.stringify(MODEL)}), (c) => c.charCodeAt(0));
  window.SpeechSDK.SpeechSynthesizer = function () {
    this.close = () => {};
    this.speakTextAsync = (t, ok) => setTimeout(() => ok({ reason: 9, audioData: bytes.buffer.slice(0) }), 20);
  };
})();`;

async function takeOne(mic, label) {
  const { browser, page, errors } = await open({
    settings: { azureKey: "k" },
    init,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${mic}`],
  });
  await stubWorker(page);
  await page.click('[data-section="practice"]');
  await page.waitForSelector("[data-lesson]");
  await page.click("[data-lesson]");
  await page.waitForSelector(".drill-text");
  await page.waitForTimeout(1500); // the model clip arrives and is analysed
  await page.click("#record");
  await page.waitForSelector("#record.recording");
  await page.waitForTimeout(2800);
  await page.click("#record");
  await page.waitForSelector(".dial-value");
  await page.waitForTimeout(300);
  while (await page.$("#prize-continue")) { await page.click("#prize-continue"); await page.waitForTimeout(150); }
  const read = await page.evaluate(() => {
    const subs = Object.fromEntries([...document.querySelectorAll(".subscores > div")].map((d) =>
      [d.querySelector(".subscore-label").textContent, Number(d.querySelector(".subscore-value").textContent)]));
    const attempts = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith(".attempts"))) || "[]");
    return { dial: Number(document.querySelector(".dial-value").textContent), subs, stored: attempts.at(-1)?.intonation,
      weakest: document.querySelector(".score-head")?.parentElement.textContent.includes("weakest word") };
  });
  if (process.env.SHOTS) {
    await page.$eval(".dial", (d) => d.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${process.env.SHOTS}/phrase-score-${label}.png` });
  }
  return { browser, page, errors, read };
}

(async () => {
  // The sums and the melody measure, in the page.
  const { browser, page, errors } = await open({ settings: { azureKey: "k" }, init: fakeAzure });
  const sums = await page.evaluate(async (src) => {
    const { attemptScore, wordsScore } = await import("/js/store.js");
    const { intonationScore } = await import("/js/score.js");
    const { pitchContour } = await import("/js/audio.js");
    const phrase = eval(`(${src})`);
    const w = (...scores) => scores.map((score, i) => (score === "omit"
      ? { word: `w${i}`, score: 0, errorType: "Omission" } : { word: `w${i}`, score, errorType: "None" }));
    const P = (o) => pitchContour(phrase(48000, o), 48000);
    const model = P({});
    const statement = (u) => (u < 0.4 ? 110 + 100 * u : 150 - 110 * (u - 0.4));
    return {
      oneBad: attemptScore({ words: w(100, 100, 100, 40) }),
      omitted: attemptScore({ words: w(90, 90, "omit") }),
      withMelody: attemptScore({ words: w(100, 100, 100, 40), intonation: 50 }),
      goodMelody: attemptScore({ words: w(100, 100, 100, 40), intonation: 100 }),
      sounds: attemptScore({ words: [{ word: "vaso", score: 94, errorType: "None", phonemes: [{ score: 74 }, { score: 75 }, { score: 41 }, { score: 11 }] }] }),
      inserted: attemptScore({ words: [...w(80, 90), { word: "x", score: 0, errorType: "Insertion", phonemes: [] }] }),
      silentTune: attemptScore({ words: w("omit", "omit"), intonation: 100 }),
      nullMelody: attemptScore({ words: w(80, 90), intonation: null }),
      words: wordsScore({ words: w(80, 90), intonation: 0 }),
      noWords: attemptScore({ words: [], accuracy: 70 }),
      nothing: attemptScore({ words: [] }),
      melody: {
        "same, quieter": intonationScore(model, P({ level: 0.01, seed: 3 })),
        "voice higher": intonationScore(model, P({ tune: (u) => 1.4 * statement(u), seed: 4 })),
        "slower": intonationScore(model, P({ stretch: 1.3, seed: 5 })),
        "late start": intonationScore(model, P({ lead: 0.6, seed: 6 })),
        "smaller swing": intonationScore(model, P({ tune: (u) => 130 + (statement(u) - 130) / 2, seed: 7 })),
        flat: intonationScore(model, P({ tune: () => 125, seed: 9 })),
        "upside down": intonationScore(model, P({ tune: (u) => 260 - statement(u), seed: 11 })),
        silence: intonationScore(model, new Array(100).fill(null)),
      },
    };
  }, phrase.toString());
  ok(sums.oneBad === 85, `one bad word costs a little, not everything (${sums.oneBad}; was 40)`);
  ok(sums.omitted === 60, `a word left out counts zero (${sums.omitted})`);
  ok(Math.abs(sums.withMelody - 83) < 1e-9, `a melody under 60 takes a fifth of the shortfall (${sums.withMelody})`);
  ok(sums.goodMelody === 85, `a good melody adds nothing (${sums.goodMelody})`);
  ok(Math.abs(sums.sounds - 50.25) < 1e-9, `a word is the mean of its sounds, not Azure's word score (${sums.sounds})`);
  ok(sums.inserted === 85, `an inserted word is not part of the card (${sums.inserted})`);
  ok(sums.silentTune === 0, `nothing said scores 0 whatever the melody (${sums.silentTune})`);
  ok(sums.nullMelody === 85, `no melody reading: words alone (${sums.nullMelody})`);
  ok(sums.words === 85, "wordsScore ignores the melody");
  ok(sums.noWords === 70 && sums.nothing === null, "no words: Azure's accuracy, then nothing");
  const m = sums.melody;
  for (const k of ["same, quieter", "voice higher", "slower", "late start", "smaller swing"]) ok(m[k] >= 90, `melody: ${k} scores high (${m[k]})`);
  for (const k of ["flat", "upside down"]) ok(m[k] <= 10, `melody: ${k} scores low (${m[k]})`);
  ok(m.silence === null, "melody: nothing voiced is no reading, not zero");
  ok(!errors.length, `no console errors in the sums (${errors.join(" | ")})`);
  await browser.close();

  // Through the drill: the same tune in another voice, then upside down.
  const same = await takeOne(micFile(phrase(48000, { tune: (u) => 1.3 * (u < 0.4 ? 110 + 100 * u : 150 - 110 * (u - 0.4)), seed: 21 }), 48000, "same.wav"), "same");
  ok(same.read.stored >= 90, `the same tune: Melody stored on the attempt (${same.read.stored})`);
  ok(same.read.subs.Melody === same.read.stored && same.read.subs.Words === 95, `Words and Melody under the dial (${JSON.stringify(same.read.subs)})`);
  ok(same.read.dial === 95, `a good melody leaves the dial on the words (${same.read.dial})`);
  ok(!same.read.weakest, "every word at 95: no weakest word named");
  ok(!same.errors.length, `no console errors (${same.errors.join(" | ")})`);
  await same.browser.close();

  const flipped = await takeOne(micFile(phrase(48000, { tune: (u) => 260 - (u < 0.4 ? 110 + 100 * u : 150 - 110 * (u - 0.4)), seed: 22 }), 48000, "flipped.wav"), "flipped");
  ok(flipped.read.stored <= 10, `the tune upside down: Melody low (${flipped.read.stored})`);
  ok(flipped.read.dial === Math.round(95 - 0.2 * Math.max(0, 60 - flipped.read.stored)), `and the dial loses a fifth of its shortfall under 60 (${flipped.read.dial})`);
  ok(/copy the tune/.test(await flipped.page.textContent(".score-head")), "the verdict says the tune is the gap");
  await done(flipped.browser, flipped.errors);
})().catch((e) => { console.error(e); process.exit(1); });
