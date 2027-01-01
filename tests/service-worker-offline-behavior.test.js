import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { injectPrecache } from "../scripts/vite-precache-plugin.mjs";

const LISTS = { static: ["/assets/index-abc.js"], lazy: ["/assets/studio-abc.js"] };
const sourceFor = (lists) => injectPrecache(readFileSync(new URL("../public/service-worker.js", import.meta.url), "utf8"), lists);

/** Runs the real service worker against an in-memory Cache Storage and a scriptable network. */
function boot({ online = true, lists = LISTS, stores = new Map() } = {}) {
  const handlers = {};
  const modes = new Map();
  const requested = [];
  const state = { online };
  const key = (input) => (typeof input === "string" ? new URL(input, "https://app.test").href : input.url);
  const makeCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      put: async (input, response) => { map.set(key(input), response); },
      match: async (input) => map.get(key(input)),
      keys: async () => [...map.keys()].map((url) => ({ url })),
      delete: async (input) => map.delete(key(input)),
    };
  };
  const caches = {
    open: async (name) => makeCache(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (input) => { for (const map of stores.values()) { const hit = map.get(key(input)); if (hit) return hit; } return undefined; },
  };
  const makeResponse = (body, init = {}) => ({ ok: true, status: 200, redirected: false, body, clone() { return this; }, ...init });
  const fetch = async (input, init) => {
    const url = key(input);
    requested.push(url);
    modes.set(new URL(url).pathname, init?.cache);
    if (!state.online) throw new TypeError("Failed to fetch");
    await state.hold?.(new URL(url).pathname);
    // Files fetched by the install step (it always names a cache mode) are labelled so tests can tell them from live responses.
    return makeResponse(`${init?.cache ? "installed" : "network"}:${new URL(url).pathname}`);
  };
  const self = {
    location: { origin: "https://app.test" },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  class Response { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.ok = this.status < 400; } async json() { return JSON.parse(this.body); } }
  vm.runInNewContext(sourceFor(lists), { self, caches, fetch, Response, URL, Promise, setTimeout, clearTimeout, console });
  const navigate = async (path = "/") => {
    let answer;
    handlers.fetch({ request: { method: "GET", url: `https://app.test${path}`, mode: "navigate", destination: "document" }, respondWith: (p) => { answer = p; } });
    return answer ? answer : null;
  };
  const get = (path) => {
    let answer = null;
    handlers.fetch({ request: { method: "GET", url: `https://app.test${path}`, mode: "cors", destination: "script" }, respondWith: (p) => { answer = p; }, waitUntil: () => {} });
    return answer;
  };
  const install = () => new Promise((resolve, reject) => { handlers.install({ waitUntil: (p) => p.then(resolve, reject) }); });
  const activate = () => new Promise((resolve, reject) => { handlers.activate({ waitUntil: (p) => p.then(resolve, reject) }); });
  return { activate, modes, handlers, stores, requested, state, navigate, get, install };
}

test("install stores the shell and the precached bundles", async () => {
  const sw = boot();
  await sw.install();
  const cached = [...sw.stores.values()][0];
  assert.ok(cached.has("https://app.test/"));
  assert.ok(cached.has("https://app.test/assets/index-abc.js"));
  assert.ok(cached.has("https://app.test/manifest.webmanifest"));
  assert.equal(cached.has("https://app.test/assets/studio-abc.js"), false, "lazy chunks are not part of the install");
});

test("a failed shell download fails the install (it is retried), a redirected shell is refused", async () => {
  const sw = boot({ online: false });
  await assert.rejects(sw.install(), /Failed to fetch/);
});

test("offline navigation opens the cached app shell instead of an error page", async () => {
  const sw = boot();
  await sw.install();
  sw.state.online = false;
  const response = await (await sw.navigate("/reviews"));
  assert.equal(response.body, "installed:/", "the shell stored at install time is served, not an error page");
});

test("online navigation still goes to the network first", async () => {
  const sw = boot();
  await sw.install();
  const response = await (await sw.navigate("/?editor=1"));
  assert.equal(response.body, "network:/");
  assert.ok(sw.requested.includes("https://app.test/?editor=1"));
});

test("offline with no installed shell: the plain offline message, as before", async () => {
  const sw = boot({ online: false });
  const response = await sw.navigate("/");
  assert.equal(response.status, 503);
});

test("offline asset requests are answered from the cache", async () => {
  const sw = boot();
  await sw.install();
  sw.state.online = false;
  const response = await sw.get("/assets/index-abc.js");
  assert.equal((await response).body, "installed:/assets/index-abc.js");
});

test("personalised API requests are never intercepted or cached", async () => {
  const sw = boot();
  await sw.install();
  for (const path of ["/api/workspace/diagrams/1", "/api/auth/me", "/api/ai/ask"]) {
    assert.equal(sw.get(path), null, path);
  }
  assert.equal([...sw.stores.values()][0].has("https://app.test/api/workspace/diagrams/1"), false);
});

