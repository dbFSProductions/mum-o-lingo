// The course as data: every phrase id unique (ids are referenced by saved
// attempts, so a clash would mix two cards' histories), every card with its
// text, English and focusNote. And v43's chicken lesson — whole, cleaned,
// the gizzards kept for stock — sits after "Chicken, and paying" and opens
// from the Practice path.
const path = require("path");
const { open, tally } = require("./lib.js");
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
  ok(chicken.phrases.length === 5, "five cards, a cup of tea");
  ok(chicken.phrases.some((p) => /mollejas/.test(p.text) && /gizzards/.test(p.translation)), "the gizzards are kept");
  ok(chicken.phrases.some((p) => /caldo/.test(p.text) && /stock/.test(p.translation)), "for stock");
  ok(chicken.phrases.some((p) => /limpio/.test(p.text)), "cleaned");

  const { browser, page, errors } = await open({ settings: { azureKey: "k" } });
  await page.waitForSelector('.tile[data-section="practice"]');
  await page.click('.tile[data-section="practice"]');
  await page.waitForSelector('[data-lesson="mercado-4"]');
  ok(true, "the lesson is on the Practice path");
  await page.click('[data-lesson="mercado-4"]');
  await page.waitForFunction(() => /Un pollo entero, limpio/.test(document.body.textContent));
  ok(true, "and opens on its first card");
  await done(browser, errors);
})();
