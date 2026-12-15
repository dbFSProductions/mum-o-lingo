// Build's *Now say it* (from Xerra's Build, its v167–v176): under a built
// line, Listen, the mic and Yours. With no key a take can be played back and
// is not scored; with the (fake) Azure key it is scored the whole-phrase way,
// a chip per word says that word alone, and nothing is ever filed as an
// attempt. Next waits while recording; Next clears the take.
const { open, fakeAzure, tally, STORE } = require("./lib.js");
const { ok, done } = tally("build-say");
const mic = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

const solveFirst = async (page) => {
  await page.waitForSelector("[data-open-build]");
  await page.click("[data-open-build]");
  await page.waitForSelector(".build-tray");
  const answer = await page.evaluate(async () => (await import("./js/core.js")).state.build.items[0].answer);
  for (const text of answer) {
    await page.evaluate((t) => {
      [...document.querySelectorAll('.build-tray .build-tile[data-where="tray"]')].find((x) => x.textContent === t).click();
    }, text);
  }
  await page.click("#build-check");
  await page.waitForSelector("#build-record");
  return page.evaluate(async () => (await import("./js/core.js")).state.build.items[0].es);
};
const attempts = (page) =>
  page.evaluate((k) => {
    const a = JSON.parse(localStorage.getItem(k) || "null");
    return !a ? 0 : Array.isArray(a) ? a.length : Object.keys(a).length;
  }, `${STORE}.attempts`);

(async () => {
  const errors = [];

  // No key: record, play it back, nothing scored.
  {
    const { browser, page, errors: e } = await open({ args: mic });
    await solveFirst(page);
    ok(await page.isVisible(".say-box .say-label"), "a Now say it box under the built line");
    ok(await page.isVisible("#build-listen") && await page.isVisible("#build-record"), "Listen and the mic");
    const same = await page.evaluate(() => {
      const a = document.querySelector("#build-listen").getBoundingClientRect();
      const b = document.querySelector("#build-yours").getBoundingClientRect();
      return Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1;
    });
    ok(same, "Listen and Yours are the same size");
    ok(await page.$eval("#build-yours", (b) => b.disabled), "Yours waits for a take");
    await page.click("#build-record");
    await page.waitForSelector("#build-record.recording");
    ok(await page.$eval("#build-next", (b) => b.disabled), "Next waits while recording");
    await page.waitForTimeout(800);
    await page.click("#build-record");
    await page.waitForSelector("#build-yours:not([disabled])");
    ok(/Play Yours/.test(await page.textContent("#build-say-note")), "no key: told to play it back");
    ok(!(await page.$("#build-say-result .dial")), "no key: no score");
    ok(!(await page.$eval("#build-next", (b) => b.disabled)), "Next is back");
    await page.click("#build-yours");
    await page.waitForTimeout(200);
    await page.click("#build-next");
    await page.waitForSelector(".build-tray");
    ok(!(await page.evaluate(async () => (await import("./js/core.js")).state.build.take)), "Next clears the take");
    ok((await attempts(page)) === 0, "no attempt written");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/build-say-nokey.png`, fullPage: true });
    errors.push(...e);
    await browser.close();
  }

  // With the key: scored, chips that say their word, still not filed.
  {
    const { browser, page, errors: e } = await open({ settings: { azureKey: "k", mixVoices: false }, init: fakeAzure, args: mic });
    const es = await solveFirst(page);
    await page.waitForTimeout(400);
    await page.click("#build-record");
    await page.waitForSelector("#build-record.recording");
    await page.waitForTimeout(800);
    await page.click("#build-record");
    await page.waitForSelector("#build-say-result .dial-value");
    ok((await page.textContent("#build-say-result .dial-value")).trim() === "95", "a take is scored (every word 95)");
    ok((await page.$$("#build-say-result .say-chip")).length === es.split(/\s+/).length, `a chip per word: ${es}`);
    ok(/Again\?/.test(await page.textContent("#build-say-note")), "and asks for another go");
    ok(!(await page.$eval("#build-yours", (b) => b.disabled)), "Yours plays the take back");
    const reference = await page.evaluate(() => window.__sdk.lang);
    ok(reference === "es-ES", `scored as Spanish: ${reference}`);

    await page.evaluate(() => {
      window.__said = [];
      window.SpeechSDK.SpeechSynthesizer = function () {
        this.close = () => {};
        const said = (t, ok, bad) => { window.__said.push(t); bad("logged"); };
        this.speakTextAsync = said;
        this.speakSsmlAsync = said;
      };
    });
    const chips = await page.$$eval("#build-say-result [data-say-chip]", (els) => els.map((x) => x.dataset.sayChip));
    ok(chips.length && chips.every((w) => w && !/[.,!?¿¡]/.test(w)), `chips carry a bare word: ${chips.join(" | ")}`);
    const last = chips[chips.length - 1];
    await page.click(`#build-say-result [data-say-chip="${last}"]`);
    await page.waitForFunction(() => window.__said.length > 0);
    const said = await page.evaluate(() => window.__said);
    ok(said.some((t) => t.includes(last)) && !said.some((t) => t.includes(es)), `a chip asks for its word alone: ${said.join(" | ")}`);
    ok(await page.isVisible(".say-chip-note"), "the chips say they can be tapped");
    ok((await attempts(page)) === 0, "saying it files no attempt");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/build-say.png`, fullPage: true });

    // Home in the middle of a take stops it.
    await page.click("#build-record");
    await page.waitForSelector("#build-record.recording");
    await page.click("[data-go-home]");
    await page.waitForSelector(".tile");
    const stillRecording = await page.evaluate(async () => (await import("./js/core.js")).state.recorder.isRecording);
    ok(!stillRecording, "Home stops a take");
    errors.push(...e);
    await done(browser, errors);
  }
})();
