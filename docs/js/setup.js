// Setup: the one page where the keys go, in order, with a fix for every failure.

import { COURSE_LANGUAGE } from "./content.js";
import { settings } from "./store.js";
import { speech } from "./speech.js";
import { cardAssistant } from "./card-assistant.js";
import { esc, homeLink, state, toast, view } from "./core.js";
import { render } from "./app.js";

/* Setup, ported from Dad-o-lingo (its v10), and the reason it is a page of
   its own.

   The keys used to be two cards halfway down Settings, each with its own
   "Save and test", and a failure came back as whatever the SDK said. Mum's
   phone was found months on still speaking in the phone's own voice: the key
   had never gone in (or went into Safari, not the Home Screen app). So, as in
   Dad's app:

   - **One place.** The keys live here and nowhere else. Settings links here.
   - **One order.** Three numbered steps, each green when done: Home Screen
     first (on an iPhone the Home Screen app keeps its own storage, so a key
     pasted in Safari does not follow it there — the most likely way to get
     this wrong), then the setup code, then the microphone.
   - **One thing to paste.** Fin sends a single code, `MUM1-…`, holding the
     speech key, region, card-builder address and passcode. The four boxes are
     still there underneath for typing them in one by one.
   - **Every failure says what to do**, in words, naming the box that is wrong.
   - **Forgiving input.** Spaces and line breaks from a copied message are
     stripped; "North Europe" becomes "northeurope"; an address without
     https:// gets it.

   The setup code is base64url of a small JSON object {k, r, u, p}. It is not
   encryption — it is exactly as secret as the keys inside it, so it must
   never be committed or put in a URL that reaches a server. A `#setup=` link
   only ever puts it in the fragment, which browsers do not send.

   Dad's app makes `DAD1-` codes holding the same four things, so one is
   accepted here too: Fin can send Mum the code already made for Dad. */

export const CODE_PREFIX = "MUM1-";
const PREFIXES = [CODE_PREFIX, "DAD1-"];

/* The sentence the ElevenLabs check says, and the voice it asks for. Any of
   the five would do; Monserrat is the first in the list. */
const ELEVEN_TEST_LINE = "Hola, ¿qué tal?";
const ELEVEN_TEST_VOICE = "say:monserrat";

export function makeSetupCode({ azureKey, azureRegion, assistantEndpoint, assistantPasscode }) {
  const json = JSON.stringify({ k: azureKey, r: azureRegion, u: assistantEndpoint, p: assistantPasscode });
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return CODE_PREFIX + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Read a setup code, or throw an Error whose message tells Mum what to do. */
export function readSetupCode(raw) {
  const text = String(raw ?? "").replace(/\s+/g, "");
  if (!text) throw new Error("The box is empty. Press and hold inside the box, then tap Paste.");
  const upper = text.toUpperCase();
  const prefix = PREFIXES.find((p) => upper.includes(p));
  const at = prefix ? upper.indexOf(prefix) : -1;
  if (at < 0) {
    throw new Error(
      `That doesn't look like a setup code — it should start with ${CODE_PREFIX}. Ask Fin to send it again, and copy the whole thing.`
    );
  }
  const body = text.slice(at + prefix.length).replace(/[^A-Za-z0-9_-].*$/, "");
  let data;
  try {
    const b64 = body.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    throw new Error(
      "The code is incomplete — part of it was probably cut off when it was copied. It's long: copy all of it again and paste it in."
    );
  }
  if (!data || typeof data !== "object" || (!data.k && !data.u)) {
    throw new Error("The code is empty inside. Ask Fin to make a new one.");
  }
  return {
    azureKey: cleanKey(data.k),
    azureRegion: cleanRegion(data.r),
    assistantEndpoint: cleanAddress(data.u),
    assistantPasscode: String(data.p ?? "").trim(),
  };
}

const cleanKey = (v) => String(v ?? "").replace(/\s+/g, "");
const cleanRegion = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") || "northeurope";
function cleanAddress(v) {
  let url = String(v ?? "").replace(/\s+/g, "");
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, "");
}

