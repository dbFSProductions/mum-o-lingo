// Service worker: makes Mum-o-lingo work with no signal once installed.
//
// App shell is precached. The Azure SDK is cached on first use rather than up
// front, so the initial load stays light. Azure API calls are never cached —
// they're POSTs and must always go to the network.

// Bumped with VERSION in js/version.js — Settings shows the two side by side,
// so forgetting one of them shows up as two different numbers on screen.
const VERSION = "mumolingo-v51";
const SHELL = [
  "./",
  "./index.html",
  "./app.css",
  "./manifest.webmanifest",
  "./js/app.js",
  "./js/build.js",
  "./js/setup.js",
  "./js/add.js",
  "./js/ask.js",
  "./js/core.js",
  "./js/drill.js",
  "./js/match.js",
  "./js/path.js",
  "./js/phrases.js",
  "./js/pictures.js",
  "./js/quick.js",
  "./js/replies.js",
  "./js/score.js",
  "./js/settings.js",
  "./js/version.js",
  "./js/store.js",
  "./js/audio.js",
  "./js/speech.js",
  "./js/content.js",
  "./js/card-assistant.js",
  "./vendor/fonts/plus-jakarta-sans-latin.woff2",
  "./vendor/fonts/fraunces-latin.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

/* Precache from the network, never from the browser's own HTTP cache.
   Pages serves every asset with `max-age=600`, so for ten minutes after a
   deploy a plain `cache.add()` can still be handed the *previous* copy of a
   file. That fills a brand-new cache with a mix — a new index.html sitting
   next to the old app.js — and cache-first then serves that mix until the
   next version bump, which no amount of reloading fixes. `reload` bypasses the
   HTTP cache, so a version's cache is all of one version. Xerra was bitten by
   this for real; don't undo it for "fewer requests".

   And each is fetched as `url?v=VERSION`, so no cache between the phone and
   Pages can answer with an older copy either: Deb-o-lingo's Match reached her
   phone as new scripts beside an old stylesheet, which `reload` alone had not
   prevented. Every lookup below uses `ignoreSearch`, so `app.css` still finds
   `app.css?v=…`. */
const fromNetwork = (url) => new Request(`${url}?v=${VERSION}`, { cache: "reload" });

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      // Individual failures shouldn't abort the whole install.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(fromNetwork(url)))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      /* Only this app's own old caches (from Xerra's v181). The sister apps
         share this origin (CLAUDE.md rule 10), and deleting every other cache
         emptied their offline copies whenever this one updated. */
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("mumolingo-") && key !== VERSION).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return; // Azure et al go straight out

  /* The document names the scripts the page will load, so it is the one file
     that must never be staler than the cache behind it: network-first, with
     the cache as the offline fallback. A deploy then lands on the first
     reload rather than the second. */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }).then((cached) => cached || caches.match("./index.html", { ignoreSearch: true })))
    );
    return;
  }

  /* app.js asks for a stylesheet with `fresh` when the one it got is from
     another version. Answer that from the network alone, past the HTTP cache:
     the cache is what handed over the wrong one. */
  if (url.searchParams.has("fresh")) {
    event.respondWith(fetch(request.url, { cache: "reload" }));
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        // Cache same-origin successes on the fly (this is how the vendored
        // Azure SDK becomes available offline after its first load).
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
