// Mum-o-lingo — the entry point: boot, the render dispatcher, goHome and the one delegated listener on the view.
//
// The drill mechanics (record, analyse, compare, score) are ported from Xerra;
// the shell around them is a Duolingo-style course: a winding path of small
// lessons, a progress bar, result banners, streaks and a celebration screen.
//
// Nothing is locked. Every node is open from the first launch — the ticks and
// the streak record what Mum has done, they don't gate what she may do next.

import { library, settings, progress, aboutMe, matchTally, buildTally, storageHealth } from "./store.js";
import { state, stopEverything, view, toast } from "./core.js";
import { renderAbout } from "./about.js";
import { renderAdd, renderAddWord } from "./add.js";
import { renderBuild, startBuild } from "./build.js";
import { renderComplete, renderDrill } from "./drill.js";
import { renderMatch, startMatch } from "./match.js";
import { renderPath } from "./path.js";
import { renderPhrases } from "./phrases.js";
import { renderQuick } from "./quick.js";
import { drawCanvases } from "./score.js";
import { renderSettings } from "./settings.js";
import { renderSetup } from "./setup.js";
import { VERSION } from "./version.js";

// -------------------------------------------------------------------- tabs

/* There is no tab bar any more. The home screen is the wordmark, four tiles
   and the path, and everything else is reached from it — so this is the way
   back, and every page below prints `homeLink()`.

   Ported from Xerra, where the same four buttons had the same problem: they
   were never peers. Learn was the home screen, Phrases and Add were things you
   do occasionally, Settings rarer still. */
function goHome() {
  stopEverything();
  state.tab = "learn";
  state.stage = "path";
  state.lesson = null;
  state.section = null;
  state.match = null;
  state.build = null;
  render();
}

view.addEventListener("click", (event) => {
  if (event.target.closest("[data-go-home]")) return goHome();
  if (event.target.closest("[data-open-match]")) return startMatch();
  if (event.target.closest("[data-open-build]")) return startBuild();
  if (event.target.closest("[data-open-setup]")) {
    stopEverything();
    state.tab = "setup";
    render();
    return;
  }
  if (event.target.closest("[data-open-settings]")) {
    stopEverything();
    state.tab = "settings";
    render();
    return;
  }
  if (event.target.closest("[data-open-add]")) {
    stopEverything();
    state.tab = "add";
    render();
    return;
  }
  if (event.target.closest("[data-add-word]")) {
    stopEverything();
    state.tab = "add-word";
    render();
  }
});

// ------------------------------------------------------------------ render

export function render() {
  // Sobre mí keeps the tab bar: it is a place you go, not a lesson you are in.
  const inLesson = state.tab === "learn" && (state.stage === "drill" || state.stage === "complete");
  document.body.classList.toggle("in-lesson", inLesson);
  // Scroll to the top only when moving to a different screen. Re-renders of
  // the same screen (the Azure score landing, revealing the translation)
  // must not jump the page — that was hiding the waveform comparison.
  const screen = `${state.tab}:${state.tab === "learn" ? `${state.stage}:${state.section ?? ""}` : ""}`;
  if (screen !== render.lastScreen) window.scrollTo(0, 0);
  render.lastScreen = screen;
  if (state.tab === "learn") {
    if (state.stage === "drill") return renderDrill();
    if (state.stage === "complete") return renderComplete();
    if (state.stage === "about") return renderAbout();
    if (state.section === "phrases") return renderPhrases();
    if (state.section === "quick") return renderQuick();
    return renderPath(state.section);
  }
  if (state.tab === "match") return renderMatch();
  if (state.tab === "build") return renderBuild();
  if (state.tab === "setup") return renderSetup();
  if (state.tab === "add") return renderAdd();
  if (state.tab === "add-word") return renderAddWord();
  return renderSettings();
}

// -------------------------------------------------------------------- boot

/* A save the phone refused is said out loud, once a minute at most — it used
   to be a console warning nobody would ever read (from Xerra's v181). */
let lastSaveWarning = 0;
storageHealth.onFailure = () => {
  if (Date.now() - lastSaveWarning < 60_000) return;
  lastSaveWarning = Date.now();
  toast("Couldn't save — the phone's storage is full. Export a backup and clear some space.");
};

settings.load();
library.load();
progress.load();
aboutMe.load();
matchTally.load();
buildTally.load();
state.showTranslation = settings.showTranslationUpFront;

/* Mum-o-lingo opens on Setup until the keys are in (from Dad-o-lingo), so
   the first thing seen from the Home Screen is step 2 rather than a home
   page that speaks in the phone's own voice — which is how Mum's phone was
   found, months on. Once either key is in, home carries a red "finish
   setting up" banner instead (path.js), which is the way back here. A
   `#setup=MUM1-…` link fills the code box (the fragment never leaves the
   phone), and is wiped from the address bar straight away. */
const fromLink = /^#setup=(.+)$/.exec(location.hash);
if (fromLink) {
  state.setupCodeFromLink = decodeURIComponent(fromLink[1]);
  history.replaceState(null, "", location.pathname + location.search);
}
if (fromLink || (!settings.hasAzure && !settings.hasAssistant)) state.tab = "setup";
render();

// Voice list on Safari populates asynchronously.
window.speechSynthesis?.getVoices?.();
window.speechSynthesis?.addEventListener?.("voiceschanged", () => {});

window.addEventListener("resize", () => {
  if (state.tab === "learn" && state.stage === "drill") drawCanvases();
});

/* The stylesheet says which version it is (`--css-version`, the last rule in
   app.css). If it is not ours, the page has new scripts beside an old
   stylesheet — Mum's Match strip, drawn as two huge black cards — so fetch
   it again past every cache. `fresh` tells the service worker to go to the
   network rather than answer from its cache. Offline the fetch fails and the
   old stylesheet stays, which is no worse than before. */
function freshenStylesheet() {
  const link = document.querySelector('link[rel="stylesheet"][href^="app.css"]');
  if (!link) return;
  const marker = getComputedStyle(document.documentElement).getPropertyValue("--css-version").trim().replace(/"/g, "");
  if (marker === VERSION) return;
  const fresh = document.createElement("link");
  fresh.rel = "stylesheet";
  fresh.href = `app.css?v=${VERSION}&fresh=${Date.now()}`;
  fresh.addEventListener("load", () => link.remove());
  link.after(fresh);
}
freshenStylesheet();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
