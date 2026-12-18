import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { downloadFilename } from "../src/features/workspace/diagramSize.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const header = read("src/components/app/DesktopAppHeader.jsx");
const download = read("src/components/app/CanvasTabDownload.jsx");
const persistence = read("src/features/persistence/useSketchPersistence.js");
const css = read("src/styles/canvas-tab-pill-redesign.css");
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

test("pill tokens: container, status dots, Save to DB and saved badge", () => {
  assert.match(css, /height: 40px !important;/);
  assert.match(css, /padding: 0 10px !important;/);
  assert.match(css, /border-radius: 12px !important;/);
  assert.match(css, /--tp-bg: #13171e;/);
  assert.match(css, /--tp-border: #262d3a;/);
  assert.match(css, /border: 1\.75px solid #fbbf24;/);
  assert.match(css, /is-saved \{\s*background: #34d399 !important;/);
  assert.match(css, /--tp-save-bg: #1b212c;/);
  assert.match(css, /--tp-save-hover: #232b38;/);
  assert.match(css, /--tp-save-border: #2f3847;/);
  assert.match(css, /--tp-ok-bg: #102a22;[\s\S]*--tp-ok-border: #1e5241;[\s\S]*--tp-ok-text: #34d399;/);
});

test("utility icons are all 28px with a 16px hairline before Close; Close hovers rose", () => {
  assert.match(css, /\.canvas-tab-close\s*\) \{[^}]*width: 28px !important;[^}]*height: 28px !important;[^}]*border-radius: 8px !important;/);
  for (const cls of ["canvas-version-btn", "canvas-tab-download-button", "desktop-app-document-rename", "canvas-tab-menu-trigger", "canvas-tab-pin"]) assert.ok(css.includes(cls), cls);
  assert.match(css, /\.canvas-tab-cluster-divider \{[^}]*width: 1px;[^}]*height: 16px;[^}]*margin: 0 2px;/);
  assert.match(css, /canvas-tab-close:hover:not\(:disabled\) \{\s*color: #fb7185 !important;\s*background: rgb\(244 63 94 \/ 10%\)/);
  assert.match(css, /gap: 2px !important;/);
  assert.match(css, /rgb\(16 185 129 \/ 40%\)/);
});

test("stylesheet loads before compact-hud.css", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("canvas-tab-pill-redesign.css") > 0 && at("canvas-tab-pill-redesign.css") < at("compact-hud.css"));
});
