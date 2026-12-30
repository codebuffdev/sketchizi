import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { downloadFilename } from "../src/features/workspace/diagramSize.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const header = read("src/components/app/DesktopAppHeader.jsx");
const download = read("src/components/app/CanvasTabDownload.jsx");
const persistence = read("src/features/persistence/useSketchPersistence.js");
const css = read("src/styles/canvas-tabs-graphite.css");
const app = read("src/App.jsx");

test("download filename is the slugified chapter name + .sketchizi.json", () => {
  assert.equal(downloadFilename("1. Low Level Design"), "1.-Low-Level-Design.sketchizi.json");
  assert.equal(downloadFilename("  "), "diagram.sketchizi.json");
});

test("Download is in the Share menu", () => {
  const share = header.slice(header.indexOf("<ShareMenu"));
  assert.match(share, /<CanvasTabDownload icon=\{[^}]*\} label="Download as a Sketchizi file" name=\{activeCanvasTabName\} api=\{canvasApi\} onDownload=\{onDownloadCanvas\}/);
});

test("one click downloads the canvas file, PNG or SVG; the label confirms for 1.2s or says it failed", () => {
  assert.match(download, /DOWNLOAD_CONFIRM_MS = 1200/);
  assert.match(download, /DOWNLOAD_TOOLTIP = "Download canvas \(\.sketchizi \/ \.excalidraw\)"/);
  assert.match(download, /onClick=\{downloadJson\}/);
  assert.match(download, /onClick=\{\(\) => downloadImage\("png"\)\}/);
  assert.match(download, /onClick=\{\(\) => downloadImage\("svg"\)\}/);
  assert.match(download, /downloadSceneImage\(\{ api, format, name \}\)/);
  assert.match(download, /role="status">\{error \? "Download failed" : done \? "Downloaded" : label\}/);
  assert.match(persistence, /anchor\.download = downloadFilename\(name\)/);
  assert.match(persistence, /format: "sketchizi"/);
});

test("the Todo tab never offers Rename, Pin, History or Download: they would act on the canvas underneath", () => {
  assert.match(header, /onRename=\{activeIsTodoTab \? null :/);
  assert.match(header, /const savePin = activeIsTodoTab \|\| !onTogglePinCanvasTab \? null/);
  assert.match(header, /const historyProps = !activeIsTodoTab && canvasId/);
  assert.match(header, /\{!activeIsTodoTab && <CanvasTabDownload /);
});

test("Graphite tokens: one set for light and one for dark, status dots use them", () => {
  assert.match(css, /--gt-island: #ffffff;/);
  assert.match(css, /\.app\.theme-dark \.canvas-tabs-bar,[^{]*\{[^}]*--gt-island: #15161c;/s);
  assert.match(css, /--gt-accent: #4b5563;/);
  assert.match(css, /--gt-accent: #d1d5db;/);
  assert.match(css, /\.canvas-tab-status-dot\.is-saved \{ background: var\(--gt-saved\); \}/);
  assert.match(css, /\.canvas-tab-status-dot:is\(\.is-pending, \.is-draft, \.is-dirty\) \{ background: var\(--gt-pending\); \}/);
  assert.match(css, /\.canvas-tab-status-dot\.is-error \{ background: var\(--gt-error\); \}/);
});

test("the tab's own icons are skinned here, and nothing separates them", () => {
  for (const cls of ["canvas-tab-pin", "canvas-tab-close"]) assert.ok(css.includes(cls), cls);
  assert.match(css, /\.canvas-tab-cluster-divider \{ display: none; \}/);
});

test("stylesheet loads before compact-hud.css", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("canvas-tabs-graphite.css") > 0 && at("canvas-tabs-graphite.css") < at("compact-hud.css"));
});