// ------------------------------------------------------------------ status

export function isStandalone() {
  return Boolean(navigator.standalone) || window.matchMedia?.("(display-mode: standalone)").matches;
}

const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** How many of the three steps are done — for the home banner. */
export function setupProgress() {
  const steps = [
    isStandalone() || settings.setupSkipHome,
    settings.hasAzure && settings.setupVoiceOk && settings.hasAssistant && settings.setupBuilderOk,
    settings.setupMicOk,
  ];
  return { done: steps.filter(Boolean).length, total: steps.length, complete: steps.every(Boolean) };
}

/* Results of the last check, kept for this visit so a re-render doesn't wipe
   the red message Mum is in the middle of reading. */
const last = { voice: null, builder: null, eleven: null, code: null, mic: null };

// --------------------------------------------------------------------- page

export function renderSetup() {
  const home = isStandalone() || settings.setupSkipHome;
  const keys = settings.hasAzure && settings.setupVoiceOk && settings.hasAssistant && settings.setupBuilderOk;
  const mic = settings.setupMicOk;
  const progress = setupProgress();
  const fromLink = state.setupCodeFromLink ?? "";
  state.setupCodeFromLink = null;

  view.innerHTML = `
    <header class="home-head section-head">
      <div class="wordmark">Setup</div>
      ${homeLink()}
    </header>
    <p class="muted section-intro">Three steps, <b>in this order</b>. Each one turns green when it's done.
      If anything goes red, it says what to do.</p>

    ${progress.complete ? `
      <div class="card setup-done">
        <p style="margin:0 0 10px"><b>All set up. ¡Muy bien!</b></p>
        <button class="btn btn-primary" id="setup-start" style="width:100%">Start the first lesson</button>
      </div>` : ""}

    <section class="card setup-step ${home ? "is-done" : ""}">
      <h2 class="setup-title"><span class="setup-num">${home ? "✓" : "1"}</span> Put it on your Home Screen</h2>
      ${home
        ? `<p class="small muted">${isStandalone() ? "Done — you're in the Home Screen app." : "Skipped."}</p>`
        : `${isIOS() ? `
          <ol class="setup-list">
            <li>Make sure this page is open in <b>Safari</b>.</li>
            <li>Tap the <b>Share</b> button — the square with an arrow pointing up, at the bottom of the screen.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
            <li>Close Safari. Open <b>Mum-o-lingo</b> from your Home Screen — it will open on this page, for step 2.</li>
          </ol>` : `
          <p class="small">On a phone, use your browser's menu and choose <b>Add to Home Screen</b> (or <b>Install app</b>),
            then open it from there.</p>`}
          <div class="notice" style="margin-top:10px"><b>Do this before step 2.</b> The Home Screen app keeps its own
            settings — a code pasted here in Safari won't carry across.</div>
          <button class="link" id="setup-skip-home" style="margin-top:10px">I'm on a computer — skip this step</button>`}
    </section>

    <section class="card setup-step ${keys ? "is-done" : ""} ${home ? "" : "is-later"}">
      <h2 class="setup-title"><span class="setup-num">${keys ? "✓" : "2"}</span> Paste your setup code</h2>
      <p class="small">Fin will send you <b>one long code</b> starting <code>${CODE_PREFIX}</code>. Copy all of it,
        then press and hold in the box below and tap <b>Paste</b>.</p>
      <textarea id="setup-code" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="${CODE_PREFIX}…">${esc(fromLink)}</textarea>
      <div class="btn-row" style="margin-top:10px">
        ${navigator.clipboard?.readText ? `<button class="btn" id="setup-paste">Paste</button>` : ""}
        <button class="btn btn-primary" id="setup-apply" style="flex:1">Use this code</button>
      </div>
      <div id="setup-code-result" style="margin-top:10px">${last.code ?? ""}</div>
      <div id="setup-checks" style="margin-top:10px">${checksHTML()}</div>

      <details class="setup-manual" ${settings.hasAzure || settings.hasAssistant ? "" : ""}>
        <summary class="small"><b>No code?</b> Type the four things in one by one</summary>
        <p class="tiny muted">Fill them in this order. Fin will have sent you all four.</p>
        <label class="field"><span>1 · Speech key</span>
          <input type="password" id="s-key" value="${esc(settings.azureKey)}" autocomplete="off" autocapitalize="off"
                 spellcheck="false" placeholder="A long string of letters and numbers"></label>
        <label class="field"><span>2 · Region</span>
          <input type="text" id="s-region" value="${esc(settings.azureRegion)}" autocomplete="off" autocapitalize="off"
                 spellcheck="false" placeholder="northeurope"></label>
        <label class="field"><span>3 · Card builder address</span>
          <input type="url" id="s-assistant-url" value="${esc(settings.assistantEndpoint)}" autocomplete="off"
                 autocapitalize="off" spellcheck="false" placeholder="https://…"></label>
        <label class="field"><span>4 · Passcode</span>
          <input type="password" id="s-assistant-passcode" value="${esc(settings.assistantPasscode)}" autocomplete="off"
                 autocapitalize="off" spellcheck="false"></label>
        <button class="btn btn-primary" id="setup-save" style="width:100%">Save and check</button>
        <button class="link" id="setup-make-code" style="margin-top:10px">For Fin: copy these as a setup code</button>
        <div id="setup-made" class="tiny" style="margin-top:6px"></div>
      </details>
    </section>

    <section class="card setup-step ${mic ? "is-done" : ""} ${keys ? "" : "is-later"}">
      <h2 class="setup-title"><span class="setup-num">${mic ? "✓" : "3"}</span> Allow the microphone</h2>
      <p class="small">Tap the button. When your phone asks to use the microphone, tap <b>Allow</b>.
        It only ever records while you're holding a lesson's record button.</p>
      <button class="btn ${mic ? "" : "btn-primary"}" id="setup-mic" style="width:100%">${mic ? "Test it again" : "Test the microphone"}</button>
      <div id="setup-mic-result" style="margin-top:10px">${last.mic ?? ""}</div>
    </section>

    <p class="tiny muted center" style="margin-top:18px">Stuck? Take a screenshot of this page and send it to Fin.</p>`;

  document.getElementById("setup-start")?.addEventListener("click", () => {
    state.tab = "learn";
    state.stage = "path";
    state.section = "practice";
    render();
  });

  document.getElementById("setup-skip-home")?.addEventListener("click", () => {
    settings.setupSkipHome = true;
    settings.save();
    renderSetup();
  });

  document.getElementById("setup-paste")?.addEventListener("click", async () => {
    try {
      document.getElementById("setup-code").value = await navigator.clipboard.readText();
    } catch {
      toast("Couldn't read the clipboard — press and hold in the box and tap Paste instead.");
    }
  });

  document.getElementById("setup-apply").addEventListener("click", async () => {
    let values;
    try {
      values = readSetupCode(document.getElementById("setup-code").value);
    } catch (error) {
      last.code = `<div class="notice bad">${esc(error.message)}</div>`;
      document.getElementById("setup-code-result").innerHTML = last.code;
      return;
    }
    last.code = `<div class="notice good">Code read. Checking it works…</div>`;
    document.getElementById("setup-code-result").innerHTML = last.code;
    Object.assign(settings, values);
    settings.save();
    await runChecks();
    last.code = null;
    renderSetup();
  });

  document.getElementById("setup-save").addEventListener("click", async () => {
    settings.azureKey = cleanKey(document.getElementById("s-key").value);
    settings.azureRegion = cleanRegion(document.getElementById("s-region").value);
    settings.assistantEndpoint = cleanAddress(document.getElementById("s-assistant-url").value);
    settings.assistantPasscode = document.getElementById("s-assistant-passcode").value.trim();
    settings.save();
    last.code = null;
    await runChecks();
    renderSetup();
  });

  document.getElementById("setup-make-code").addEventListener("click", async () => {
    const out = document.getElementById("setup-made");
    const code = makeSetupCode({
      azureKey: cleanKey(document.getElementById("s-key").value),
      azureRegion: cleanRegion(document.getElementById("s-region").value),
      assistantEndpoint: cleanAddress(document.getElementById("s-assistant-url").value),
      assistantPasscode: document.getElementById("s-assistant-passcode").value.trim(),
    });
    try {
      await navigator.clipboard.writeText(code);
      out.textContent = "Copied. Send it to Mum by message — it's as private as the keys inside it.";
    } catch {
      out.innerHTML = `Copy this:<br><code style="word-break:break-all">${esc(code)}</code>`;
    }
  });

  document.getElementById("setup-mic").addEventListener("click", testMic);

  async function runChecks() {
    const box = document.getElementById("setup-checks");
    last.voice = { state: "busy" };
    last.builder = { state: "busy" };
    if (box) box.innerHTML = checksHTML();
    await Promise.all([checkVoice(), checkBuilder()]);
    settings.setupVoiceOk = last.voice.state === "ok";
    settings.setupBuilderOk = last.builder.state === "ok";
    settings.save();
    /* The ElevenLabs voices go through the card builder, so they are asked
       only once it answers. Their result never holds step 2 back: when they
       can't speak, Elvira or Álvaro do, and the lessons still have a voice. */
    if (settings.setupVoiceOk && settings.setupBuilderOk) {
      last.eleven = { state: "busy" };
      if (box) box.innerHTML = checksHTML();
      await checkEleven();
    } else {
      last.eleven = null;
    }
    settings.setupElevenOk = last.eleven?.state === "ok";
    settings.save();
  }

  async function testMic() {
    const out = document.getElementById("setup-mic-result");
    out.innerHTML = `<p class="small muted"><span class="spinner"></span> Asking for the microphone…</p>`;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NoSupport" });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      settings.setupMicOk = true;
      settings.save();
      last.mic = `<div class="notice good">The microphone works.</div>`;
      renderSetup();
    } catch (error) {
      settings.setupMicOk = false;
      settings.save();
      last.mic = `<div class="notice bad">${micAdvice(error)}</div>`;
      out.innerHTML = last.mic;
    }
  }
}

function micAdvice(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    return isIOS()
      ? `The microphone is blocked. To fix it:<br>1. Close Mum-o-lingo completely (swipe it away).<br>
         2. Open the iPhone <b>Settings</b> app → <b>Apps</b> (or scroll down) → <b>Safari</b> → <b>Microphone</b> → choose <b>Ask</b>.<br>
         3. Open Mum-o-lingo again, come back here, tap the button and choose <b>Allow</b>.`
      : `The microphone is blocked. Click the padlock or settings icon next to the web address, allow the microphone, then try again.`;
  }
  if (error?.name === "NotFoundError") return "No microphone was found on this device.";
  if (error?.name === "NoSupport") {
    return "This browser can't use the microphone here. Open the app from your Home Screen (or in Safari) and try again.";
  }
  return `The microphone didn't start (${esc(error?.message || error?.name || "unknown error")}). Close the app completely, open it again and retry.`;
}

