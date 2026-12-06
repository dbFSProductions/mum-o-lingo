// Hear one word (v77, from Xerra). Under the dial the weakest word has a play
// button; a chip's sounds box has a play button and Slow. Each synthesises the
// word on its own, in the card's voice, cached like any line.
//
// The fake Azure scores every word 60 (so both words of the first card tie as
// the weakest) and its synthesiser writes down what it was asked to say and
// answers with a short tone. Each button is pressed and checked by what was
// synthesised and the rate the clip was played at. A take at 95 names no
// weakest word and shows no button. Set SHOTS to keep a screenshot.
const { open, stubWorker, fakeAzure, tally } = require("./lib.js");
const { ok, done } = tally("word-say");

const init = `(${fakeAzure})();
(() => {
  // A tenth of a second of 220 Hz, as WAV bytes.
  const sr = 24000, n = 2400, b = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true);
  b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true);
  b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, "data"); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.round(8000 * Math.sin(2 * Math.PI * 220 * i / sr)), true);
  window.__said = [];
  window.__rates = [];
  window.SpeechSDK.SpeechSynthesizer = function () {
    this.close = () => {};
    this.speakTextAsync = (t, ok) => { window.__said.push(t); setTimeout(() => ok({ reason: 9, audioData: b.buffer.slice(0) }), 10); };
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__rates.push(this.playbackRate); return play.call(this); };
})();`;

async function go(page) {
  await page.click("#record");
  await page.waitForSelector("#record.recording");
  await page.waitForTimeout(700);
  await page.click("#record");
  await page.waitForSelector(".dial-value");
  await page.waitForTimeout(300);
  while (await page.$("#prize-continue")) { await page.click("#prize-continue"); await page.waitForTimeout(150); }
}

(async () => {
  const { browser, page, errors } = await open({
    settings: { azureKey: "k", slowRate: 0.6 },
    init,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  await stubWorker(page);
  await page.click('[data-section="practice"]');
  await page.waitForSelector("[data-lesson]");
  await page.click("[data-lesson]");
  await page.waitForSelector(".drill-text");
  await page.waitForTimeout(1200);
  ok(!(await page.$("[data-say-word]")), "no word buttons before a go");

  // A good take: nothing weak, nothing to hear.
  await go(page);
  ok(!(await page.$(".score-head ~ .word-say, .card > .word-say")), "a take at 95 names no weakest word and has no button");

  // A weak take: every word 60, so the words tie and are all named.
  await page.evaluate(() => { window.__sdk.score = 60; });
  await go(page);
  const words = await page.$$eval(".card > .word-say [data-say-word]", (b) => b.map((x) => x.dataset.sayWord));
  const named = await page.$$eval(".card > p.tiny", (p) => p.map((x) => x.textContent).join(" "));
  ok(words.length >= 1 && words.length <= 3, `the weakest words have buttons (${words.join(", ")})`);
  ok(words.every((w) => named.includes(w)), "and are the words named under the dial");

  await page.evaluate(() => { window.__said.length = 0; window.__rates.length = 0; });
  await page.click(".card > .word-say [data-say-word] >> nth=0");
  await page.waitForFunction(() => window.__rates.length > 0);
  let heard = await page.evaluate(() => ({ said: [...window.__said], rates: [...window.__rates] }));
  const bare = words[0].replace(/[.!?;:,]+$/, "");
  ok(heard.said.includes(bare), `the button says the word on its own (${JSON.stringify(heard.said)})`);
  ok(heard.rates[0] === 1, `at full speed (${heard.rates[0]})`);

  // A chip: its sounds box has the word and Slow.
  if (process.env.SHOTS) {
    await page.$eval(".dial", (d) => d.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${process.env.SHOTS}/word-say.png` });
  }
  await page.click("[data-word] >> nth=1");
  await page.waitForSelector("#phoneme-detail [data-say-word]");
  const box = await page.$$eval("#phoneme-detail [data-say-word]", (b) => b.map((x) => x.textContent.trim()));
  ok(box.length === 2 && box[1] === "Slow", `a chip's box has the word and Slow (${box.join(", ")})`);
  await page.evaluate(() => { window.__said.length = 0; window.__rates.length = 0; });
  await page.click('#phoneme-detail [data-rate="slow"]');
  await page.waitForFunction(() => window.__rates.length > 0);
  heard = await page.evaluate(() => ({ said: [...window.__said], rates: [...window.__rates] }));
  ok(Math.abs(heard.rates[0] - 0.6) < 1e-6, `Slow plays at the slow speed (${heard.rates[0]})`);
  const chipWord = (await page.$$eval("[data-word]", (c) => c.map((x) => x.textContent.trim())))[1].replace(/[.!?;:,]+$/, "");
  ok(heard.said.length === 0 ? chipWord === bare : heard.said.every((t) => t === chipWord), `Slow asks for that chip's word, or plays it from the cache (${JSON.stringify(heard.said)})`);
  if (process.env.SHOTS) {
    await page.$eval("#phoneme-detail", (d) => d.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: `${process.env.SHOTS}/word-say-chip.png` });
  }
  await done(browser, errors);
})().catch((e) => { console.error(e); process.exit(1); });
