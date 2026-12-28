// Bugs found in Xerra's December 2026 review that this app had too. Each block
// says what you would do on the phone.
const { open, stubWorker, fakeAzure, tally } = require("./lib.js");
const { ok, done } = tally("drill-fixes");

(async () => {
  const { browser, page, errors } = await open({
    settings: { azureKey: "k", mixVoices: false },
    init: fakeAzure,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  await stubWorker(page);
  await page.waitForSelector(".tile, #setup-code, .setup-step");

  // Poll in the page: an async predicate given to waitForFunction is truthy at once.
  const until = (what) =>
    page.evaluate(async (what) => {
      const { state } = await import("/js/core.js");
      const tests = {
        recording: () => state.recorder.isRecording,
        scored: () => state.attempt && !state.scoringNow,
        shown: () => state.attempt,
        loaded: () => !state.loadingModel,
      };
      for (let i = 0; i < 120 && !tests[what](); i++) await new Promise((r) => setTimeout(r, 50));
      return Boolean(tests[what]());
    }, what);
  const button = () =>
    page.evaluate(async () => {
      const { state } = await import("/js/core.js");
      return {
        live: state.recorder.isRecording,
        lit: Boolean(document.getElementById("record")?.classList.contains("recording")),
        label: document.getElementById("record-label")?.textContent ?? "",
      };
    });
  /* The app's own handlers are pressed with el.click(): a medal or a banner
     over the button is not what this is about. */
  const press = (selector) => page.evaluate((s) => document.querySelector(s).click(), selector);
  const take = async () => {
    await press("#record");
    await until("recording");
    await page.waitForTimeout(450);
    await press("#record");
  };
  const begin = (from = 0, review = false) =>
    page.evaluate(async ([from, review]) => {
      const { state, stopEverything } = await import("/js/core.js");
      const { startPractice } = await import("/js/drill.js");
      stopEverything();
      state.tab = "learn";
      startPractice(window.__cards.slice(from));
      state.lesson.review = review;
    }, [from, review]);

  await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const { speech, scoring } = await import("/js/speech.js");
    window.__real = { model: speech.modelAudio, score: scoring.score.bind(scoring) };
    window.__cards = ["Buenos días a todos", "Hasta mañana", "Gracias por todo"].map((text, i) =>
      library.addPhrase({ text, translation: `English ${i}`, picture: "A daft scene" })
    );
  });
  const ids = await page.evaluate(() => window.__cards.map((p) => p.id));

  // --- A second go started before the first score arrives.
  await begin();
  await page.waitForSelector("#record");
  await until("loaded");
  await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const { scoring } = await import("/js/speech.js");
    scoring.score = (...args) => new Promise((done) => setTimeout(() => done(window.__real.score(...args)), 1500));
  });
  await take();
  await until("shown");
  await press("#record");
  await until("recording");
  await until("scored");
  await page.waitForTimeout(150);
  const during = await button();
  ok(during.live && during.lit && /^Recording/.test(during.label), `lit and counting when the first score lands (${JSON.stringify(during)})`);
  await page.waitForTimeout(300);
  await press("#record");
  await page.waitForTimeout(400);
  ok(!(await button()).lit, "and it goes out when the second go stops");
  await until("scored");
  const filed = await page.evaluate(async (id) => (await import("/js/store.js")).library.attemptsFor(id).length, ids[0]);
  ok(filed === 2, `both goes are filed (${filed})`);
  await page.evaluate(async () => { (await import("/js/speech.js")).scoring.score = window.__real.score; });

  // --- The model's voice lands while the microphone is opening.
  await page.evaluate(async () => {
    const { speech } = await import("/js/speech.js");
    speech.modelAudio = () => new Promise((done) => (window.__land = (blob = null) => done(blob)));
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await real(c);
      await new Promise((r) => setTimeout(r, 700));
      return stream;
    };
    window.__gum = real;
  });
  await begin(1);
  await page.waitForTimeout(250);
  await press("#record");
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__land());
  await until("recording");
  await page.waitForTimeout(150);
  const opened = await button();
  ok(opened.live && opened.lit, `lit when the voice loads as the mic opens (${JSON.stringify(opened)})`);

  await page.evaluate(async () => {
    navigator.mediaDevices.getUserMedia = window.__gum;
    (await import("/js/speech.js")).speech.modelAudio = window.__real.model;
  });

  // --- Review: a card you missed is shown again, and is not put aside for it.
  await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    library.attempts = [];
    library.aside = {};
    window.__sdk.score = 40;
  });
  await begin(0, true);
  await page.waitForTimeout(300);
  await take();
  await until("scored");
  await press("#banner-retry");
  await press("#skip");
  await page.waitForTimeout(300);
  const again = await page.evaluate(async (id) => {
    const { library } = await import("/js/store.js");
    return { aside: library.isAside(id), due: library.due(Date.now() + 86400000).some((p) => p.id === id) };
  }, ids[0]);
  ok(!again.aside && again.due, `a missed card is still due tomorrow (${JSON.stringify(again)})`);

  // --- Azure hears nothing: the go is kept, but it is not a good one.
  await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    library.attempts = [];
    window.__sdk.score = 95;
    window.__sdk.once = "nomatch";
  });
  await begin(1, true);
  await page.waitForTimeout(300);
  await take();
  await until("scored");
  const tallyOf = () =>
    page.evaluate(async (id) => {
      const { library } = await import("/js/store.js");
      return { filed: library.attemptsFor(id).length, good: library.goodAttempts(id), review: library.reviewOf?.(id) ?? null, today: library.reviewedToday?.() ?? 0 };
    }, ids[1]);
  const silent = await tallyOf();
  ok(silent.filed === 1 && silent.good === 0 && !silent.review && silent.today === 0, `a silent go counts for nothing (${JSON.stringify(silent)})`);
  await page.waitForTimeout(100);
  await take();
  await page.waitForTimeout(300);
  await until("scored");
  const heard = await tallyOf();
  ok(heard.good === 1, `a heard one counts (${JSON.stringify(heard)})`);
  await page.evaluate(async () => {
    const { scoring } = await import("/js/speech.js");
    scoring.score = async () => null;
  });
  await take();
  await page.waitForTimeout(300);
  await until("scored");
  ok((await tallyOf()).good === 2, "and so does one that couldn't be scored for want of a signal");
  await page.evaluate(async () => { (await import("/js/speech.js")).scoring.score = window.__real.score; });

  // --- Two goes at once: the first loses the signal after Azure heard nothing
  // in the second. Only the second is the silent one.
  await page.evaluate(() => {
    const Real = SpeechSDK.SpeechRecognizer;
    let made = 0;
    window.__answers = [];
    window.__recogniser = Real;
    SpeechSDK.SpeechRecognizer = function (config) {
      Real.call(this, config);
      const second = made++ === 1;
      this.recognizeOnceAsync = (heard, failed) =>
        setTimeout(() => {
          window.__answers.push(second ? "second" : "first");
          if (second) heard({ reason: 0, text: "" });
          else failed("Failed to fetch");
        }, second ? 30 : 3000);
    };
  });
  const goesFor = (id) => page.evaluate(async (id) => (await import("/js/store.js")).library.attemptsFor(id).map((a) => ({ id: a.id, at: a.recordedAt, silent: Boolean(a.scoringFailed) })), id);
  const earlier = (await goesFor(ids[1])).map((a) => a.id);
  await take();
  await page.waitForTimeout(500);
  await take();
  await page.waitForTimeout(4500);
  const pair = (await goesFor(ids[1])).filter((a) => !earlier.includes(a.id)).sort((a, b) => a.at.localeCompare(b.at));
  const order = await page.evaluate(() => { SpeechSDK.SpeechRecognizer = window.__recogniser; return window.__answers; });
  ok(order[0] === "second" && order.length > 1, `the second go is answered first (${order.join()})`);
  ok(pair.length === 2 && !pair[0].silent && pair[1].silent, `a go keeps its own answer (${JSON.stringify(pair.map((a) => a.silent))})`);

  // --- The phone can't store the recording.
  await page.evaluate(async () => {
    const { audioStore } = await import("/js/store.js");
    window.__put = audioStore.putRecording;
    audioStore.putRecording = () => Promise.reject(new DOMException("full", "QuotaExceededError"));
  });
  await begin(2);
  await page.waitForTimeout(300);
  await take();
  ok(await until("scored"), "the go still reaches the screen and is scored");
  const kept = await page.evaluate(async (id) => {
    const { library, attemptScore, audioStore } = await import("/js/store.js");
    audioStore.putRecording = window.__put;
    return { score: library.attemptsFor(id)[0] && attemptScore(library.attemptsFor(id)[0]), label: document.getElementById("record-label").textContent, toast: document.getElementById("toast").textContent };
  }, ids[2]);
  ok(kept.score >= 90, `it is filed with its score (${kept.score})`);
  ok(!/Working/.test(kept.label) && /couldn't keep/.test(kept.toast), `the button is free and the phone says why (${kept.toast})`);

  // --- Listen, then leave before the sound arrives.
  const sound = (leave) =>
    page.evaluate(async (leave) => {
      const { state, sayAloud, player, stopEverything, closeSheet, openSheet } = await import("/js/core.js");
      const { speech, browserSpeech } = await import("/js/speech.js");
      let land;
      const real = { model: speech.modelAudio, play: player.play, say: browserSpeech.speak };
      let plays = 0;
      speech.modelAudio = () => new Promise((done) => (land = done));
      player.play = async () => { plays++; };
      browserSpeech.speak = () => { plays++; };
      const b = document.createElement("button");
      if (leave === "sheet") openSheet("x", "y");
      const said = sayAloud(b, "Hola");
      if (leave === "home") { stopEverything(); state.tab = "settings"; }
      if (leave === "tab") state.tab = "settings";
      if (leave === "sheet") closeSheet();
      land(new Blob([new Uint8Array(8)]));
      await said;
      state.tab = "learn";
      speech.modelAudio = real.model;
      player.play = real.play;
      browserSpeech.speak = real.say;
      return { plays, busy: b.dataset.busy };
    }, leave);
  const stay = await sound("stay");
  ok(stay.plays === 1 && stay.busy === "0", `Listen plays when you stay (${JSON.stringify(stay)})`);
  for (const way of ["home", "tab", "sheet"]) {
    const left = await sound(way);
    ok(left.plays === 0 && left.busy === "0", `and not once you have left (${way}: ${JSON.stringify(left)})`);
  }
  // The same while the clip is being levelled, inside the player itself.
  const levelled = await page.evaluate(async () => {
    const { player } = await import("/js/core.js");
    const real = HTMLMediaElement.prototype.play;
    let plays = 0;
    HTMLMediaElement.prototype.play = async function () { plays++; };
    const p = player.play(new Blob([new Uint8Array(64)], { type: "audio/wav" })).catch(() => {});
    player.stop();
    await p;
    const stopped = plays;
    await player.play(new Blob([new Uint8Array(64)], { type: "audio/wav" })).catch(() => {});
    HTMLMediaElement.prototype.play = real;
    return { stopped, after: plays };
  });
  ok(levelled.stopped === 0 && levelled.after === 1, `a clip stopped before it starts stays stopped (${JSON.stringify(levelled)})`);

  // --- The phone's own voice, cut off: no "No sound came out" afterwards.
  const silence = (stop) =>
    page.evaluate(async (stop) => {
      const { browserSpeech } = await import("/js/speech.js");
      const synth = window.speechSynthesis;
      const real = synth.speak;
      Object.defineProperty(synth, "speak", { value: () => {}, configurable: true, writable: true });
      let said = 0;
      browserSpeech.speak("Hola", "es-ES", { onSilent: () => said++ });
      if (stop) browserSpeech.stop();
      await new Promise((r) => setTimeout(r, 1000));
      Object.defineProperty(synth, "speak", { value: real, configurable: true, writable: true });
      return said;
    }, stop);
  ok((await silence(false)) === 1, "a voice that never speaks is reported");
  ok((await silence(true)) === 0, "one you stopped is not");

  /* Cancelling a voice that is already talking sends it an error (the web
     standard says "interrupted"); a real failure sends one too. */
  const errored = (how) =>
    page.evaluate(async (how) => {
      const { browserSpeech } = await import("/js/speech.js");
      const synth = window.speechSynthesis;
      const real = { speak: synth.speak, cancel: synth.cancel };
      const put = (name, value) => Object.defineProperty(synth, name, { value, configurable: true, writable: true });
      let talking = null;
      let said = 0;
      const end = (error) => {
        const was = talking;
        talking = null;
        if (was) setTimeout(() => was.onerror?.({ error }), 10);
      };
      put("speak", (u) => { talking = u; setTimeout(() => u.onstart?.(), 10); });
      put("cancel", () => end(how === "odd" ? "unknown" : "interrupted"));
      browserSpeech.speak("Hola", "es-ES", { onSilent: () => said++ });
      await new Promise((r) => setTimeout(r, 100));
      if (how === "fails") end("synthesis-failed");
      else if (how === "again") browserSpeech.speak("Adiós", "es-ES", { onSilent: () => said++ });
      else browserSpeech.stop();
      await new Promise((r) => setTimeout(r, 100));
      const count = said;
      browserSpeech.stop();
      put("speak", real.speak);
      put("cancel", real.cancel);
      return count;
    }, how);
  ok((await errored("stop")) === 0, "nor one stopped while it was talking");
  ok((await errored("odd")) === 0, "whatever the phone calls it");
  ok((await errored("again")) === 0, "nor one cut off by the next Listen");
  ok((await errored("fails")) === 1, "a voice that breaks still is");

  // --- Add a word with only the English, and Save and practise now.
  await page.evaluate(async () => {
    const { state, stopEverything } = await import("/js/core.js");
    stopEverything();
    state.stage = "path";
    state.lesson = null;
    state.tab = "add-word";
    (await import("/js/app.js")).render();
  });
  await page.waitForSelector("#word-practise");
  await page.fill("#f-translation", "wheelbarrow");
  await press("#word-practise");
  await page.waitForTimeout(200);
  const word = await page.evaluate(async () => {
    const { state } = await import("/js/core.js");
    const { library } = await import("/js/store.js");
    return {
      tab: state.tab, typed: document.getElementById("f-translation")?.value, says: document.getElementById("word-error")?.textContent,
      kept: library.allPhrases().some((p) => p.translation === "wheelbarrow"),
    };
  });
  ok(!word.kept && word.typed === "wheelbarrow" && word.tab === "add-word" && /Fill in the Spanish/.test(word.says), `the page and the words stay, and nothing half-made is saved (${JSON.stringify(word)})`);

  // --- A phone that stops the write part way: an abort, with no error event.
  const aborted = await page.evaluate(async () => {
    const { audioStore } = await import("/js/store.js");
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = real.apply(this, args);
      request.onsuccess = () => this.transaction.abort();
      return request;
    };
    const put = audioStore.putRecording("aborted", new Blob(["x"])).then(() => "kept", () => "refused");
    const answer = await Promise.race([put, new Promise((r) => setTimeout(() => r("never answers"), 1500))]);
    IDBObjectStore.prototype.put = real;
    return answer;
  });
  ok(aborted === "refused", `a stopped write is reported (${aborted})`);

  await done(browser, errors);
})().catch((error) => {
  console.log(`  FAIL ${error.stack}`);
  console.log("drill-fixes: crashed");
  process.exit(1);
});
