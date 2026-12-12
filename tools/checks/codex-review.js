// Codex's review of the ported fixes: a backup names the app that wrote it and
// a sister app's is refused; a take finished after Skip is filed against its
// own card; and — where there are ElevenLabs voices — Download all lesson
// audio never reaches /speak, even when the ten-minute rest runs out part way.
const { open, stubWorker, fakeAzure, tally, STORE } = require("./lib.js");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ok, done } = tally("codex-review");

(async () => {
  const { browser, page, errors } = await open({
    settings: { azureKey: "k", mixVoices: true },
    init: fakeAzure,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  await stubWorker(page);
  await page.waitForSelector(".tile");

  // --- A backup says which app wrote it; another app's is refused.
  const tags = await page.evaluate(async (STORE) => {
    const { library } = await import("/js/store.js");
    const own = JSON.parse(library.exportJSON());
    const refused = (file) => {
      try {
        library.parseBackup(JSON.stringify(file));
        return null;
      } catch (error) {
        return error.message;
      }
    };
    const sister = STORE === "mumolingo" ? "dadolingo" : "mumolingo";
    return {
      app: own.app,
      format: own.format,
      ownOk: refused(own) === null,
      sister: refused({ app: sister, customPhrases: [], attempts: [] }),
      xerra: refused({ app: "xerra", phrases: [], attempts: [] }),
      xerraUntagged: refused({ phrases: [], attempts: [] }),
      newer: refused({ app: STORE, format: 99, customPhrases: [] }),
      untaggedOwn: refused({ customPhrases: [], attempts: [] }),
      noFormat: refused({ app: STORE, customPhrases: [] }),
      stringFormat: refused({ app: STORE, format: "1", customPhrases: [] }),
      formatOnly: refused({ format: 1, customPhrases: [] }),
    };
  }, STORE);
  ok(tags.app === STORE && tags.format === 1, `a backup names its app (${tags.app}, format ${tags.format})`);
  ok(tags.ownOk, "and this app's own backup reads back");
  ok(/not (Deb|Mum|Dad)-o-lingo/.test(tags.sister || ""), `a sister app's backup is refused: ${tags.sister}`);
  ok(/fin·o·lingo/.test(tags.xerra || "") && /fin·o·lingo/.test(tags.xerraUntagged || ""), `fin·o·lingo's, tagged or not, too: ${tags.xerraUntagged}`);
  ok(/newer version/.test(tags.newer || ""), `a newer format is refused: ${tags.newer}`);
  ok(/damaged/.test(tags.noFormat || "") && /damaged/.test(tags.stringFormat || ""), `a tagged file with no format, or a string one, is refused: ${tags.noFormat} / ${tags.stringFormat}`);
  ok(/which app/.test(tags.formatOnly || ""), `a format with no app is refused: ${tags.formatOnly}`);
  ok(tags.untaggedOwn === null, "an untagged file of this app's shape is still accepted");

  // The sheet says so when a file names no app, and not when it does.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-check-"));
  const untagged = path.join(dir, "old.json");
  const tagged = path.join(dir, "new.json");
  fs.writeFileSync(untagged, JSON.stringify({ customPhrases: [], attempts: [] }));
  fs.writeFileSync(tagged, JSON.stringify({ app: STORE, format: 1, customPhrases: [], attempts: [] }));
  const settingsPage = () =>
    page.evaluate(async () => {
      const { state } = await import("/js/core.js");
      state.tab = "settings";
      (await import("/js/app.js")).render();
    });
  await settingsPage();
  await page.setInputFiles("#s-import", untagged);
  await page.waitForSelector("#import-go");
  ok(await page.$("#import-untagged"), "an untagged file: the sheet says it can't tell which app wrote it");
  await page.screenshot({ path: path.join(os.tmpdir(), `${STORE}-import-untagged.png`) });
  await page.click("#sheet [data-close-sheet]");
  await page.setInputFiles("#s-import", tagged);
  await page.waitForSelector("#import-go");
  ok(!(await page.$("#import-untagged")), "a tagged one: no such line");
  await page.click("#sheet [data-close-sheet]");

  // --- A take finished after Skip is card A's, and leaves card B alone.
  const ids = await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const a = library.addPhrase({ text: "Buenos días a todos", translation: "Good morning all" });
    const b = library.addPhrase({ text: "Buenas noches a todos", translation: "Good night all" });
    (await import("/js/core.js")).state.tab = "learn";
    (await import("/js/drill.js")).startPractice([a, b]);
    return { a: a.id, b: b.id };
  });
  await page.waitForSelector("#record");
  await page.waitForTimeout(800);
  await page.click("#record");
  await page.waitForFunction(async () => (await import("/js/core.js")).state.recorder.isRecording);
  await page.waitForTimeout(700);
  await page.evaluate(async () => {
    const { state } = await import("/js/core.js");
    const recorder = state.recorder;
    const stop = recorder.stop.bind(recorder);
    recorder.stop = () => stop().then((r) => new Promise((done) => setTimeout(() => done(r), 400)));
  });
  await page.click("#record");
  await page.click("#skip, #next");
  await page.waitForTimeout(2000);
  const take = await page.evaluate(async (ids) => {
    const { library } = await import("/js/store.js");
    const { state } = await import("/js/core.js");
    return {
      a: library.attemptsFor(ids.a).length,
      b: library.attemptsFor(ids.b).length,
      scored: library.attemptsFor(ids.a)[0]?.overall ?? null,
      onB: state.lesson?.queue[state.lesson.index]?.id === ids.b,
      shown: state.attempt?.phraseID ?? null,
    };
  }, ids);
  ok(take.a === 1 && take.b === 0, `the take is filed against card A (A ${take.a}, B ${take.b})`);
  ok(take.scored != null, `and scored there (${take.scored})`);
  ok(take.onB && take.shown === null, "card B is on screen with no attempt on it");

  // --- Download all lesson audio, across the end of the ElevenLabs rest.
  const eleven = await page.evaluate(async () => {
    const store = await import("/js/store.js");
    const { speech } = await import("/js/speech.js");
    const { cardAssistant } = await import("/js/card-assistant.js");
    if (!store.isElevenVoice) return null;
    const phrases = store.library.drillable().slice(0, 40);
    const isEleven = (p) => store.isElevenVoice(store.voiceFor(p, store.settings));
    const first = phrases.find(isEleven);
    if (!first) return { none: true };
    let asked = 0;
    cardAssistant.speak = async () => {
      asked += 1;
      throw new Error("down");
    };
    // Fails, so the ten-minute rest starts (if a failure earlier hasn't already).
    await speech.modelAudio(first, store.settings);
    const second = phrases.filter(isEleven)[1] ?? first;
    asked = 0;
    await speech.modelAudio(second, store.settings);
    const restStarted = asked === 0; // resting: the Worker is not asked
    const realNow = Date.now;
    let offset = 0;
    const synth = speech.synthesise;
    speech.synthesise = async () => {
      offset = 11 * 60 * 1000; // the rest runs out after the first clip
      return new Blob([new Uint8Array(64)], { type: "audio/mpeg" });
    };
    Date.now = () => realNow() + offset;
    const result = await speech.prefetch(phrases, store.settings);
    Date.now = realNow;
    speech.synthesise = synth;
    return { restStarted, asked, result, elevens: phrases.filter(isEleven).length, assistant: store.settings.hasAssistant };
  });
  if (eleven && !eleven.none) {
    ok(eleven.assistant && eleven.restStarted, `ElevenLabs is resting after a failure (${JSON.stringify(eleven)})`);
    ok(eleven.asked === 0, `the batch asked ElevenLabs ${eleven.asked} times after the rest ran out`);
    ok(eleven.result.skipped === eleven.elevens, `the ${eleven.elevens} ElevenLabs cards are skipped (${eleven.result.skipped})`);
  }

  await done(browser, errors);
})().catch(async (error) => {
  console.log(`  FAIL ${error.stack}`);
  console.log("codex-review: crashed");
  process.exit(1);
});
