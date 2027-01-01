const APP_CACHE = "sketchizi-v1.12.0";
const ERASER_CACHE = "sketchizi-eraser-icons-v4";
const LOCAL_ICON_PATH = "/api/eraser-icon";

// The app shell is the page every navigation falls back to when the network is unavailable or too slow.
// It is stored together with the bundles it references (same cache, same version), so it can never point at
// files that are gone. It is NOT refreshed from the network on its own: only a new service worker version
// (the build changes this file on every deployment) replaces it.
const SHELL_URL = "/";
const STATIC_ASSETS = ["/manifest.webmanifest", "/favicon.ico", "/sketchizi-favicon.svg", "/sketchizi-icon.svg", "/sketchizi-icon-192.png", "/sketchizi-icon-512.png", "/apple-touch-icon.png"];
// Injected at build time by scripts/vite-precache-plugin.mjs: { static: [...entry bundles + css + fonts], lazy: [...code-split chunks], onDemand: [...large files, kept once used] }.
// Empty in development.
/*PRECACHE:BEGIN*/const PRECACHE = {"static":[],"lazy":[],"onDemand":[]};/*PRECACHE:END*/
// A slow connection must not hold the app hostage: after this long the cached shell is shown instead.
const NAVIGATION_TIMEOUT_MS = 2000;

// Build output and fonts carry a content hash in their names: a cached copy never goes stale.
const isImmutablePath = (path) => path.startsWith("/assets/") || path.startsWith("/fonts/");
// The host answers a missing file with index.html (status 200). That must never stand in for a script or font.
const isUsableAsset = (response) => Boolean(response?.ok) && !(response.headers?.get("content-type") || "").includes("text/html");

// Hashed files pile up while the cache name (the app version) stays the same. On activation the files of the current
// and the previous deployment are kept, the rest is deleted. The previous ones stay because a tab opened before the
// deployment still runs that code and may yet load one of its code-split files.
const DEPLOYMENT_URL = "/__sketchizi-deployment";
async function pruneOldAssets() {
  const cache = await caches.open(APP_CACHE);
  const current = [...PRECACHE.static, ...PRECACHE.lazy];
  if (!current.length) return;
  const stored = await cache.match(DEPLOYMENT_URL);
  const previous = stored ? await stored.json() : null;
  // Nothing recorded yet: the files of the previous deployment are unknown, so nothing is deleted this time.
  if (previous) {
    const keep = new Set([...current, ...previous, ...(PRECACHE.onDemand || [])]);
    const requests = await cache.keys();
    await Promise.all(requests.map((request) => {
      const path = new URL(request.url).pathname;
      return path.startsWith("/assets/") && !keep.has(path) ? cache.delete(request) : false;
    }));
  }
  await cache.put(DEPLOYMENT_URL, new Response(JSON.stringify(current), { headers: { "Content-Type": "application/json" } }));
}

// Nearly two hundred files at once filled the connection: a click that needed one more file waited for all of them. So they
// come a few at a time, at a low priority, and the background ones (`patient`) stop while the page itself is fetching.
const AT_ONCE = 4;
let pageFetches = 0;
let pageIsServed = [];
async function forThePage(work) {
  pageFetches += 1;
  try { return await work(); } finally {
    pageFetches -= 1;
    if (!pageFetches) { pageIsServed.forEach((go) => go()); pageIsServed = []; }
  }
}

async function cacheAll(cache, urls, { patient = false } = {}) {
  const store = async (url) => {
    // Already downloaded on an earlier launch or deployment: do not fetch it again.
    if (isImmutablePath(url) && isUsableAsset(await cache.match(url, { ignoreVary: true }))) return;
    while (patient && pageFetches) await new Promise((resolve) => pageIsServed.push(resolve));
    // The page has usually just downloaded its own bundles. "no-cache" asks the server whether that copy is still
    // current (a 304 without a body) instead of downloading megabytes a second time, as "reload" would.
    const response = await fetch(url, { cache: isImmutablePath(url) ? "no-cache" : "reload", priority: "low" });
    if (isImmutablePath(url) ? isUsableAsset(response) : response.ok) await cache.put(url, response);
  };
  const waiting = [...urls];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (waiting.length) await store(waiting.shift()).catch(() => {}); // one missing file does not stop the rest
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    // The shell is mandatory: without it there is nothing to open offline, so a failure fails the install and retries later.
    const shell = await fetch(SHELL_URL, { cache: "reload" });
    // A redirected response cannot answer a navigation request, so it is never stored as the shell.
    if (!shell.ok || shell.redirected) throw new Error("App shell unavailable");
    await cache.put(SHELL_URL, shell);
    // Everything else is best effort: one missing file must not block the install.
    await cacheAll(cache, [...STATIC_ASSETS, ...PRECACHE.static]);
    await self.skipWaiting();
  })());
});

// Code-split features (studios, diagram engines) are warmed in the background once the app is idle,
// so they are available offline without making the first install heavy.
self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "WARM_CACHE") {
    event.waitUntil(caches.open(APP_CACHE).then((cache) => cacheAll(cache, PRECACHE.lazy, { patient: true })));
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys
        .filter((key) => key !== APP_CACHE && key !== ERASER_CACHE)
        .map((key) => caches.delete(key))
    )).then(() => pruneOldAssets().catch(() => {})) // housekeeping must never block the activation
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Personalized APIs must always reach the network. Never cache sessions,
  // CSRF tokens, workspace projects/diagrams, AI responses, or diagram context.
  // Notion: OAuth connect/callback are top-level navigations that must reach the backend, never the app shell.
  if (url.origin === self.location.origin && [
    "/api/auth", "/api/ai", "/api/workspace", "/api/notion",
  ].some((prefix) => url.pathname === prefix || url.pathname.startsWith(prefix + "/"))) return;

  if (url.origin === self.location.origin && url.pathname === LOCAL_ICON_PATH) {
    event.respondWith((async () => {
      const cache = await caches.open(ERASER_CACHE);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch (error) {
        const fallback = await cache.match(event.request);
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Always fetch document navigations from Cloudflare first so a deployment is picked up immediately. When the network is
  // down or slower than NAVIGATION_TIMEOUT_MS the cached app shell is served instead, which is what lets an
  // installed app open offline. The shell is only ever the one stored together with its own bundles (see above).
  if (event.request.mode === "navigate" || event.request.destination === "document") {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const shell = await cache.match(SHELL_URL);
      const network = fetch(event.request);
      try {
        if (!shell) return await network;
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), NAVIGATION_TIMEOUT_MS));
        return await Promise.race([network, timeout]);
      } catch (error) {
        network.catch(() => {});
        if (shell) return shell;
        return new Response("Sketchizi is offline. Reconnect and reload.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // Hashed bundles and fonts: serve from the cache at once, so a reload does not wait for the network.
  if (isImmutablePath(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const cached = await cache.match(event.request, { ignoreVary: true });
      if (isUsableAsset(cached)) return cached;
      // Held until the whole file is in (it is being stored then), not only until the first byte.
      let stored;
      const served = new Promise((resolve) => { stored = resolve; });
      event.waitUntil(forThePage(() => served));
      try {
        const response = await fetch(event.request);
        if (isUsableAsset(response)) cache.put(event.request, response.clone()).catch(() => {}).then(stored); else stored();
        return response;
      } catch (error) { stored(); throw error; }
    })());
    return;
  }

  // Other same-origin assets have stable names, so they use network-first so
  // deployments cannot remain hidden behind a previously cached bundle.
  // Keep the current response cached for offline fallback only.
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response?.ok) {
        const cache = await caches.open(APP_CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      throw error;
    }
  })());
});
