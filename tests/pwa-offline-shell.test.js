import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPrecacheLists, injectPrecache } from "../scripts/vite-precache-plugin.mjs";
import { getDbSyncView } from "../src/features/workspace/syncView.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const serviceWorker = read("../public/service-worker.js");
const manifest = JSON.parse(read("../public/manifest.webmanifest"));

const chunk = (fileName, { isEntry = false, imports = [], dynamicImports = [], css = [], assets = [], code = "x", facadeModuleId = null } = {}) =>
  [fileName, { type: "chunk", fileName, isEntry, imports, dynamicImports, code, facadeModuleId, viteMetadata: { importedCss: new Set(css), importedAssets: new Set(assets) } }];
const asset = (fileName, source = "y") => [fileName, { type: "asset", fileName, source }];

test("precache lists: entry graph is installed up front, code-split chunks are warmed later", () => {
  const bundle = Object.fromEntries([
    chunk("assets/index-1.js", { isEntry: true, imports: ["assets/vendor-1.js"], dynamicImports: ["assets/studio-1.js"], css: ["assets/index-1.css"], assets: ["assets/font-1.woff2"] }),
    chunk("assets/vendor-1.js"),
    chunk("assets/studio-1.js", { css: ["assets/studio-1.css"] }),
    asset("assets/index-1.css"), asset("assets/studio-1.css"), asset("assets/font-1.woff2"),
    asset("assets/index-1.js.map"), asset("index.html", "<html>"), asset("service-worker.js", "sw"),
  ]);
  const lists = buildPrecacheLists(bundle);
  assert.deepEqual(lists.static, ["/assets/font-1.woff2", "/assets/index-1.css", "/assets/index-1.js", "/assets/vendor-1.js"]);
  assert.deepEqual(lists.lazy, ["/assets/studio-1.css", "/assets/studio-1.js"]);
});

test("precache lists: document tabs are installed up front although they load on demand; woff fallbacks are skipped", () => {
  const lists = buildPrecacheLists(Object.fromEntries([
    chunk("assets/index-1.js", { isEntry: true, dynamicImports: ["assets/MarkdownTab-1.js", "assets/studio-1.js"], assets: ["assets/font-1.woff", "assets/font-1.woff2"] }),
    chunk("assets/MarkdownTab-1.js", { facadeModuleId: "/repo/src/features/markdown/MarkdownTab.jsx", imports: ["assets/shared-1.js"] }),
    chunk("assets/shared-1.js"), chunk("assets/studio-1.js", { facadeModuleId: "/repo/src/features/studio/Studio.jsx" }),
    asset("assets/font-1.woff"), asset("assets/font-1.woff2"),
  ]));
  assert.deepEqual(lists.static, ["/assets/MarkdownTab-1.js", "/assets/font-1.woff2", "/assets/index-1.js", "/assets/shared-1.js"]);
  assert.deepEqual(lists.lazy, ["/assets/studio-1.js"]);
});

test("a very large file is never fetched ahead, but the service worker keeps it once it was used", () => {
  const lists = buildPrecacheLists(Object.fromEntries([
    chunk("assets/index-1.js", { isEntry: true }), asset("assets/harper-1.wasm", new Uint8Array(13 * 1024 * 1024)),
  ]));
  assert.deepEqual(lists, { static: ["/assets/index-1.js"], lazy: [], onDemand: ["/assets/harper-1.wasm"] });
  assert.match(serviceWorker, /new Set\(\[\.\.\.current, \.\.\.previous, \.\.\.\(PRECACHE\.onDemand \|\| \[\]\)\]\)/);
});

test("precache injection rewrites only the marked block and is repeatable", () => {
  const injected = injectPrecache(serviceWorker, { static: ["/a.js"], lazy: ["/b.js"] });
  assert.match(injected, /const PRECACHE = \{"static":\["\/a\.js"\],"lazy":\["\/b\.js"\]\};/);
  assert.equal(injectPrecache(injected, { static: [], lazy: [] }).includes("/a.js"), false);
  assert.throws(() => injectPrecache("no markers", { static: [], lazy: [] }), /PRECACHE markers/);
  new Function(injected.replace(/self\.addEventListener[\s\S]*$/m, "")); // still valid JavaScript up to the listeners
});

test("service worker opens offline: shell is installed, navigations fall back to it", () => {
  assert.match(serviceWorker, /const SHELL_URL = "\/";/);
  assert.match(serviceWorker, /cache\.put\(SHELL_URL, shell\)/);
  assert.match(serviceWorker, /shell\.redirected/); // a redirected response cannot answer a navigation
  assert.match(serviceWorker, /if \(shell\) return shell;/);
  assert.match(serviceWorker, /NAVIGATION_TIMEOUT_MS/);
  assert.match(serviceWorker, /WARM_CACHE/);
  assert.match(serviceWorker, /SKIP_WAITING/);
});

test("service worker still never caches personalised APIs", () => {
  assert.match(serviceWorker, /"\/api\/auth", "\/api\/ai", "\/api\/workspace"/);
  const apiGuard = serviceWorker.indexOf('"/api/workspace"');
  const navigation = serviceWorker.indexOf('event.request.mode === "navigate"');
  assert.ok(apiGuard > -1 && apiGuard < navigation, "the API guard runs before any caching logic");
});

test("manifest is installable: PNG icons at 192 and 512 plus a maskable icon", () => {
  const find = (size, purpose) => manifest.icons.find((icon) => icon.sizes === size && icon.type === "image/png" && icon.purpose === purpose);
  assert.ok(find("192x192", "any"));
  assert.ok(find("512x512", "any"));
  assert.ok(find("512x512", "maskable"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.id, "/");
  for (const icon of manifest.icons) {
    if (icon.src.endsWith(".png")) assert.ok(readFileSync(new URL(`../public${icon.src}`, import.meta.url)).length > 100, icon.src);
  }
});

test("the header pill shows how many changes are waiting while offline", () => {
  assert.equal(getDbSyncView({ saveState: "error", retryable: true, pendingChanges: 3 }).label, "Offline · 3 waiting");
  assert.equal(getDbSyncView({ saveState: "error", retryable: true, retryInSec: 8, pendingChanges: 3 }).label, "Offline · retry 8s");
  assert.equal(getDbSyncView({ saveState: "error", retryable: true }).label, "Offline · retrying");
});