async function checkVoice() {
  if (!settings.azureKey) {
    last.voice = { state: "bad", text: "No speech key yet. Paste the setup code above, or type the key into box 1." };
    return;
  }
  try {
    await speech.synthesise("Hola", COURSE_LANGUAGE, settings);
    last.voice = { state: "ok", text: "Voice and scoring work." };
  } catch (error) {
    last.voice = { state: "bad", text: voiceAdvice(error) };
  }
}

function voiceAdvice(error) {
  const message = String(error?.message ?? error ?? "");
  if (/401|403|Unauthori[sz]ed|Forbidden|Authentication/i.test(message)) {
    return `The speech key was refused. Check it's the whole key (box 1), and that the region (box 2) is the one Fin
      gave you — usually <b>northeurope</b>. If it still fails, ask Fin for a new code.`;
  }
  if (/1006|Unable to contact|network|fetch|ECONN|WebSocket/i.test(message)) {
    return navigator.onLine === false
      ? "You're offline. Connect to Wi-Fi or mobile data, then tap the button again."
      : `Couldn't reach the speech service. Check the region (box 2) — it should be one word like <b>northeurope</b>,
         no spaces. If it's right, try again in a minute.`;
  }
  if (/429/.test(message)) return "The speech service is busy. Wait a minute and try again.";
  return `The voice didn't work: ${esc(message || "unknown error")}. Send Fin a screenshot of this page.`;
}

