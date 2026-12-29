import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("focus mode has its own outline / minimap switches, both off by default", async () => {
  const tab = await read("src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /\[zenOutlineOpen, setZenOutlineOpen\] = useState\(false\)/);
  assert.match(tab, /\[zenMinimapOpen, setZenMinimapOpen\] = useState\(false\)/);
  assert.match(tab, /const showOutline = isZen \? zenOutlineOpen : outlineOpen/);
  assert.match(tab, /const showMinimap = isZen \? zenMinimapOpen : minimapOpen/);
});

test("on a phone the buttons are portalled into the HUD dock slot beside the focus pill; wider windows have them in the dock", async () => {
  const tab = await read("src/features/markdown/MarkdownTab.jsx");
  const hud = await read("src/components/app/ZenHud.jsx");
  const app = await read("src/App.jsx");
  const dock = await read("src/features/markdown/NotebookDock.jsx");
  assert.match(tab, /isZen && narrowPage && zenToolsSlot && createPortal\(/);
  assert.match(dock, /markdown-zen-outline-toggle/);
  assert.match(dock, /markdown-zen-minimap-toggle/);
  assert.match(tab, /data-testid="markdown-zen-outline-toggle"/);
  assert.match(tab, /data-testid="markdown-zen-minimap-toggle"/);
  assert.ok(hud.indexOf("data-md-zen-tools") > 0 && hud.indexOf("data-md-zen-tools") < hud.indexOf("showZenPill && <button"), "slot sits before (left of) the focus pill");
  assert.match(app, /showMarkdownZenTools=\{isMarkdownTabActive\}/);
});

test("focus mode no longer force-hides the outline or minimap", async () => {
  const css = await read("src/features/markdown/markdown-tab.css");
  assert.doesNotMatch(css, /\.app\.is-zen-mode \.mdt-outline \{ display: none/);
  assert.doesNotMatch(css, /is-zen-mode \.mdt-root \.mdt-minimap/);
  assert.match(css, /\.app\.is-zen-mode \.mdt-root \.mdt-status \{ display: none; \}/);
});

test("bottom bar keeps related tools together: View = outline, minimap, find, source; Copy/export after it", async () => {
  const full = await read("src/features/markdown/MarkdownTab.jsx");
  const tab = full.slice(full.indexOf('className="mdt-bar mdt-status"')); // only the bar, not the find panel above it
  const at = (needle) => { const i = tab.indexOf(needle); assert.ok(i > 0, needle); return i; };
  const view = at('aria-label="View"');
  assert.ok(view < at("mdt-outline-btn") && at("mdt-outline-btn") < at("markdown-minimap-toggle"));
  assert.ok(at("markdown-minimap-toggle") < at('aria-label="Find and replace"') && at('aria-label="Find and replace"') < at('title="Show Markdown source'));
  assert.ok(at('title="Show Markdown source') < at('aria-label="Copy and export"') && at('aria-label="Copy and export"') < at('aria-label="Copy Markdown"'));
  // editing side: history, block + lists, text marks, font / size / colour, insert
  const order = ['aria-label="History"', 'aria-label="Block type and lists"', 'aria-label="Text formatting"', 'aria-label="Font, size and color"', 'aria-label="Insert"'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(at('aria-label="Insert"') < view, "editing tools come before the view / export tools");
});
