// The phrase score against real takes (v77). fixtures/accent-takes.json holds
// Azure's real scores for eight café phrases, each said three ways on one
// phone: as well as the speaker could, in a UK guiri accent, and as an
// Englishman doing an American doing bad Spanish. v76 averaged Azure's word
// scores and let the accents through (a guiri take at 91); scoring each word
// by its sounds must keep the three apart, and silence must score nothing.
// Runs `attemptScore` from store.js in the page.
const fs = require("fs"), path = require("path");
const { open, tally } = require("./lib.js");
const { ok, done } = tally("score-accents");

(async () => {
  const takes = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/accent-takes.json"), "utf8")).takes;
  const { browser, page, errors } = await open();
  const scored = await page.evaluate(async (takes) => {
    const { attemptScore } = await import("/js/store.js");
    return takes.map((t) => ({ said: t.said, phraseID: t.phraseID, score: attemptScore(t) }));
  }, takes);
  const by = (said) => scored.filter((t) => t.said === said).map((t) => t.score);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const fmt = (xs) => xs.map((v) => Math.round(v)).join(" ");
  const best = by("best effort"), uk = by("uk guiri"), us = by("american impression");
  ok(mean(best) >= 88, `best efforts average 88 or more (${fmt(best)}; mean ${Math.round(mean(best))})`);
  ok(Math.min(...best) >= 70, "no best effort under 70");
  ok(uk.every((v) => v < 75), `every UK guiri take is under 75, the Review miss line (${fmt(uk)})`);
  ok(mean(uk) <= 65, `the guiri averages 65 or less (${Math.round(mean(uk))})`);
  ok(mean(us) <= 50, `the American impression averages 50 or less (${fmt(us)}; mean ${Math.round(mean(us))})`);
  // Per phrase, the best effort beats both accents.
  const phrases = [...new Set(scored.map((t) => t.phraseID))];
  const beaten = phrases.filter((id) => {
    const of = (said) => scored.find((t) => t.phraseID === id && t.said === said)?.score;
    const b = of("best effort");
    return [of("uk guiri"), of("american impression")].every((v) => v == null || b > v);
  });
  ok(beaten.length === phrases.length, `on every phrase the best effort beats both accents (${beaten.length}/${phrases.length})`);
  ok(by("nothing heard").every((v) => v === 0), "a take Azure heard nothing in scores 0, whatever its melody");
  await done(browser, errors);
})().catch((e) => { console.error(e); process.exit(1); });
