// The five ElevenLabs voices (v35). They are offered in Settings after Elvira
// and Álvaro, which stay the default. Choosing one sends /speak its key, in
// Spanish, as account "family" (charged to the family's own key on the
// Worker). When the Worker can't say it — no family key (a 503), a spent
// quota, no card assistant — the line is said in Azure by the voice of the
// same gender, and Save and test says so. Azure is a fake that records which
// voice it was asked for; the Worker is stubbed. Set SHOTS for a screenshot.
const fs = require("fs");
const { open, stubWorker, fakeAzure, toneWav, tally } = require("./lib.js");
const { ok, done } = tally("eleven-voices");

const wav = fs.readFileSync(toneWav(0.6)).toString("base64");
const recordingAzure = `(${fakeAzure})();
  window.__wav = "${wav}";
  window.SpeechSDK.SpeechConfig = { fromSubscription: () => ({}) };
  window.SpeechSDK.SpeechSynthesizer = function (config) {
    this.close = () => {};
    this.speakTextAsync = (text, ok) => {
      (window.__sdk.voices ||= []).push(config.speechSynthesisVoiceName);
      const bytes = Uint8Array.from(atob(window.__wav), (c) => c.charCodeAt(0));
      setTimeout(() => ok({ reason: 9, audioData: bytes.buffer }), 10);
    };
  };`;
const speakOK = { audio: { data: wav, mimeType: "audio/wav" }, model: "eleven_v3" };

async function settingsPage(page) {
  await page.waitForSelector(".tile");
  await page.click("[data-open-settings], #open-settings, .cog, [aria-label='Settings']");
  await page.waitForSelector("#s-voice");
}
const azureVoices = (page) => page.evaluate(() => window.__sdk.voices || []);

(async () => {
  // 1. The select, and a good answer from the Worker.
  let { browser, page, errors } = await open({ settings: { azureKey: "k" }, init: recordingAzure });
  let calls = await stubWorker(page, { "/speak": speakOK });
  await settingsPage(page);
  const options = await page.$$eval("#s-voice option", (os) => os.map((o) => ({ value: o.value, text: o.textContent.trim(), selected: o.selected })));
  ok(options[0]?.value === "es-ES-ElviraNeural" && options[0].selected, "Elvira is first and still the default");
  ok(options[1]?.value === "es-ES-AlvaroNeural", "then Álvaro");
  for (const [id, text] of [["say:monserrat", "Monserrat · Spain · Female · ElevenLabs"], ["say:alfonso", "Alfonso · Spain · Male · ElevenLabs"],
    ["say:borja", "Borja · Spain · Male · ElevenLabs"], ["say:amparo", "Amparo · Spain · Female · ElevenLabs"],
    ["say:immaculada", "Immaculada · Spain · Female · ElevenLabs"]]) {
    ok(options.some((o) => o.value === id && o.text === text), `${id} offered as "${text}"`);
  }

  await page.selectOption("#s-voice", "say:amparo");
  await page.click("#s-test");
  await page.waitForSelector("#s-test-result .notice");
  let note = await page.textContent("#s-test-result");
  let speak = calls.filter((c) => c.path === "/speak").at(-1)?.body;
  ok(speak?.voice === "amparo" && speak?.language === "es-ES" && speak?.account === "family",
    `Save and test asks the Worker for amparo, Spanish, family (${JSON.stringify(speak)})`);
  ok(/Azure and ElevenLabs are working.*Amparo/.test(note), `and says so (${note.trim()})`);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mumolingo.settings")).azureVoice);
  ok(saved === "say:amparo", `the choice is kept (${saved})`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/eleven-settings.png`, fullPage: true });

  // The drill's model audio comes from the Worker, not Azure.
  await page.evaluate(() => { window.__sdk.voices = []; });
  const before = calls.length;
  await page.goto(page.url().split("#")[0]);
  await page.waitForSelector(".tile");
  await page.click('[data-section="practice"]');
  await page.click("[data-lesson]");
  await page.waitForSelector(".drill-text");
  await page.waitForTimeout(1200);
  const drillSpeak = calls.slice(before).filter((c) => c.path === "/speak");
  ok(drillSpeak.length >= 1 && drillSpeak.every((c) => c.body.voice === "amparo" && c.body.account === "family"),
    `the drill's model audio is asked of the Worker (${drillSpeak.length})`);
  ok((await azureVoices(page)).length === 0, `and Azure is not asked to speak (${await azureVoices(page)})`);
  await browser.close();
  const firstErrors = errors;

  // 2. No family key: the Worker refuses, Borja's line is said by Álvaro.
  ({ browser, page, errors } = await open({ settings: { azureKey: "k", azureVoice: "say:borja" }, init: recordingAzure }));
  calls = await stubWorker(page, {}); // everything a 503
  await page.waitForSelector(".tile");
  await page.click('[data-section="practice"]');
  await page.click("[data-lesson]");
  await page.waitForSelector(".drill-text");
  await page.waitForTimeout(1200);
  ok(calls.some((c) => c.path === "/speak" && c.body.voice === "borja"), "Borja was asked of the Worker first");
  let voices = await azureVoices(page);
  ok(voices.length >= 1 && voices.every((v) => v === "es-ES-AlvaroNeural"), `then Azure said it as Álvaro (${voices})`);
  ok(await page.$("#listen:not([disabled])"), "and the drill has its Listen button");
  // The next card does not ask the Worker again for ten minutes.
  const speaksSoFar = calls.filter((c) => c.path === "/speak").length;
  await page.click("#skip");
  await page.waitForTimeout(800);
  ok(calls.filter((c) => c.path === "/speak").length === speaksSoFar, "the next card goes straight to Azure");

  await page.goto(page.url().split("#")[0]);
  await settingsPage(page);
  await page.selectOption("#s-voice", "say:immaculada");
  await page.click("#s-test");
  await page.waitForSelector("#s-test-result .notice");
  note = await page.textContent("#s-test-result");
  ok(/ElevenLabs isn't.*Elvira will speak instead/.test(note), `Save and test names the failure and the stand-in (${note.trim()})`);
  await browser.close();
  const secondErrors = errors;

  // 3. No card assistant at all: straight to Azure, never a call.
  ({ browser, page, errors } = await open({ assistant: false, settings: { azureKey: "k", azureVoice: "say:monserrat" }, init: recordingAzure }));
  calls = await stubWorker(page, { "/speak": speakOK });
  await page.waitForSelector(".tile");
  await page.click('[data-section="practice"]');
  await page.click("[data-lesson]");
  await page.waitForSelector(".drill-text");
  await page.waitForTimeout(1200);
  voices = await azureVoices(page);
  ok(!calls.some((c) => c.path === "/speak"), "without the card assistant the Worker is never asked");
  ok(voices.length >= 1 && voices.every((v) => v === "es-ES-ElviraNeural"), `Monserrat's line is said by Elvira (${voices})`);

  await done(browser, [...firstErrors, ...secondErrors, ...errors]);
})().catch((e) => { console.error(e); process.exit(1); });