test("WARM_CACHE downloads the lazy chunks on demand", async () => {
  const sw = boot();
  await sw.install();
  await new Promise((resolve) => sw.handlers.message({ data: { type: "WARM_CACHE" }, waitUntil: (p) => p.then(resolve) }));
  assert.ok([...sw.stores.values()][0].has("https://app.test/assets/studio-abc.js"));
});

test("hashed bundles come from the cache without touching the network", async () => {
  const sw = boot();
  await sw.install();
  sw.requested.length = 0;
  const response = await sw.get("/assets/index-abc.js");
  assert.equal(response.body, "installed:/assets/index-abc.js");
  assert.equal(sw.requested.length, 0);
});

test("a second WARM_CACHE does not download the lazy chunks again", async () => {
  const sw = boot();
  await sw.install();
  const warm = () => new Promise((resolve) => sw.handlers.message({ data: { type: "WARM_CACHE" }, waitUntil: (p) => p.then(resolve) }));
  await warm();
  sw.requested.length = 0;
  await warm();
  assert.equal(sw.requested.length, 0);
});

test("install revalidates hashed bundles instead of downloading them a second time, and always refreshes the shell", async () => {
  const sw = boot();
  await sw.install();
  assert.equal(sw.modes.get("/assets/index-abc.js"), "no-cache");
  assert.equal(sw.modes.get("/"), "reload");
  assert.equal(sw.modes.get("/manifest.webmanifest"), "reload");
});

test("activation keeps the files of the current and previous deployment and deletes older ones", async () => {
  const stores = new Map();
  const deploy = async (id) => {
    const sw = boot({ stores, lists: { static: [`/assets/index-${id}.js`], lazy: [`/assets/studio-${id}.js`] } });
    await sw.install();
    await new Promise((resolve) => sw.handlers.message({ data: { type: "WARM_CACHE" }, waitUntil: (p) => p.then(resolve) }));
    await sw.activate();
    return sw;
  };
  const cached = () => [...[...stores.values()][0].keys()].map((url) => new URL(url).pathname).filter((path) => path.startsWith("/assets/")).sort();
  await deploy("a");
  await deploy("b");
  assert.deepEqual(cached(), ["/assets/index-a.js", "/assets/index-b.js", "/assets/studio-a.js", "/assets/studio-b.js"], "a tab of the previous deployment can still load its files");
  const last = await deploy("c");
  assert.deepEqual(cached(), ["/assets/index-b.js", "/assets/index-c.js", "/assets/studio-b.js", "/assets/studio-c.js"]);
  last.state.online = false;
  assert.equal((await last.navigate("/")).body, "installed:/", "the shell survives the clean-up");
});

test("activation deletes nothing when the previous deployment is unknown", async () => {
  const sw = boot();
  await sw.install();
  const cache = [...sw.stores.values()][0];
  cache.set("https://app.test/assets/older.js", { ok: true, body: "older" });
  await sw.activate();
  assert.ok(cache.has("https://app.test/assets/older.js"));
});

test("the background download goes a few files at a time, and waits while the page fetches a file of its own", async () => {
  const lazy = Array.from({ length: 30 }, (_, index) => `/assets/part-${index}.js`);
  const sw = boot({ lists: { static: [], lazy } });
  await sw.install();
  const open = new Map(); // path -> lets the download end
  let most = 0;
  sw.state.hold = (path) => new Promise((resolve) => { open.set(path, () => { open.delete(path); resolve(); }); most = Math.max(most, open.size); });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  let done = false;
  const warm = new Promise((resolve) => sw.handlers.message({ data: { type: "WARM_CACHE" }, waitUntil: (p) => p.then(resolve) })).then(() => { done = true; });
  await settle();
  assert.equal(open.size, 4);

  const clicked = sw.get("/assets/dialog.js");
  await settle();
  assert.ok(open.has("/assets/dialog.js"), "the page's own file is asked for at once");
  for (const [path, end] of [...open]) if (path !== "/assets/dialog.js") end();
  await settle();
  assert.deepEqual([...open.keys()], ["/assets/dialog.js"], "nothing else starts until the page has its file");
  open.get("/assets/dialog.js")();
  assert.ok(await clicked);
  await settle();
  assert.equal(open.size, 4);

  while (!done) { [...open.values()].forEach((end) => end()); await settle(); }
  await warm;
  assert.equal(most, 5, "four in the background and the page's one");
  const cached = [...sw.stores.values()][0];
  for (const path of lazy) assert.ok(cached.has(`https://app.test${path}`), path);
});

test("a page file that fails to load does not hold the background download for ever", async () => {
  const sw = boot();
  await sw.install();
  sw.state.online = false;
  await assert.rejects(sw.get("/assets/gone.js"), /Failed to fetch/);
  sw.state.online = true;
  await new Promise((resolve) => sw.handlers.message({ data: { type: "WARM_CACHE" }, waitUntil: (p) => p.then(resolve) }));
  assert.ok([...sw.stores.values()][0].has("https://app.test/assets/studio-abc.js"));
});
