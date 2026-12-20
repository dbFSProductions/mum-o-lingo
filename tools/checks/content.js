// The course as data: every phrase id unique (ids are referenced by saved
// attempts, so a clash would mix two cards' histories), every card with its
// text, English and focusNote. And v43's chicken lesson — whole, cleaned,
// the gizzards kept for stock — sits after "Chicken, and paying" and opens
// from the Practice path. v44: the stall's cards carry what she might hear
// back, shown under the card and in its sheet; replies she fetched or kept
// herself win over them.
const path = require("path");
const { open, fakeAzure, tally } = require("./lib.js");
const { ok, done } = tally("content");

(async () => {
  const { COURSE, COURSE_PHRASES } = await import(path.resolve(__dirname, "../../docs/js/content.js"));
  const ids = COURSE_PHRASES.map((p) => p.id);
  ok(new Set(ids).size === ids.length, `phrase ids unique: ${ids.filter((x, i) => ids.indexOf(x) !== i)}`);
  const bare = COURSE_PHRASES.filter((p) => !p.text || !p.translation || !p.focusNote).map((p) => p.id);
  ok(bare.length === 0, `every card has text, translation and focusNote: ${bare}`);
  const mercado = COURSE.find((u) => u.id === "mercado");
  const order = mercado.lessons.map((l) => l.id);
  ok(order.join() === "mercado-1,mercado-2,mercado-3,mercado-4", `the chicken lesson follows Chicken, and paying: ${order}`);
  const chicken = mercado.lessons[3];
  ok(chicken.phrases.length === 6, "five cards and the liver and heart (v47)");
  ok(chicken.phrases.at(-1).id === "mercado-4-6" && /hígado y el corazón/.test(chicken.phrases.at(-1).text), "the liver and heart, appended");
  ok(chicken.phrases.some((p) => /mollejas/.test(p.text) && /gizzards/.test(p.translation)), "the gizzards are kept");
  ok(chicken.phrases.some((p) => /caldo/.test(p.text) && /stock/.test(p.translation)), "for stock");
  ok(chicken.phrases.some((p) => /limpio/.test(p.text)), "cleaned");

  const { browser, page, errors } = await open({ settings: { azureKey: "k" }, init: fakeAzure });
  await page.waitForSelector('.tile[data-section="practice"]');
  await page.click('.tile[data-section="practice"]');
  await page.waitForSelector('[data-lesson="mercado-4"]');
  ok(true, "the lesson is on the Practice path");
  await page.click('[data-lesson="mercado-4"]');
  await page.waitForFunction(() => /Un pollo entero, limpio/.test(document.body.textContent));
  ok(true, "and opens on its first card");

  // v44: what she might hear back at the stall.
  const seeded = COURSE_PHRASES.filter((p) => p.replies?.length);
  ok(["mercado-3-1", "mercado-4-1", "mercado-4-2", "mercado-4-3", "mercado-4-4", "mercado-4-5"].every((id) => seeded.some((p) => p.id === id)),
    `the chicken cards carry replies: ${seeded.map((p) => p.id)}`);
  ok(seeded.every((p) => p.replies.every((r) => r.text && r.translation && /[.?!]$/.test(r.text))), "each reply has its Spanish and English");
  ok(seeded.some((p) => p.replies.some((r) => /¿Se lo limpio\?/.test(r.text))), "¿Se lo limpio? is among them");
  // In the drill, once the English is up: the replies under the card.
  await page.evaluate(async () => {
    const { state } = await import("./js/core.js");
    state.showTranslation = true;
    (await import("./js/app.js")).render();
  });
  await page.waitForSelector(".drill-replies .reply-text");
  const shown = await page.$$eval(".drill-replies .reply-text", (els) => els.map((e) => e.textContent));
  ok(shown.includes("¿Le dejo los menudillos?"), `the drill shows them under the card: ${shown}`);
  ok(!(await page.$("#drill-get-replies")), "no need to ask the assistant for them");
  // Hers win: a list she fetched replaces the course's; cleared, the course's come back.
  const wins = await page.evaluate(async () => {
    const { library } = await import("./js/store.js");
    library.setReplies("mercado-4-1", [{ text: "Hola.", translation: "Hello." }]);
    const hers = library.phraseById("mercado-4-1").replies.map((r) => r.text).join();
    library.setReplies("mercado-4-1", []);
    const back = library.phraseById("mercado-4-1").replies.length;
    return { hers, back, other: library.repliesFor("mercado-3-1").length };
  });
  ok(wins.hers === "Hola." && wins.back === 3 && wins.other === 3, `hers first, else the course's: ${JSON.stringify(wins)}`);
  // Keep as a card still works on a course reply.
  await page.click('.drill-replies [data-keep="0"]');
  await page.waitForSelector('.drill-replies [data-keep="0"][disabled]');
  const kept = await page.evaluate(async () => (await import("./js/store.js")).library.ownPhrases().map((p) => p.text));
  ok(kept.includes("¿Le dejo los menudillos?"), `kept as her own card: ${kept}`);
  // v47: the liver and heart is a course card now, so its reply reads as kept.
  const liver = await page.evaluate(async () => {
    const { library } = await import("./js/store.js");
    const { repliesBlock } = await import("./js/replies.js");
    const box = document.createElement("div");
    box.innerHTML = repliesBlock(library.phraseById("mercado-4-2").replies);
    return [...box.querySelectorAll(".reply")].map((li) => [li.querySelector(".reply-text").textContent, li.querySelector("[data-keep]").disabled]);
  });
  ok(liver.some(([text, kept]) => /hígado/.test(text) && kept) && liver.filter(([, kept]) => kept).length === 1,
    `the liver and heart reply says Kept, the others don't: ${JSON.stringify(liver)}`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stall-replies.png`, fullPage: true });
  await done(browser, errors);
})();
