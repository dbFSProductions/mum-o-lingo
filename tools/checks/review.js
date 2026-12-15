// Review (v45), from Xerra: the ladder read off the attempts, the day's ten
// (due first, then met, then the next new cards in path order), the strip on
// home, a session — a said card filed as `review`, a skipped one put aside —
// the flame lit by finishing it, "done for today", and the backup.
const { open, fakeAzure, tally, STORE } = require("./lib.js");
const { ok, done } = tally("review");
const mic = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

(async () => {
  const { browser, page, errors } = await open({ settings: { azureKey: "k" }, init: fakeAzure, args: mic });
  await page.waitForSelector(".tile");

  // The ladder, on planted histories.
  const ladder = await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const DAY = 86400000;
    const now = Date.now();
    const at = (daysAgo, score) => ({
      id: Math.random().toString(36).slice(2), phraseID: "x", recordedAt: new Date(now - daysAgo * DAY).toISOString(),
      words: score == null ? [] : [{ word: "hola", score, errorType: "None" }], overall: score,
    });
    const read = (list) => {
      library.attempts = list;
      const r = library.reviewOf("x");
      return r && { interval: r.interval, resting: r.resting, rung: r.rung };
    };
    return {
      none: read([]),
      one: read([at(1, 90)]),
      sameDay: read([at(1, 90), at(1, 95), at(1, 92), at(1, 91)]),
      three: read([at(3, 90), at(2, 90), at(1, 90)]),
      stepBack: read([at(5, 90), at(4, 90), at(3, 90), at(2, 90), at(1, 40)]),
      rest: read([at(3, 40), at(2, 50), at(1, 30)]),
      unscored: read([at(1, null)]),
      good: read([at(4, 40), at(3, 40), at(2, 40), at(1, 90)]),
    };
  });
  ok(ladder.none === null, "never said: no review");
  ok(ladder.one?.interval === 1, `one good day: back tomorrow (${JSON.stringify(ladder.one)})`);
  ok(ladder.sameDay?.interval === 1, `four goes in one sitting are one day (${JSON.stringify(ladder.sameDay)})`);
  ok(ladder.three?.interval === 4, `three good days: four days (${JSON.stringify(ladder.three)})`);
  ok(ladder.stepBack?.rung === 2 && ladder.stepBack.interval === 2, `a miss steps back two rungs, not to the start (${JSON.stringify(ladder.stepBack)})`);
  ok(ladder.rest?.resting && ladder.rest.interval === 7, `three miss days: rested a week (${JSON.stringify(ladder.rest)})`);
  ok(ladder.unscored?.interval === 1, "a go with no score counts as said");
  ok(!ladder.good?.resting, "a good day ends the run");

  // A fresh profile: ten new cards, in path order, none from El pasado.
  const fresh = await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    library.attempts = [];
    const { reviewToday } = await import("/js/drill.js");
    const r = reviewToday();
    return { ids: r.cards.map((p) => p.id), dueIn: r.dueIn, done: r.done };
  });
  ok(fresh.ids.length === 10, `the day's review is ten (${fresh.ids.length})`);
  ok(fresh.ids[0] === "saludos-1-1" && fresh.ids.every((id) => !id.startsWith("pasado")), `new cards in path order, not El pasado (${fresh.ids.slice(0, 3)})`);

  // Two cards said two days ago (due), one said yesterday (met, not due).
  await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const DAY = 86400000;
    const say = (id, daysAgo) => library.recordAttempt({
      id: Math.random().toString(36).slice(2), phraseID: id, recordedAt: new Date(Date.now() - daysAgo * DAY).toISOString(),
      words: [{ word: "x", score: 92, errorType: "None" }], overall: 92,
    });
    say("mercado-1-1", 2);
    say("cava-1-2", 3);
    say("restaurante-1-1", 0.0); // today: neither due nor topped up
    (await import("/js/app.js")).render();
  });
  const planned = await page.evaluate(async () => {
    const { reviewToday } = await import("/js/drill.js");
    const r = reviewToday();
    return { ids: r.cards.map((p) => p.id), dueIn: r.dueIn };
  });
  ok(planned.ids[0] === "cava-1-2" && planned.ids[1] === "mercado-1-1", `due first, most overdue first (${planned.ids.slice(0, 3)})`);
  ok(planned.dueIn === 2 && !planned.ids.includes("restaurante-1-1"), "a card said today is not topped up");
  await page.waitForSelector("#review-strip");
  const strip = await page.textContent("#review-strip");
  ok(/Review/.test(strip) && /10 cards · 2 come back today/.test(strip), `the strip says what Start starts: ${strip.trim().replace(/\s+/g, " ")}`);
  const above = await page.evaluate(() => {
    const r = document.querySelector("#review-strip").getBoundingClientRect().top;
    const m = document.querySelector("[data-open-match]").getBoundingClientRect().top;
    return r < m;
  });
  ok(above, "Review sits above Match");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/review-home.png`, fullPage: true });

  // A session: say the first card, skip the second, quit after that.
  await page.click("#review-strip");
  await page.waitForSelector("#record");
  const first = await page.evaluate(async () => (await import("/js/core.js")).state.lesson);
  ok(first.review && first.queue.length === 10, "Start starts those ten");
  await page.waitForTimeout(600);
  await page.click("#record");
  await page.waitForFunction(async () => (await import("/js/core.js")).state.recorder.isRecording);
  await page.waitForTimeout(800);
  await page.click("#record");
  await page.waitForSelector("#banner-continue", { timeout: 10000 });
  const said = await page.evaluate(async () => {
    const { state } = await import("/js/core.js");
    const { library } = await import("/js/store.js");
    const id = state.lesson.queue[0].id;
    return { id, review: library.attemptsFor(id).some((a) => a.review) };
  });
  ok(said.review, "a card said in Review is filed as a review go");
  await page.click("#banner-continue");
  await page.waitForSelector("#skip");
  const skipped = await page.evaluate(async () => (await import("/js/core.js")).state.lesson.queue[1].id);
  await page.click("#skip");
  const after = await page.evaluate(async (id) => {
    const { library } = await import("/js/store.js");
    return { aside: library.isAside(id), today: library.reviewedToday(), stored: JSON.parse(localStorage.getItem("mumolingo.reviewAside") || "{}")[id] };
  }, skipped);
  ok(after.aside && after.stored, "a skipped card is put aside, and stored");
  ok(after.today === 2, `both count toward today's ten (${after.today})`);

  // Skip the rest: the flame is lit, because one was said.
  for (let i = 2; i < 10; i++) {
    await page.waitForSelector("#skip");
    await page.click("#skip");
  }
  await page.waitForSelector(".complete-title");
  ok(/Repaso del día/.test(await page.textContent(".complete-title")), "the end of the day's review");
  const flame = await page.evaluate(async () => (await import("/js/store.js")).progress.currentStreak());
  ok(flame === 1, `finishing the review lights the flame (${flame})`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/review-complete.png`, fullPage: true });
  await page.click("#complete-continue");
  await page.waitForSelector("#review-strip");
  ok(/Done for today/.test(await page.textContent("#review-strip")), "ten done: the strip says the day is done");
  ok(/More/.test(await page.textContent("#review-strip .review-strip-go")), "and still offers a few more");
  const nextTen = await page.evaluate(async () => (await import("/js/drill.js")).reviewToday().cards.length);
  ok(nextTen === 10, "a few more is ten more");
  const skippedBack = await page.evaluate(async (id) => (await import("/js/drill.js")).reviewToday().cards.some((p) => p.id === id), skipped);
  ok(!skippedBack, "the skipped card does not come straight back");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/review-done.png`, fullPage: true });

  // The backup carries what was put aside, and a restore puts it back.
  const backup = await page.evaluate(async () => {
    const { library } = await import("/js/store.js");
    const json = JSON.parse(library.exportJSON());
    const n = Object.keys(json.reviewAside || {}).length;
    library.aside = {};
    library.applyBackup(json);
    return { n, back: Object.keys(library.aside).length };
  });
  ok(backup.n === 9 && backup.back === 9, `the put-aside cards are in the backup and restored (${JSON.stringify(backup)})`);
  ok(STORE === "mumolingo", "own prefix only");

  await done(browser, errors);
})();
