// The newest five goes of each phrase are kept and older ones folded into a
// summary (from Xerra's v190). What is read off the history — level two, the
// best score, Review and the prizes where the app has them — must read as it
// did over the whole of it; the recordings go with the goes; a phone that is
// already full must come back to life; and a restore or a delete the phone
// refuses changes nothing.
const { open, stubWorker, fakeAzure, tally, STORE } = require("./lib.js");
const { ok, done } = tally("history-limit");

(async () => {
  const { browser, page, errors } = await open({ settings: { azureKey: "k", setupDone: true }, init: fakeAzure });
  await stubWorker(page);
  await page.waitForSelector(".tile");

  // --- Random histories, whole and pruned, must say the same.
  const same = await page.evaluate(async () => {
    const { library, attemptScore, awards, localDay } = await import("/js/store.js");
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const id = library.drillable()[0].id;
    const bad = [];
    let folded = 0;
    let medals = 0;
    const DAY = 86400e3;
    if (awards) {
      awards.earned = {};
      awards.since = localDay(new Date(Date.now() - 40 * DAY)); // Some goes are older than the prizes.
    }
    for (let round = 0; round < 300; round++) {
      const all = [];
      let days = 5 + Math.floor(random() * 60);
      while (days > 0) {
        const goes = 1 + Math.floor(random() * 4);
        for (let g = 0; g < goes; g++) {
          const at = new Date();
          at.setHours(8, g * 7, 0, 0);
          at.setDate(at.getDate() - days);
          const sound = () => Math.round(40 + random() * 60);
          const word = (w) => ({ word: w, score: 97, errorType: "None", phonemes: [{ phoneme: "", score: sound() }, { phoneme: "", score: sound() }, { phoneme: "", score: sound() }] });
          all.push({
            id: `r${round}-${all.length}`, phraseID: id, recordedAt: at.toISOString(),
            ...(random() < 0.1
              ? { words: [], overall: null, accuracy: null, ...(random() < 0.5 ? { scoringFailed: true } : {}) }
              : { words: [word("a"), { ...word("b"), errorType: random() < 0.1 ? "Omission" : "None" }], overall: 60 + random() * 40, intonation: Math.round(random() * 100) }),
          });
        }
        days -= 1 + Math.floor(random() * 5);
      }
      const read = () => JSON.stringify([
        library.goodAttempts(id), library.recallReady(id), library.bestScore(id), library.reviewOf?.(id),
        awards?.proSummary(library.attempts, library.past),
        awards?.pending(library.attempts, library.past).filter((p) => p.id.startsWith("pro-")),
      ]);
      library.past = {};
      library.attempts = [...all];
      const whole = read();
      if (awards) medals += awards.pending(library.attempts, {}).filter((p) => p.id.startsWith("pro-")).length;
      const scores = Object.fromEntries(all.map((a) => [a.id, attemptScore(a)]));
      library.prune(); // in one go, as at start
      const once = read();
      const kept = library.attempts.map((a) => a.id).join();
      const moved = library.attempts.some((a) => attemptScore(a) !== scores[a.id]);
      library.past = {};
      library.attempts = [];
      for (const a of all) { // and a go at a time, as day follows day
        library.attempts.push(a);
        library.prune([id]);
      }
      const daily = read();
      const newest = all.slice(-5).map((a) => a.id).join();
      if (whole !== once || whole !== daily || kept !== newest || moved) bad.push({ whole, once, daily, kept, newest, moved });
      folded += library.past[id]?.n ?? 0;
    }
    return { bad: bad.length, first: bad[0], folded, medals: awards ? medals : null, phonemes: JSON.stringify(library.attempts).includes("phonemes") };
  });
  ok(same.bad === 0, `300 random histories read the same after pruning (${JSON.stringify(same.first)})`);
  ok(same.folded > 5000, `and there was something to fold (${same.folded})`);
  if (same.medals !== null) ok(same.medals > 300, `with pronunciation prizes among them (${same.medals})`);
  ok(!same.phonemes, "older goes drop the sound-by-sound detail, and keep their score");

  // --- Today's goes all stay until tomorrow.
  const today = await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const id = library.drillable()[0].id;
    library.past = {};
    library.attempts = [];
    for (let i = 0; i < 8; i++) library.recordAttempt({ id: `t${i}`, phraseID: id, recordedAt: new Date().toISOString(), overall: 90, words: [] });
    return library.attemptsFor(id).length;
  });
  ok(today === 8, `eight goes today are all kept today (${today})`);

  // --- A full phone: the history planted on disk, storage filled, the app started.
  const planted = await page.evaluate(async (STORE) => {
    const { library, audioStore, awards, localDay } = await import("/js/store.js");
    const cards = library.drillable().slice(0, 40);
    const goes = [];
    for (let i = 0; i < 2000; i++) {
      const p = cards[i % cards.length];
      goes.push({
        id: `f${i}`, phraseID: p.id, recordedAt: new Date(Date.now() - (2100 - i) * 3600e3 - 2 * 86400e3).toISOString(), duration: 1, mode: "listen",
        // The one go over 90, long since gone from the newest five.
        overall: i === 0 ? 95 : 85,
        words: p.text.split(/\s+/).map((word) => ({ word, score: 90, errorType: "None", phonemes: [...word].map(() => ({ phoneme: "", score: 90 })) })), engine: "Azure",
      });
    }
    await audioStore.putRecording("f0", new Blob(["old"]));
    await audioStore.putRecording("f1999", new Blob(["new"]));
    localStorage.removeItem(`${STORE}.past`);
    localStorage.setItem(`${STORE}.attempts`, JSON.stringify(goes));
    let summary = null;
    if (awards) {
      awards.since = localDay(new Date(Date.now() - 200 * 86400e3));
      awards.earned = {};
      awards.save();
      summary = JSON.stringify(awards.proSummary(goes, {}));
    }
    let i = 0;
    for (const size of [100000, 1000, 100]) {
      try {
        for (;;) localStorage.setItem(`filler${i++}`, "x".repeat(size));
      } catch { /* full */ }
    }
    let full = false;
    try { localStorage.setItem("probe", "x".repeat(200)); localStorage.removeItem("probe"); } catch { full = true; }
    library.past = {};
    library.attempts = goes;
    return { full, summary, good: library.goodAttempts(cards[0].id), id: cards[0].id, size: localStorage.getItem(`${STORE}.attempts`).length };
  }, STORE);
  ok(planted.full, "(the phone is full)");
  await page.reload();
  await page.waitForSelector(".tile");
  await page.waitForTimeout(500);
  const freed = await page.evaluate(async ({ id, STORE }) => {
    const { library, audioStore, awards } = await import("/js/store.js");
    const read = {
      size: localStorage.getItem(`${STORE}.attempts`).length,
      kept: library.attemptsFor(id).length,
      all: library.attempts.length,
      good: library.goodAttempts(id),
      old: Boolean(await audioStore.getRecording("f0")),
      new: Boolean(await audioStore.getRecording("f1999")),
      left: localStorage.getItem(`${STORE}.purgedAudio`),
      summary: awards ? JSON.stringify(awards.proSummary(library.attempts, library.past)) : null,
      earned: awards ? awards.earned["pro-90"] ?? null : null,
    };
    library.recordAttempt({ id: "after", phraseID: id, recordedAt: new Date().toISOString(), overall: 80, words: [], engine: "Azure" });
    read.saves = localStorage.getItem(`${STORE}.attempts`).includes('"after"');
    return read;
  }, { id: planted.id, STORE });
  ok(freed.kept === 5 && freed.all === 200, `five goes each are left (${freed.kept}, ${freed.all} in all)`);
  ok(freed.size < planted.size / 8, `the history shrank from ${planted.size} to ${freed.size}`);
  ok(freed.good === planted.good && freed.good === 50, `the good goes still count (${freed.good} of ${planted.good})`);
  ok(!freed.old && freed.new, "the old go's recording is gone, the new one's is there");
  ok(freed.left === "[]", `nothing is left waiting to be cleared (${freed.left})`);
  ok(freed.saves, "and a new go saves");
  if (planted.summary) {
    ok(freed.summary === planted.summary, `the prize counts are what they were (${freed.summary})`);
    ok(Math.abs(new Date(freed.earned) - (Date.now() - 2100 * 3600e3 - 2 * 86400e3)) < 120e3, `a medal only an old go had won is given, on its own day (${freed.earned})`);
  }

  // --- The phrase's sheet says so.
  await page.evaluate(async (id) => {
    const { library } = await import("/js/store.js");
    (await import("/js/phrases.js")).showPhrase(library.phraseById(id));
  }, planted.id);
  ok(/46 older goes cleared/.test((await page.textContent("#p-past")) ?? ""), "the phrase's sheet says how many older goes were cleared (45, and one more when the new go came)");
  await page.locator("#p-past").scrollIntoViewIfNeeded();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${STORE}-history.png` });
  await page.evaluate(async () => (await import("/js/core.js")).closeSheet());

  // --- If the summary can't be written, nothing is let go.
  const refused = await page.evaluate(async ({ id, STORE }) => {
    const { library } = await import("/js/store.js");
    for (const key of Object.keys(localStorage)) if (key.startsWith("filler")) localStorage.removeItem(key);
    library.attempts = Array.from({ length: 9 }, (_, i) => ({ id: `q${i}`, phraseID: id, recordedAt: new Date(Date.now() - (20 - i) * 86400e3).toISOString(), overall: 90, words: [] }));
    library.saveAttempts();
    const disk = () => localStorage.getItem(`${STORE}.attempts`) + localStorage.getItem(`${STORE}.past`);
    const before = disk();
    const real = Storage.prototype.setItem;
    let once = true;
    Storage.prototype.setItem = function (key, value) {
      if (key === `${STORE}.past` && once) { once = false; throw new DOMException("full", "QuotaExceededError"); }
      return real.call(this, key, value);
    };
    library.prune();
    Storage.prototype.setItem = real;
    return { memory: library.attempts.length, disk: before === disk() };
  }, { id: planted.id, STORE });
  ok(refused.memory === 9 && refused.disk, `a refused summary puts everything back (${refused.memory})`);

  // --- A delete the phone refuses keeps the card and its audio.
  const kept = await page.evaluate(async (STORE) => {
    const { library, audioStore } = await import("/js/store.js");
    const card = library.addPhrase({ text: "Una prueba", translation: "A test" });
    library.keepNote(card.id, { question: "q", answer: "a" });
    library.recordAttempt({ id: "mine", phraseID: card.id, recordedAt: new Date().toISOString(), overall: 90, words: [] });
    await audioStore.putRecording("mine", new Blob(["mine"]));
    const disk = () => JSON.stringify(Object.entries(localStorage).sort());
    const before = disk();
    const real = Storage.prototype.setItem;
    let once = true;
    Storage.prototype.setItem = function (key, value) {
      if (key === `${STORE}.notes` && once) { once = false; throw new DOMException("full", "QuotaExceededError"); }
      return real.call(this, key, value);
    };
    const gone = await library.removePhrase(card.id);
    Storage.prototype.setItem = real;
    const after = { gone, card: Boolean(library.phraseById(card.id)?.notes.length), audio: Boolean(await audioStore.getRecording("mine")), disk: disk() === before };
    const then = await library.removePhrase(card.id);
    return { ...after, then, left: Boolean(library.phraseById(card.id)) || Boolean(await audioStore.getRecording("mine")) };
  }, STORE);
  ok(!kept.gone && kept.card && kept.audio && kept.disk, `a refused delete keeps the card, its note and its recording (${JSON.stringify(kept)})`);
  ok(kept.then && !kept.left, "and one that is saved takes them all");

  // --- Older goes ride in the backup, and a whole history from an old one is folded.
  const backup = await page.evaluate(async () => {
    const { library, awards, backupProblem } = await import("/js/store.js");
    const id = library.drillable()[0].id;
    library.past = {};
    library.attempts = Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, phraseID: id, recordedAt: new Date(Date.now() - (30 - i) * 86400e3).toISOString(), overall: 71 + i, words: [] }));
    const whole = JSON.parse(library.exportJSON());
    delete whole.past;
    delete whole.app;
    delete whole.format;
    library.prune();
    const read = () => JSON.stringify([library.goodAttempts(id), library.bestScore(id), library.reviewOf?.(id), library.attemptsFor(id).length, awards?.proSummary(library.attempts, library.past)]);
    const now = read();
    const file = library.exportJSON();
    library.past = {};
    library.attempts = [];
    library.importJSON(file);
    const back = read();
    library.importJSON(JSON.stringify(whole));
    const legacy = read();
    const one = (extra) => backupProblem({ customPhrases: [], ...extra });
    return {
      now, back, legacy,
      damage: [
        one({ attempts: [{ id: "a", phraseID: "n", words: "x" }] }), one({ notes: { n: "x" } }),
        one({ replies: { n: [null] } }), one({ overrides: { n: { text: 5 } } }), one({ customPhrases: [{ id: "a", text: "x", situation: 7 }] }),
      ],
    };
  });
  ok(backup.now === backup.back, `levels, Review and prizes survive a backup (${backup.now} / ${backup.back})`);
  ok(backup.now === backup.legacy, `a backup holding the whole history is folded to the same (${backup.legacy})`);
  ok(backup.damage.every(Boolean), `broken lists are refused (${backup.damage.join(" / ")})`);

  // --- The same damage already on the phone doesn't stop the app.
  await page.evaluate((STORE) => {
    localStorage.setItem(`${STORE}.attempts`, JSON.stringify([{ id: "a", phraseID: "n", recordedAt: new Date().toISOString(), words: "x" }]));
    localStorage.setItem(`${STORE}.replies`, JSON.stringify({ n: "x" }));
    localStorage.setItem(`${STORE}.favourites`, "{}");
  }, STORE);
  await page.reload();
  await page.waitForSelector(".tile");
  ok(await page.$(".tile"), "and a damaged list already on the phone doesn't stop the app opening");

  // --- Damaged older goes are refused, not dropped; and a small backup fits
  // on a phone filled by its own history (Agy review).
  const agy = await page.evaluate(async (STORE) => {
    const { library, backupProblem } = await import("/js/store.js");
    const id = library.drillable()[0].id;
    const goes = (n, words) => Array.from({ length: n }, (_, i) => ({ id: `z${i}`, phraseID: id, recordedAt: new Date(Date.now() - (n - i + 48) * 3600e3).toISOString(), overall: 90, words }));
    library.past = {};
    library.attempts = goes(12, []);
    library.prune();
    const file = JSON.parse(await library.exportJSON());
    const good = file.past[id];
    const bad = ["corrupted", [], null, undefined, { [id]: "broken" }, { [id]: { ...good, n: "five" } }, { [id]: { ...good, best: "90" } }, { [id]: { ...good, good: undefined } }];
    const problems = bad.map((past) => backupProblem({ ...file, past }));
    const fine = backupProblem(file);
    // The phone filled with whole goes, as it was before they were cleared.
    const key = `${STORE}.attempts`;
    localStorage.removeItem(key);
    let n = 1000;
    for (;;) {
      try { localStorage.setItem(key, JSON.stringify(goes(n, [{ word: "x".repeat(400), score: 90 }]))); n += 100; } catch { break; }
    }
    for (let i = 0, size = 10000; size >= 100; ) {
      try { localStorage.setItem(`filler${i++}`, "x".repeat(size)); } catch { size /= 10; }
    }
    file.customPhrases.push({ id: "big", text: "Una frase", translation: "y".repeat(40000), deck: "Quick" });
    let error = null;
    try { await library.importJSON(file); } catch (e) { error = e.message; }
    for (const k of Object.keys(localStorage)) if (k.startsWith("filler")) localStorage.removeItem(k);
    return { problems, fine, error, big: library.customPhrases.some((p) => p.id === "big"), n };
  }, STORE);
  ok(agy.fine === null && agy.problems.every((p) => /older goes/.test(p ?? "")), `damaged older goes are refused (${JSON.stringify(agy.problems)}, a good file ${agy.fine})`);
  ok(!agy.error && agy.big, `a small backup goes onto a phone full of its own history (${agy.error}, ${agy.n} goes)`);

  // --- A restore that didn't fit leaves the recordings too: the backup has
  // more goes than are kept, and clearing them must wait until it has worked
  // (Claude review). One that fits does clear them.
  const audio = await page.evaluate(async () => {
    const { library, audioStore } = await import("/js/store.js");
    const id = library.drillable()[0].id;
    const goes = Array.from({ length: 10 }, (_, i) => ({ id: `g${i + 1}`, phraseID: id, recordedAt: new Date(Date.now() - (20 - i) * 86400e3).toISOString(), overall: 90, words: [] }));
    library.past = {};
    library.attempts = goes.slice(4, 9); // 5 to 9: the tenth was deleted
    library.saveAttempts();
    library.savePast();
    for (const go of library.attempts) await audioStore.putRecording(go.id, new Blob(["x"]));
    const heard = async () => (await Promise.all([5, 6, 7, 8, 9].map((n) => audioStore.getRecording(`g${n}`)))).filter(Boolean).length;
    const file = { customPhrases: [], attempts: goes };
    const text = { role: "learner", text: "x".repeat(1000) };
    let failed = false;
    try {
      await library.importJSON({ ...file, aboutMe: Array.from({ length: 6000 }, () => text) });
    } catch { failed = true; }
    await new Promise((r) => setTimeout(r, 300));
    sessionStorage.setItem("file", JSON.stringify(file));
    return { failed, left: await heard() };
  });
  ok(audio.failed && audio.left === 5, `a failed restore keeps every recording (${JSON.stringify(audio)})`);
  await page.reload();
  await page.waitForSelector(".tile");
  const cleared = await page.evaluate(async () => {
    const { library, audioStore } = await import("/js/store.js");
    await library.importJSON(sessionStorage.getItem("file"));
    await new Promise((r) => setTimeout(r, 300));
    return { old: Boolean(await audioStore.getRecording("g5")), kept: Boolean(await audioStore.getRecording("g6")) };
  });
  ok(!cleared.old && cleared.kept, `and one that works clears only the go it let go (${JSON.stringify(cleared)})`);

  // --- After a restore that didn't fit, nothing in memory reaches the disk.
  const frozen = await page.evaluate(async () => {
    const { library, progress, settings, storageHealth } = await import("/js/store.js");
    const disk = () => JSON.stringify(Object.entries(localStorage).sort());
    const before = disk();
    let failed = false;
    try {
      library.importJSON({ customPhrases: [{ id: "i", text: "Hola", translation: "Hello" }], aboutMe: Array.from({ length: 6000 }, () => ({ role: "learner", text: "x".repeat(1000) })) });
    } catch { failed = true; }
    settings.save();
    progress.save();
    library.saveCustom();
    return { failed, frozen: storageHealth.frozen, same: disk() === before };
  });
  ok(frozen.failed && frozen.frozen && frozen.same, `a failed restore leaves the disk exactly as it was (${JSON.stringify(frozen)})`);
  await page.reload();
  await page.waitForSelector(".tile");

  await done(browser, errors);
})().catch((error) => {
  console.log(`  FAIL ${error.stack}`);
  process.exit(1);
});
