// Quick: two boxes for a phrase — what you want to say, and where. The place
// goes to /complete-card as `situation` beside `ask`, stays in its box after
// an answer, and survives going Home and back.
const { open, stubWorker, tally, STORE } = require("./lib.js");

const CARD = {
  text: "¿Cuál es la forma más rápida de enviar esto al Reino Unido?",
  translation: "What's the quickest way to send this to the UK?",
  situation: "", usageNote: "Neutral.", focusNote: "Reino: two syllables.", reviewNote: "",
};

(async () => {
  const { ok, done } = tally("quick-where");
  const { browser, page, errors } = await open();
  const calls = await stubWorker(page, { "/complete-card": CARD });
  const sent = () => calls.filter((c) => c.path === "/complete-card").pop()?.body;
  await page.click('[data-section="quick"]');
  await page.waitForSelector("#quick-where");
  ok(await page.evaluate(() => {
    const y = (id) => document.getElementById(id).getBoundingClientRect().top;
    return y("quick-ask") < y("quick-where") && y("quick-where") < y("quick-go");
  }), "what to say, then where, then the button");
  ok(await page.$eval("#quick-where", (e) => !e.placeholder), "no example text in the place box");

  await page.fill("#quick-ask", "what is the quickest way to get this to the uk");
  await page.fill("#quick-where", "the post office");
  await page.click("#quick-go");
  await page.waitForSelector("#quick-answer button");
  ok(sent()?.ask === "what is the quickest way to get this to the uk", "the line goes as ask");
  ok(sent()?.situation === "the post office", "the place goes as situation");
  ok((await page.inputValue("#quick-ask")) === "", "the line is cleared");
  ok((await page.inputValue("#quick-where")) === "the post office", "the place stays");
  const phrases = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "[]"), `${STORE}.phrases`);
  ok(phrases.some((p) => p.text === CARD.text && p.situation === "the post office"), "the card keeps the place when none comes back");

  await page.click("[data-go-home]");
  await page.click('[data-section="quick"]');
  await page.waitForSelector("#quick-where");
  ok((await page.inputValue("#quick-where")) === "the post office", "the place is still there after Home and back");

  await page.fill("#quick-where", "");
  await page.fill("#quick-ask", "a coffee please");
  await page.click("#quick-go");
  await page.waitForFunction(() => !document.querySelector("#quick-go").disabled && document.querySelector("#quick-ask").value === "");
  ok(sent()?.situation === "", "an empty place sends an empty situation, as before");

  await page.screenshot({ path: process.env.SHOT || require("os").tmpdir() + "/quick-where.png" });
  await done(browser, errors);
})();
