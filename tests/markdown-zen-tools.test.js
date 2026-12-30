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

test("the phone bar has what is used while writing; the rest is one tap away under +", async () => {
  const bar = await read("src/features/markdown/PhoneWriting.jsx");
  const at = (needle) => { const i = bar.indexOf(needle); assert.ok(i > 0, needle); return i; };
  const order = ['name: "Undo"', 'turn("h2"', 'name: "Bold"', 'turn("bullet"', 'turn("todo"', 'name: "Draw"', 'name: "Insert and more"'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  for (const label of ["Find and replace", "Outline", "Minimap", "Markdown source", "Copy Markdown", "Download"]) at(`"${label}"`);
});
