/**
 * Build step that tells the service worker which files make up the app, so it can open offline.
 *
 * Vite hashes every bundle, so the list cannot be written by hand. After the build this plugin
 *  1. walks the bundle graph from the entry chunks: entry JS, statically imported chunks, their CSS and
 *     assets (fonts, images) are the "static" set, installed with the service worker;
 *     The workspace tabs in OFFLINE_TABS load on demand but are in that set too: they must open offline;
 *  2. everything else (dynamic-import chunks: studios, diagram engines ...) is the "lazy" set, warmed in
 *     the background when the app is idle;
 *     Files over MAX_FILE_BYTES and the drawings of the icon library are never fetched ahead, only kept once they were used ("onDemand");
 *  3. writes the lists into dist/service-worker.js between the PRECACHE markers.
 * Because the list changes with every deployment, the service worker file changes too, which is what makes
 * browsers install the new version (and a fresh app shell).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const BEGIN = "/*PRECACHE:BEGIN*/";
const END = "/*PRECACHE:END*/";
const MAX_FILE_BYTES = 12 * 1024 * 1024;

// Tabs that hold user documents. They are split from the entry bundle only to make the first load lighter.
const OFFLINE_TABS = /\/src\/features\/(?:thinking\/ThinkingBoard|markdown\/MarkdownTab|tasks\/TaskManager)\.jsx$/;

// Loaded when the icon library is opened (vite-icon-art-plugin.mjs).
const ICON_ART = /\/icon-art-[^/]*\.json$/;

// .woff files are the fallback for browsers without woff2, none of which can run the app: do not store them.
const isCacheable = (fileName) => !/\.(map|txt|md|woff)$/i.test(fileName) && !/^service-worker\.js$/.test(fileName);
const sizeOf = (item) => (item.type === "chunk" ? Buffer.byteLength(item.code || "") : Buffer.byteLength(item.source || ""));

/** Pure: Rollup output bundle -> { static, lazy } URL lists. */
export function buildPrecacheLists(bundle) {
  const items = new Map(Object.entries(bundle));
  const staticSet = new Set();
  const visit = (fileName) => {
    if (staticSet.has(fileName) || !items.has(fileName)) return;
    staticSet.add(fileName);
    const item = items.get(fileName);
    if (item.type !== "chunk") return;
    for (const dep of item.imports || []) visit(dep);
    const meta = item.viteMetadata || {};
    for (const css of meta.importedCss || []) visit(css);
    for (const asset of meta.importedAssets || []) visit(asset);
  };
  for (const [fileName, item] of items) if (item.type === "chunk" && (item.isEntry || OFFLINE_TABS.test(item.facadeModuleId || ""))) visit(fileName);

  const toUrl = (fileName) => `/${fileName}`;
  const fits = (fileName) => !ICON_ART.test(fileName) && sizeOf(items.get(fileName)) <= MAX_FILE_BYTES;
  const usable = (fileName) => isCacheable(fileName) && fileName !== "index.html" && fits(fileName);
  const staticList = [...staticSet].filter(usable).sort().map(toUrl);
  const lazyList = [...items.keys()].filter((name) => !staticSet.has(name) && usable(name)).sort().map(toUrl);
  // Too big to download unasked (the grammar checker, the drawings of the icon library). Once somebody used it, a new deployment keeps the copy they have.
  const onDemand = [...items.keys()].filter((name) => isCacheable(name) && !fits(name)).sort().map(toUrl);
  return { static: staticList, lazy: lazyList, onDemand };
}

/** Pure: replaces the marked placeholder in the service worker source. */
export function injectPrecache(source, lists) {
  const start = source.indexOf(BEGIN);
  const end = source.indexOf(END);
  if (start === -1 || end === -1 || end < start) throw new Error("service-worker.js is missing the PRECACHE markers.");
  return `${source.slice(0, start + BEGIN.length)}const PRECACHE = ${JSON.stringify(lists)};${source.slice(end)}`;
}

export function sketchiziPrecachePlugin() {
  let lists = null;
  let outDir = "dist";
  let root = process.cwd();
  return {
    name: "sketchizi-precache",
    apply: "build",
    configResolved(config) { outDir = config.build.outDir; root = config.root; },
    generateBundle(_options, bundle) { lists = buildPrecacheLists(bundle); },
    closeBundle: {
      order: "post",
      handler() {
        if (!lists) return;
        const target = resolve(root, outDir, "service-worker.js");
        if (!existsSync(target)) return;
        writeFileSync(target, injectPrecache(readFileSync(target, "utf8"), lists));
        // eslint-disable-next-line no-console
        console.log(`[precache] ${lists.static.length} files installed with the app, ${lists.lazy.length} warmed in the background`);
      },
    },
  };
}
