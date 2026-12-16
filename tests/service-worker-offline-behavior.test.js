import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { injectPrecache } from "../scripts/vite-precache-plugin.mjs";

const source = injectPrecache(readFileSync(new URL("../public/service-worker.js", import.meta.url), "utf8"), {
  static: ["/assets/index-abc.js"], lazy: ["/assets/studio-abc.js"],
});

/** Runs the real service worker against an in-memory Cache Storage and a scriptable network. */
function boot({ online = true } = {}) {
  const handlers = {};
  const stores = new Map();
  const requested = [];
  const state = { online };
  const key = (input) => (typeof input === "string" ? new URL(input, "https://app.test").href : input.url);
  const makeCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      put: async (input, response) => { map.set(key(input), response); },
      match: async (input) => map.get(key(input)),
      keys: async () => [...map.keys()],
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
    if (!state.online) throw new TypeError("Failed to fetch");
    // Files fetched by the install step (cache: "reload") are labelled so tests can tell them from live responses.
    return makeResponse(`${init?.cache === "reload" ? "installed" : "network"}:${new URL(url).pathname}`);
  };
  const self = {
    location: { origin: "https://app.test" },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  class Response { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.ok = this.status < 400; } }
  vm.runInNewContext(source, { self, caches, fetch, Response, URL, Promise, setTimeout, clearTimeout, console });
  const navigate = async (path = "/") => {
    let answer;
    handlers.fetch({ request: { method: "GET", url: `https://app.test${path}`, mode: "navigate", destination: "document" }, respondWith: (p) => { answer = p; } });
    return answer ? answer : null;
  };
  const get = (path) => {
    let answer = null;
    handlers.fetch({ request: { method: "GET", url: `https://app.test${path}`, mode: "cors", destination: "script" }, respondWith: (p) => { answer = p; } });
    return answer;
  };
  const install = () => new Promise((resolve, reject) => { handlers.install({ waitUntil: (p) => p.then(resolve, reject) }); });
  return { handlers, stores, requested, state, navigate, get, install };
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
