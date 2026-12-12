// The fixes ported from Xerra's v181–v182 (its code reviews): a second tap
// on Record no longer leaves the microphone open, a backup is checked whole
// and restored all or nothing (against the real storage quota), a refused
// save is said, Settings shows what a restore replaces, the service worker
// clears only this app's caches, and — where there are ElevenLabs voices —
// Download all lesson audio never asks for them.
const { open, stubWorker, fakeAzure, tally, STORE } = require("./lib.js");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ok, done } = tally("review-fixes");

(async () => {
  const { browser, page, errors } = await open({
    settings: { azureKey: "k", mixVoices: true },
    init: fakeAzure,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  const calls = await stubWorker(page);
  await page.waitForSelector(".tile");

  // --- The service worker clears only its own caches.
  const sw = await page.evaluate(() => fetch("/sw.js").then((r) => r.text()));
  ok(sw.includes(`key.startsWith("${STORE}-")`), "activate deletes only this app's old caches");

  // --- The microphone: a second tap while the first waits is not a leak.
  const mic = await page.evaluate(async () => {
    const { state, stopEverything } = await import("/js/core.js");
    const { Recorder } = await import("/js/audio.js");
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const streams = [];
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await real(c);
      streams.push(s);
      await new Promise((r) => setTimeout(r, 150));
      return s;
    };
    stopEverything();
    state.recorder = new Recorder();
    const first = state.recorder.start().then(() => "started", (e) => e.name);
    await new Promise((r) => setTimeout(r, 20));
    stopEverything(); // what the second tap (and leaving the page) does
    state.recorder = new Recorder();
    const second = state.recorder.start().then(() => "started", (e) => e.name);
    const outcome = [await first, await second];
    const live = () => streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length;
    const during = live();
    stopEverything();
    const after = live();
    navigator.mediaDevices.getUserMedia = real;
    return { outcome, during, after };
  });
  ok(mic.outcome[0] === "AbortError" && mic.outcome[1] === "started", `the first start is cancelled, the second records (${mic.outcome})`);
  ok(mic.during === 1 && mic.after === 0, `one live track while recording, none after (${mic.during}, ${mic.after})`);

  // --- A damaged backup is refused and changes nothing.
  const damaged = await page.evaluate(async () => {
    const { library, backupProblem } = await import("/js/store.js");
    const before = library.customPhrases.length;
    const tries = [
      { customPhrases: [null] },
      { customPhrases: [{ id: "a", text: "x" }, { id: "a", text: "y" }] },
      { customPhrases: [{ id: "a", text: "x", deck: 7 }] },
      { attempts: [{ id: "x", phraseID: 3 }] },
    ];
    return { problems: tries.map(backupProblem), same: library.customPhrases.length === before };
  });
  ok(damaged.problems.every(Boolean), `every damaged file is refused: ${damaged.problems.join(" / ")}`);
  ok(damaged.same, "and nothing changed");

  // --- Restore against the real quota: rolled back, the old library intact.
  const quota = await page.evaluate(async (STORE) => {
    const { library, RestoreFailed } = await import("/js/store.js");
    library.customPhrases.push({ id: "mine-1", text: "Una frase solo mía", translation: "Mine", deck: "Checks" });
    library.saveCustom();
    const before = localStorage.getItem(`${STORE}.customPhrases`) ?? localStorage.getItem(`${STORE}.phrases`);
    const keyOf = () => Object.keys(localStorage).find((k) => localStorage.getItem(k) === before);
    const key = keyOf();
    const filler = "x".repeat(1000);
    const attempts = Array.from({ length: 4800 }, (_, i) => ({ id: `ia-${i}`, phraseID: "imp-1", note: filler }));
    const aboutMe = Array.from({ length: 3000 }, () => ({ role: "learner", text: filler }));
    let thrown = null;
    try {
      library.importJSON({ customPhrases: [{ id: "imp-1", text: "Hola", translation: "Hello" }], attempts, aboutMe });
    } catch (error) {
      thrown = error;
    }
    return { key, failed: thrown instanceof RestoreFailed, message: thrown?.message, same: localStorage.getItem(key) === before };
  }, STORE);
  ok(Boolean(quota.key), `(the own-phrases key is ${quota.key})`);
  ok(quota.failed && /nothing was changed/.test(quota.message || ""), `an import past the quota is rolled back: ${quota.message}`);
  ok(quota.same, "and the own phrases are exactly as before");
  await page.reload();
  await page.waitForSelector(".tile");
  ok(
    await page.evaluate(async () => (await import("/js/store.js")).library.customPhrases.some((p) => p.id === "mine-1")),
    "after a reload the phrase made before the import is still there"
  );

  // --- A refused save is said.
  const said = await page.evaluate(async () => {
    const { library, storageHealth } = await import("/js/store.js");
    const before = storageHealth.failures;
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    library.saveAttempts();
    Storage.prototype.setItem = real;
    await new Promise((r) => setTimeout(r, 50));
    return { counted: storageHealth.failures === before + 1, toast: document.body.textContent.includes("storage is full") };
  });
  ok(said.counted && said.toast, "a refused write is counted and toasted");

  // --- Settings says what a restore replaces; Cancel changes nothing.
  const backup = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fork-check-")), "backup.json");
  fs.writeFileSync(backup, JSON.stringify({ customPhrases: [{ id: "b1", text: "Buenos días", translation: "Good morning" }], attempts: [] }));
  await page.evaluate(async () => {
    const { state } = await import("/js/core.js");
    state.tab = "settings";
    (await import("/js/app.js")).render();
  });
  await page.setInputFiles("#s-import", backup);
  await page.waitForSelector("#import-go");
  const counts = await page.textContent("#import-counts");
  ok(/→\s*1\b/.test(counts), `the sheet gives the counts: ${counts.replace(/\s+/g, " ").trim()}`);
  await page.screenshot({ path: path.join(os.tmpdir(), `${STORE}-import.png`) });
  await page.click("#sheet [data-close-sheet]");
  ok(
    await page.evaluate(async () => (await import("/js/store.js")).library.customPhrases.some((p) => p.id === "mine-1")),
    "Cancel leaves the library alone"
  );

  // --- Download all lesson audio: never the ElevenLabs voices.
  const fetched = await page.evaluate(async () => {
    const store = await import("/js/store.js");
    const { speech } = await import("/js/speech.js");
    const phrases = store.library.drillable().slice(0, 40);
    const result = await speech.prefetch(phrases, store.settings);
    return { result, eleven: Boolean(store.isElevenVoice), all: phrases.length };
  });
  if (fetched.eleven) {
    ok(fetched.result.skipped > 0, `with the mix on, ElevenLabs cards are skipped (${fetched.result.skipped} of ${fetched.all})`);
  }
  ok(!calls.some((c) => c.path === "/speak"), "and nothing was asked of /speak");

  await done(browser, errors);
})().catch(async (error) => {
  console.log(`  FAIL ${error.stack}`);
  console.log("review-fixes: crashed");
  process.exit(1);
});
