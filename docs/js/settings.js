// Settings, the version panel and the storage line.

import { COURSE_LANGUAGE, LESSONS } from "./content.js";
import { library, settings, progress, audioStore, VOICES, RECALL_AFTER, ATTEMPTS_KEEP, azureVoiceFor, isElevenVoice, RestoreFailed } from "./store.js";
import { speech } from "./speech.js";
import { VERSION } from "./version.js";
import { setupProgress } from "./setup.js";
import { esc, homeLink, player, toast, view, openSheet, closeSheet, soundTicket } from "./core.js";
import { render } from "./app.js";

// ---------------------------------------------------------------- settings


/* What Hear it says: a sentence rather than a word, because an accent shows
   in a phrase and hides in "hola". Xerra's Spanish test line. */
const TEST_LINE = "Buenas tardes. El jueves vamos a comer juntos, si te va bien.";

export function renderSettings() {
  const doneCount = LESSONS.filter((l) => progress.isDone(l.id)).length;

  view.innerHTML = `
    <header class="home-head section-head">
      <div class="wordmark">Settings</div>
      ${homeLink()}
    </header>

    <div class="section-label">Setup</div>
    <div class="card">
      ${(() => {
        const p = setupProgress();
        return `<p class="small" style="margin:0 0 10px">${
          p.complete ? "✓ All three setup steps are done." : `${p.done} of ${p.total} setup steps done.`
        } The keys and passcode live on the Setup page, and only there.</p>`;
      })()}
      <button class="btn ${setupProgress().complete ? "" : "btn-primary"}" data-open-setup style="width:100%">Open Setup</button>
    </div>

    <div class="section-label">Voice</div>
    <div class="card">
      <label class="field"><span>The voice you copy</span>
        <select id="s-voice">
          ${VOICES.map(
            (v) => `<option value="${v.id}" ${v.id === settings.azureVoice ? "selected" : ""}>${esc(v.name)} · ${esc(v.detail)}</option>`
          ).join("")}
        </select></label>
      <div class="switch-row">
        <span>Mix them up — a different voice for each phrase</span>
        <input type="checkbox" id="s-mix" ${settings.mixVoices ? "checked" : ""}>
      </div>
      <p class="tiny muted" style="margin:0 0 12px">All seven voices take turns. Each phrase always gets the same one,
        so it sounds the same every time. Off, everything is said by the voice above.</p>
      <button class="btn" id="s-voice-test" style="width:100%">Hear it</button>
      <div id="s-voice-result" style="margin-top:10px"></div>
      <p class="tiny muted" style="margin:0">Lessons you've already heard keep the old voice until you clear the audio cache below.
        The ElevenLabs voices come through the card assistant; whenever they can't answer, Elvira or Álvaro speak instead.</p>
    </div>

    <div class="section-label">Lessons</div>
    <div class="card">
      <label class="field"><span>Slow speed — ${Math.round(settings.slowRate * 100)}%</span>
        <input type="range" id="s-rate" min="0.4" max="0.9" step="0.05" value="${settings.slowRate}"></label>
      <div class="switch-row">
        <span>Show meaning up front</span>
        <input type="checkbox" id="s-translation" ${settings.showTranslationUpFront ? "checked" : ""}>
      </div>
      <div class="switch-row">
        <span>Level 2 — drill from memory</span>
        <input type="checkbox" id="s-recall" ${settings.recallMode ? "checked" : ""}>
      </div>
      <p class="tiny muted" style="margin:8px 0 0">Once you've said a card well ${RECALL_AFTER} times it stops
        showing you the Spanish — you get the English and have to remember it. There's a "Show me" if you're stuck.</p>
    </div>

    <div class="section-label">Audio</div>
    <div class="card">
      <button class="btn" id="s-prefetch" style="width:100%">Download all lesson audio</button>
      <div id="s-prefetch-status" class="tiny muted" style="margin-top:8px"></div>
      <button class="btn btn-danger" id="s-clear" style="width:100%;margin-top:10px">Clear audio cache</button>
      <p class="tiny muted" style="margin:10px 0 0" id="s-usage"></p>
    </div>

    <div class="section-label">Your data</div>
    <div class="card">
      <button class="btn" id="s-export" style="width:100%">Export progress and phrases</button>
      <label class="btn" style="width:100%;margin-top:10px;cursor:pointer">
        Import from a file
        <input type="file" id="s-import" accept="application/json" hidden>
      </label>
      <p class="tiny muted" style="margin:10px 0 0">
        ${doneCount} of ${LESSONS.length} lessons done · ${library.customPhrases.length} own phrase${
          library.customPhrases.length === 1 ? "" : "s"
        } ·
        ${library.favourites.length} favourite${library.favourites.length === 1 ? "" : "s"} ·
        ${library.attempts.length} recordings. The newest ${ATTEMPTS_KEEP} goes at each phrase
        are kept; older ones are cleared the next day and still count. iOS can clear a web app's storage if it
        goes unused for a long time, so export once in a while.
      </p>
    </div>

    <div class="section-label">Version</div>
    <div class="card">
      <div class="version-row">
        <span>Running</span>
        <strong id="s-running">${esc(VERSION)}</strong>
      </div>
      <div class="version-row">
        <span>Installed</span>
        <strong id="s-installed">…</strong>
      </div>
      <p class="tiny muted" id="s-version-note" style="margin:10px 0 0"></p>
      <button class="btn" id="s-update" style="width:100%;margin-top:10px">Check for an update</button>
    </div>

    <p class="tiny muted center" style="margin-top:22px">mum·o·lingo — made for Mum, with love (and a parrot)</p>`;

  document.getElementById("s-rate").oninput = (event) => {
    settings.slowRate = Number(event.target.value);
    settings.save();
    event.target.parentElement.querySelector("span").textContent = `Slow speed — ${Math.round(settings.slowRate * 100)}%`;
  };

  document.getElementById("s-translation").onchange = (event) => {
    settings.showTranslationUpFront = event.target.checked;
    settings.save();
  };

  document.getElementById("s-recall").onchange = (event) => {
    settings.recallMode = event.target.checked;
    settings.save();
  };

  document.getElementById("s-voice").onchange = (event) => {
    settings.azureVoice = event.target.value;
    settings.save();
    document.getElementById("s-voice-result").innerHTML = "";
  };

  document.getElementById("s-mix").onchange = (event) => {
    settings.mixVoices = event.target.checked;
    settings.save();
  };

  /* Says the test sentence in the chosen voice and, for an ElevenLabs one, says plainly
     whether it answered or which Azure voice will stand in. */
  document.getElementById("s-voice-test").onclick = async () => {
    const box = document.getElementById("s-voice-result");
    const chosen = VOICES.find((v) => v.id === settings.azureVoice);
    const standIn = VOICES.find((v) => v.id === azureVoiceFor(settings.azureVoice));
    if (!settings.hasAzure) {
      box.innerHTML = `<div class="notice">Needs the speech key — <button class="link" data-open-setup>finish Setup</button>.</div>`;
      return;
    }
    box.innerHTML = `<p class="small muted"><span class="spinner"></span> Asking…</p>`;
    const wanted = soundTicket();
    try {
      if (isElevenVoice(settings.azureVoice) && settings.hasAssistant) {
        try {
          const blob = await speech.testEleven(TEST_LINE, COURSE_LANGUAGE, settings);
          box.innerHTML = `<div class="notice good">${esc(chosen.name)} is working: “${esc(TEST_LINE)}”</div>`;
          if (wanted()) player.play(blob).catch(() => {});
          return;
        } catch (error) {
          box.innerHTML = `<div class="notice bad">ElevenLabs isn't answering: ${esc(error.message)} ${esc(standIn.name)} will speak instead.</div>`;
        }
      }
      const blob = await speech.synthesise(TEST_LINE, COURSE_LANGUAGE, settings);
      if (!isElevenVoice(settings.azureVoice)) {
        box.innerHTML = `<div class="notice good">${esc(chosen.name)} is working: “${esc(TEST_LINE)}”</div>`;
      } else if (!settings.hasAssistant) {
        box.innerHTML = `<div class="notice">${esc(chosen.name)} needs the card assistant — until then ${esc(standIn.name)} will speak.</div>`;
      }
      if (wanted()) player.play(blob).catch(() => {});
    } catch (error) {
      box.innerHTML = `<div class="notice bad">${esc(speech.lastError ?? error.message)}</div>`;
    }
  };

  document.getElementById("s-prefetch").onclick = async () => {
    const status = document.getElementById("s-prefetch-status");
    if (!settings.hasAzure) {
      status.innerHTML = `Needs the speech key — <button class="link" data-open-setup>finish Setup</button>.`;
      return;
    }
    const button = document.getElementById("s-prefetch");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const { made, total, skipped } = await speech.prefetch(library.drillable(), settings, (done, total) => {
        if (status.isConnected) status.textContent = `${done} / ${total}`;
      });
      if (!status.isConnected) return;
      const others = skipped ? ` ${skipped} in the ElevenLabs voices come one at a time as you practise.` : "";
      status.textContent =
        made === total
          ? `Done — ${made} phrases now work offline.${others}`
          : `${made} of ${total} downloaded — the rest failed (no signal?). Try again later.${others}`;
      showUsage();
    } finally {
      button.disabled = false;
    }
  };

  document.getElementById("s-clear").onclick = async () => {
    await audioStore.clearModelCache();
    toast("Cached model audio cleared. Recordings are untouched.");
    showUsage();
  };

  document.getElementById("s-export").onclick = () => {
    const blob = new Blob([library.exportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mumolingo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /* A restore replaces everything, so it says what it will replace first
     (from Xerra's v181): the file is read and checked, the counts shown, and
     nothing changes until Replace. One that fails part way is rolled back by
     `importJSON`, and the page reloads to read the library as it was. */
  document.getElementById("s-import").onchange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = ""; // so the same file can be picked again
    if (!file) return;
    let parsed;
    try {
      parsed = library.parseBackup(await file.text());
    } catch (error) {
      toast(`Import failed: ${error.message}`);
      return;
    }
    const count = (list) => (Array.isArray(list) ? list.length : 0);
    openSheet(
      "Replace everything?",
      `<p>This replaces what is on the phone with the file.</p>
       <p class="small" id="import-counts">
         Own phrases: <b>${library.customPhrases.length}</b> now → <b>${count(parsed.customPhrases)}</b><br>
         Recordings: <b>${library.attempts.length}</b> now → <b>${count(parsed.attempts)}</b>
       </p>
       ${parsed.app
         ? ""
         : `<p class="small" id="import-untagged"><b>This file doesn't say which app it came from</b> — backups made before v40 don't. Only replace if it is a Mum-o-lingo backup.</p>`}
       <div class="btn-row">
         <button class="btn" data-close-sheet>Cancel</button>
         <button class="btn btn-danger" id="import-go">Replace</button>
       </div>`
    );
    document.getElementById("import-go").onclick = (go) => {
      go.target.disabled = true;
      try {
        library.importJSON(parsed);
        closeSheet();
        toast("Imported.");
        render();
      } catch (error) {
        closeSheet();
        toast(`Import failed: ${error.message}`);
        if (error instanceof RestoreFailed) setTimeout(() => location.reload(), 2500);
      }
    };
  };

  showUsage();
  showVersion();

  document.getElementById("s-update").onclick = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span> Checking…`;
    try {
      const registration = await navigator.serviceWorker?.getRegistration?.();
      // Asks the network for sw.js regardless of how fresh the browser thinks
      // its copy is. If a new one is there it installs and takes over, and the
      // two numbers above go out of step until the page is reloaded.
      await registration?.update();
    } catch {
      // Offline, or no worker — showVersion says what it can see either way.
    }
    button.disabled = false;
    button.textContent = "Check for an update";
    await showVersion({ checked: true });
  };
}

/* Two numbers, because "is the fix in?" and "has the phone caught up?" are
   different questions, and having only one of them is what makes a stale app
   so confusing. "Running" is the version of the JavaScript executing right
   now; "Installed" is what the service worker has in its cache, read back from
   the cache name. They match in the steady state. After a deploy the installed
   one moves first, and the gap between them is the reload still owed. */
async function showVersion({ checked = false } = {}) {
  const installedEl = document.getElementById("s-installed");
  const note = document.getElementById("s-version-note");
  if (!installedEl || !note) return;

  let installed = null;
  try {
    const keys = await caches.keys();
    installed = keys.filter((key) => key.startsWith("mumolingo-")).sort().pop() ?? null;
  } catch {
    installed = null;
  }
  const short = installed ? installed.replace(/^mumolingo-/, "") : null;

  installedEl.textContent = short ?? "not cached";
  note.className = "tiny muted";
  if (!short) {
    note.textContent =
      "No offline copy yet — the app is coming straight from the network, so it's always current.";
    return;
  }
  if (short === VERSION) {
    note.textContent = checked ? "Up to date." : "Up to date — this is the newest version on this phone.";
    return;
  }
  note.className = "tiny";
  note.innerHTML = `A newer version (${esc(short)}) is installed but isn't running yet. Reload to finish updating.
    <button class="link" id="s-reload" style="padding:0 0 0 4px">Reload now</button>`;
  document.getElementById("s-reload").onclick = () => location.reload();
}

async function showUsage() {
  const el = document.getElementById("s-usage");
  if (!el) return;
  const usage = await audioStore.usage();
  el.textContent = usage
    ? `Using ${(usage.usage / 1e6).toFixed(1)} MB of roughly ${(usage.quota / 1e6).toFixed(0)} MB available.`
    : "";
}
