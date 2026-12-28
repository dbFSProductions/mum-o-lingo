// The refreshed look and its festive dress: lettering you can read in dark
// mode, a season that starts and ends with the app left open, a ribbon that
// stays in its box, and nothing pushing a page sideways.
const { open, stubWorker, tally } = require("./lib.js");
const { ok, done } = tally("ui-refresh");

(async () => {
  const { browser, page, errors } = await open({ settings: { azureKey: "k" } });
  await stubWorker(page);
  await page.waitForSelector(".tile, .setup-step");
  await page.clock.install({ time: new Date("2026-12-28T12:00:00") });
  const base = page.url().split(/[?#]/)[0];
  const at = async (when, query = "") => {
    await page.clock.setFixedTime(new Date(when));
    await page.goto(base + query);
    await page.waitForSelector(".tile");
  };

  // --- Lettering against what is behind it, as painted (tints and fading included).
  // The rows are the app's own markup; `needs` skips what this app hasn't got.
  const letters = (page) =>
    page.evaluate(() => {
      const samples = [
        [".banner-head", `<div class="banner retry"><div class="banner-text"><div class="banner-head">Casi…</div><div class="banner-sub">Try again</div></div></div>`],
        [".banner-sub", `<div class="banner retry"><div class="banner-text"><div class="banner-head">Casi…</div><div class="banner-sub">Try again</div></div></div>`],
        [".build-verdict", `<div class="card build-card solved"><p class="build-verdict">¡Eso es!</p></div>`],
        [".build-said", `<div class="card build-card solved"><p class="build-said">¡Eso es!</p></div>`],
        [".match-result h2", `<div class="card match-result"><h2>¡Muy bien!</h2></div>`],
        [".focus-note strong", `<div class="card drill-card"><div class="focus-note"><strong>Tip</strong></div></div>`],
        [".kept-note strong", `<div class="card drill-notes"><div class="kept-note"><strong>Why?</strong></div></div>`],
        [".link", `<div class="card"><button class="link">Show meaning</button></div>`],
        [".link.btn-danger", `<div class="card"><button class="link btn-danger">Delete</button></div>`],
        [".typed-word", `<div class="card quiet-verdict wrong"><span class="typed-word miss">gato</span></div>`, "quiet-verdict"],
        [".story-opt", `<div class="card story-q"><button class="story-opt is-wrong">No</button></div>`, "story-opt"],
        [".story-opt", `<div class="card story-q"><button class="story-opt is-right">Sí</button></div>`, "story-opt"],
        [".story-num", `<button class="row striped story-row" style="--hue:var(--red)"><span class="story-num">3</span></button>`, "story-num"],
        [".france-say", `<button class="row striped france-row" style="--hue:var(--blue)"><span class="france-say">mair-SEE</span></button>`, "france-say"],
      ];
      const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join("\n");
      const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
      const paint = (layers) => {
        ctx.globalAlpha = 1;
        for (const [colour, alpha] of layers) {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = colour;
          ctx.fillRect(0, 0, 1, 1);
        }
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (rgb) => {
        const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const box = document.createElement("div");
      document.getElementById("view").append(box);
      const out = {};
      for (const [selector, html, needs] of samples) {
        if (needs && !css.includes(`.${needs}`)) continue;
        box.innerHTML = html;
        const el = box.querySelector(selector);
        const behind = [];
        let fade = 1;
        for (let n = el; n; n = n.parentElement) {
          behind.unshift([getComputedStyle(n).backgroundColor, 1]);
          if (n === el || el.contains(n)) fade *= Number(getComputedStyle(n).opacity);
        }
        const back = light(paint(behind));
        const ink = light(paint([...behind, [getComputedStyle(el).color, fade]]));
        out[el.className + (el.className ? "" : selector)] = Math.round(((Math.max(back, ink) + 0.05) / (Math.min(back, ink) + 0.05)) * 10) / 10;
      }
      box.remove();
      return out;
    });
  if (process.env.UI_PRINT) {
    for (const [scheme, query] of [["light", "?festive=0"], ["light", ""], ["dark", "?festive=0"], ["dark", ""]]) {
      await page.emulateMedia({ colorScheme: scheme });
      await at("2026-12-28T12:00:00", query);
      console.log(scheme, query || "festive", JSON.stringify(await letters(page)));
    }
  }
  await page.emulateMedia({ colorScheme: "dark" });
  for (const [name, query] of [["plain", "?festive=0"], ["festive", ""]]) {
    await at("2026-12-28T12:00:00", query);
    const ratios = await letters(page);
    const faint = Object.entries(ratios).filter(([, r]) => r < 4.5);
    ok(Object.keys(ratios).length >= 9 && !faint.length, `dark, ${name}: every line reads at 4.5:1 or better (${JSON.stringify(faint.length ? faint : ratios)})`);
  }
  await page.emulateMedia({ colorScheme: "light" });

  // --- The season, with the app left open across midnight.
  const dress = () =>
    page.evaluate(() => ({
      theme: document.documentElement.classList.contains("festive"),
      ribbon: document.querySelector(".festive-title")?.textContent ?? null,
    }));
  const overnight = async (before, after) => {
    await at(before);
    const first = await dress();
    await page.evaluate(async () => { const { state } = await import("/js/core.js"); state.tab = "settings"; (await import("/js/app.js")).render(); });
    await page.clock.setFixedTime(new Date(after));
    await page.evaluate(async () => { const { state } = await import("/js/core.js"); Object.assign(state, { tab: "learn", stage: "path", section: null }); (await import("/js/app.js")).render(); });
    await page.waitForSelector(".tile");
    return [first, await dress()];
  };
  const end = await overnight("2027-01-11T23:55:00", "2027-01-12T00:05:00");
  ok(end[0].theme && end[0].ribbon && !end[1].theme && !end[1].ribbon, `11 to 12 January: the colours go with the ribbon (${JSON.stringify(end)})`);
  const start = await overnight("2026-12-14T23:55:00", "2026-12-15T00:05:00");
  ok(!start[0].theme && !start[0].ribbon && start[1].theme && start[1].ribbon, `14 to 15 December: they arrive together (${JSON.stringify(start)})`);

  // --- The ribbon at each greeting, on each width of phone.
  const loose = [];
  let shown = 0;
  for (const width of [320, 375, 390, 393, 430]) {
    await page.setViewportSize({ width, height: 844 });
    for (const day of ["2026-12-28", "2026-12-31", "2027-01-05", "2027-01-08"]) {
      await at(`${day}T12:00:00`);
      const r = await page.evaluate(() => {
        const ribbon = document.querySelector(".festive-ribbon").getBoundingClientRect();
        const inside = (el) => {
          const b = el.getBoundingClientRect();
          return b.left >= ribbon.left && b.right <= ribbon.right && b.top >= ribbon.top && b.bottom <= ribbon.bottom;
        };
        const sub = document.querySelector(".festive-sub");
        const below = sub.getBoundingClientRect().top >= ribbon.bottom - 1;
        return { title: inside(document.querySelector(".festive-title")), sub: below ? "hidden" : inside(sub) ? "shown" : "cut", wide: document.documentElement.scrollWidth - innerWidth, tall: ribbon.height };
      });
      if (r.sub === "shown") shown++;
      if (!r.title || r.sub === "cut" || r.wide > 0 || r.tall !== 42) loose.push({ width, day, ...r });
    }
  }
  ok(!loose.length, `the ribbon keeps its words inside at every width (${JSON.stringify(loose)})`);
  ok(shown >= 9, `and the small line still shows where there is room (${shown} of 20)`);
  await page.setViewportSize({ width: 390, height: 844 });

  // --- Pressed, the Review strip goes down onto its lip, festive or not.
  for (const query of ["?festive=0", ""]) {
    await at("2026-12-28T12:00:00", query);
    const lip = await page.evaluate(async () => {
      const strip = document.createElement("button");
      strip.className = "review-strip";
      strip.style.cssText = "position:fixed;left:20px;top:20px;width:200px;height:60px;z-index:99;transition:none";
      document.getElementById("view").append(strip);
      return getComputedStyle(strip).boxShadow;
    });
    await page.mouse.move(100, 50);
    await page.mouse.down();
    const pressed = await page.evaluate(() => getComputedStyle(document.elementFromPoint(100, 50)).boxShadow);
    await page.mouse.up();
    ok(/ 0px 4px 0px 0px/.test(lip) && / 0px 1px 0px 0px/.test(pressed) && !/ 0px 4px 0px 0px/.test(pressed), `the pressed strip sits on a 1px lip (${query || "festive"}: ${pressed})`);
  }

  // --- All Phrases, everything unfolded.
  for (const width of [375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await at("2026-12-28T12:00:00");
    const over = await page.evaluate(async () => {
      const { state } = await import("/js/core.js");
      state.section = "phrases";
      (await import("/js/app.js")).render();
      for (let i = 0; i < 200; i++) {
        const shut = document.querySelector('.fold-head[aria-expanded="false"]');
        if (!shut) break;
        shut.click();
      }
      return { over: document.documentElement.scrollWidth - innerWidth, rows: document.querySelectorAll("[data-phrase]").length };
    });
    ok(over.over <= 0 && over.rows > 50, `All Phrases doesn't scroll sideways at ${width} (${JSON.stringify(over)})`);
  }

  // --- The coloured edges the plain card would flatten.
  const edges = await page.evaluate(() => {
    const css = [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join("\n");
    const edge = (name) => {
      const el = Object.assign(document.createElement("div"), { className: `card ${name}` });
      document.getElementById("view").append(el);
      const s = getComputedStyle(el);
      const seen = [s.borderLeftWidth, s.borderLeftColor !== s.borderRightColor];
      el.remove();
      return seen.join();
    };
    const names = ["aspect-verdict right", "aspect-verdict wrong"];
    if (css.includes(".setup-step")) names.push("setup-step", "setup-step is-done", "setup-done");
    return names.map((n) => [n, edge(n)]);
  });
  ok(edges.every(([, e]) => e === "6px,true"), `the coloured edges are there (${JSON.stringify(edges)})`);

  await done(browser, errors);
})().catch((error) => {
  console.log(`  FAIL ${error.stack}`);
  console.log("ui-refresh: crashed");
  process.exit(1);
});
