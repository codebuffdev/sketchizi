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

test("Download sits between History (start-date badge) and Rename in the active tab cluster", () => {
  const badge = tabs.indexOf("canvas-tab-inline-badge");
  const dl = tabs.indexOf("activeDownloadAction}", badge);
  const rename = tabs.indexOf("canvas-tab-inline-rename", badge);
  const pin = tabs.indexOf("canvas-tab-pin${", badge);
  const divider = tabs.indexOf("canvas-tab-cluster-divider");
  const close = tabs.indexOf('className="canvas-tab-close"', divider);
  // the options dropdown moved inline into the tab (canvas-tab-inline-tools), ahead of the hover strip
  const menu = tabs.indexOf("canvas-tab-menu-trigger");
  assert.ok(menu < badge && badge < dl && dl < rename && rename < pin && pin < divider && divider < close);
  assert.match(header, /activeDownloadAction=\{<CanvasTabDownload name=\{activeCanvasTabName\} api=\{canvasApi\} onDownload=\{onDownloadCanvas\}/);
});

test("single click downloads JSON, shows a check for 1.2s; right-click offers PNG / SVG / JSON / Export Studio", () => {
  assert.match(download, /DOWNLOAD_CONFIRM_MS = 1200/);
  assert.match(download, /DOWNLOAD_TOOLTIP = "Download canvas \(\.sketchizi \/ \.excalidraw\)"/);
  assert.match(download, /onClick=\{\(event\) => \{ event\.stopPropagation\(\); setMenuOpen\(false\); downloadJson\(\); \}\}/);
  assert.match(download, /onContextMenu=/);
  for (const label of ["JSON", "PNG", "SVG", "Export Studio…", "Ctrl+Shift+E"]) assert.ok(download.includes(label), label);
  assert.match(download, /Escape/);
  assert.match(persistence, /anchor\.download = downloadFilename\(name\)/);
  assert.match(persistence, /format: "sketchizi"/);
});

test("the Todo tab never shows the Download action", () => {
  assert.match(tabs, /activeId === tab\.id && !tab\.isTodoTab && activeDownloadAction/);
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

test("the active tab's utility icons (history, download, rename) are 26px ghost buttons; Download uses the accent when done", () => {
  for (const cls of ["canvas-version-btn", "canvas-tab-download-button", "desktop-app-document-rename", "canvas-tab-menu-trigger", "canvas-tab-pin"]) assert.ok(css.includes(cls), cls);
  assert.match(css, /\.canvas-tab-inline-rename \.desktop-app-document-rename\n\) \{[^}]*width: 26px !important;[^}]*height: 26px !important;[^}]*background: transparent !important;/);
  assert.match(css, /\.canvas-tab-download-button\.is-done \{ color: var\(--gt-accent\) !important; \}/);
  assert.match(css, /\.canvas-tab-cluster-divider \{ display: none; \}/);
});

test("stylesheet loads before compact-hud.css", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("canvas-tabs-graphite.css") > 0 && at("canvas-tabs-graphite.css") < at("compact-hud.css"));
});