async function checkBuilder() {
  if (!settings.hasAssistant) {
    last.builder = {
      state: "bad",
      text: settings.assistantEndpoint
        ? "The passcode is missing (box 4)."
        : "No card builder address yet. Paste the setup code above, or fill in boxes 3 and 4.",
    };
    return;
  }
  try {
    await cardAssistant.test(settings);
    last.builder = { state: "ok", text: "The card builder works — you can add your own phrases." };
  } catch (error) {
    /* The Worker checks the passcode before anything else, and /health then
       asks Gemini for one word. So a 5xx means the address and passcode are
       both right and only Gemini was slow or busy — that is not a setup
       problem, and marking it red sent Fin hunting for a wrong passcode. */
    if (error?.status >= 500) {
      last.builder = {
        state: "ok",
        text: `Connected — the address and passcode are right. (The AI behind it was slow just now:
          "${esc(error.message)}". If adding a phrase is slow, just try it again.)`,
      };
      return;
    }
    last.builder = { state: "bad", text: builderAdvice(error) };
  }
}

function builderAdvice(error) {
  if (error?.status === 401 || error?.status === 403) {
    return "The passcode wasn't accepted (box 4). Capitals matter. Check it with Fin, or ask for a new code.";
  }
  if (error?.status === 404) {
    return "Something answered at that address, but it isn't the card builder. Check the address (box 3) with Fin.";
  }
  if (error?.unreachable) {
    return navigator.onLine === false
      ? "You're offline. Connect to Wi-Fi or mobile data, then tap the button again."
      : "Couldn't reach the card builder. Check the address (box 3) is exactly what Fin sent, starting https://.";
  }
  return `The card builder said: ${esc(error?.message || "something went wrong")}. Try again in a minute; if it keeps happening, send Fin a screenshot.`;
}

