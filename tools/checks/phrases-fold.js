// All Phrases folds like a concertina (v47). Everything starts folded: a
// banner per section, a course unit opening onto its lessons and a lesson
// onto its cards. What is opened stays open through a star and a trip to
// another page; a search opens every fold with a match and, once cleared,
// the page goes back to what was open. Set SHOTS to keep screenshots.
const { open, tally } = require("./lib.js");
const { ok, done } = tally("phrases-fold");

(async () => {
  const { browser, page, errors } = await open({ settings: { azureKey: "k" } });
  const visible = (sel) => page.$$eval(sel, (els) => els.filter((e) => e.offsetParent !== null).length);
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  };
  const phrasesPage = () =>
    page.evaluate(async () => {
      const { state } = await import("./js/core.js");
      const { render } = await import("./js/app.js");
      Object.assign(state, { tab: "learn", stage: "path", section: "phrases" });
      render();
    });

  await page.waitForTimeout(300);
  await phrasesPage();
  await page.waitForSelector("#phrase-list [data-fold]");
  await shot("phrases-folded");

  const units = await page.$$eval('[data-fold^="unit:"]', (els) => els.map((e) => e.dataset.fold));
  ok(units.includes("unit:saludos") && units.includes("unit:palabras"), `a banner per course unit: ${units}`);
  ok((await visible("[data-phrase]")) === 0, "every card starts folded away");
  ok((await visible('[data-fold^="lesson:"]')) === 0, "lessons are folded inside their units");
  ok(await page.$eval('[data-fold="unit:saludos"]', (e) => e.getAttribute("aria-expanded") === "false"), "aria-expanded says folded");

  // The unit's count is the sum of its lessons'.
  const sums = await page.$eval('[data-fold="unit:saludos"]', (head) => {
    const own = Number(head.querySelector(".list-banner-count").textContent.replace(/\D/g, ""));
    const lessons = [...head.nextElementSibling.querySelectorAll('[data-fold^="lesson:"] .list-banner-count')]
      .reduce((n, e) => n + Number(e.textContent.replace(/\D/g, "")), 0);
    return { own, lessons };
  });
  ok(sums.own > 0 && sums.own === sums.lessons, `a unit counts its lessons' cards: ${JSON.stringify(sums)}`);

  // Open the unit, then one lesson: only that lesson's cards show.
  await page.click('[data-fold="unit:saludos"]');
  ok((await visible('[data-fold^="lesson:saludos-"]')) === 3, "opening Saludos shows its three lessons");
  ok((await visible("[data-phrase]")) === 0, "but no cards yet");
  await page.click('[data-fold="lesson:saludos-1"]');
  const shown = await visible("[data-phrase]");
  const inLesson = await page.$$eval('[data-fold="lesson:saludos-1"] + .fold-body [data-phrase]', (e) => e.length);
  ok(shown > 0 && shown === inLesson, `only Good morning's cards show: ${shown} of ${inLesson}`);
  ok(await page.$eval('[data-fold="lesson:saludos-1"]', (e) => e.getAttribute("aria-expanded") === "true"), "aria-expanded says open");
  await shot("phrases-open");

  // A star repaints the list: Favourites appears, folded, and what was open stays open.
  await page.click('[data-fold="lesson:saludos-1"] + .fold-body [data-fav]');
  await page.waitForSelector('[data-fold="favourites"]');
  ok((await visible("[data-phrase]")) === shown, "a star keeps the open lesson open, Favourites folded");

  // Away and back: still open.
  await page.evaluate(async () => {
    const { state } = await import("./js/core.js");
    const { render } = await import("./js/app.js");
    Object.assign(state, { section: null });
    render();
  });
  await page.waitForSelector(".tile");
  await phrasesPage();
  await page.waitForSelector("#phrase-list [data-fold]");
  ok((await visible("[data-phrase]")) === shown, "coming back finds the same lesson open");

  // Close it again.
  await page.click('[data-fold="lesson:saludos-1"]');
  ok((await visible("[data-phrase]")) === 0, "tapping an open banner folds it");

  // A search opens every fold with a match; clearing it restores what was open.
  await page.fill("#search", "por favor");
  await page.waitForTimeout(100);
  const found = await visible("[data-phrase]");
  ok(found > 0, `a search shows its matches without a tap: ${found}`);
  ok((await page.$$eval("[data-phrase]", (e) => e.length)) === found, "every match is on show");
  await shot("phrases-search");
  await page.fill("#search", "");
  await page.waitForTimeout(100);
  ok((await visible("[data-phrase]")) === 0, "clearing the search folds it back as it was");
  ok((await visible('[data-fold^="lesson:saludos-"]')) === 3, "Saludos, opened before the search, is still open");

  ok(errors.length === 0, `no console errors: ${errors}`);
  await browser.close();
  done();
})();