async function checkEleven() {
  try {
    await speech.testEleven(ELEVEN_TEST_LINE, COURSE_LANGUAGE, { ...settings, azureVoice: ELEVEN_TEST_VOICE });
    last.eleven = {
      state: "ok",
      text: settings.mixVoices
        ? "The ElevenLabs voices work. Lessons mix them with Elvira and Álvaro."
        : "The ElevenLabs voices work. Choose one in Settings → Voice, or turn on Mix them up.",
    };
  } catch (error) {
    last.eleven = {
      state: "warn",
      text: `The ElevenLabs voices didn't answer (${esc(error?.message || "no reply")}). Everything still works —
        Elvira and Álvaro will speak instead. If it keeps happening, send Fin a screenshot.`,
    };
  }
}

function checksHTML() {
  const row = (label, result, savedOk) => {
    const r = result ?? (savedOk ? { state: "ok", text: "Working (checked earlier)." } : null);
    if (!r) return "";
    if (r.state === "busy") {
      return `<div class="setup-check"><span class="spinner"></span> <b>${label}</b> — checking…</div>`;
    }
    const tone = r.state === "ok" ? "good" : r.state === "warn" ? "" : "bad";
    const mark = r.state === "ok" ? "✓" : r.state === "warn" ? "!" : "✗";
    return `<div class="notice ${tone} setup-check">
      <b>${mark} ${label}</b><br>${r.text}</div>`;
  };
  return (
    row("Voice and scoring", last.voice, settings.hasAzure && settings.setupVoiceOk) +
    row("Card builder", last.builder, settings.hasAssistant && settings.setupBuilderOk) +
    row("ElevenLabs voices", last.eleven, settings.hasAssistant && settings.setupElevenOk)
  );
}
