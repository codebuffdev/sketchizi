import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TAB_DRAG_ACTIVATION_DISTANCE, createTabPress, exceedsDragActivation, isPassiveBackdrop, tabIdAtPoint, commitCanvasTextEditor, visibleTabLimit, MAX_VISIBLE_TABS_WIDE,
} from "../src/features/workspace/tabPointerGesture.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const css = read("src/styles/canvas-tabs.css");

test("title guard: active title keeps 72px-160px with ellipsis and its siblings never shrink", () => {
  const block = css.slice(css.indexOf("Tab title guard"));
  assert.match(block, /\.canvas-tab-item\.is-active > \.canvas-tab > \.canvas-tab-name \{[^}]*min-width: 72px !important;[^}]*max-width: 160px !important;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/);
  assert.match(block, /\.canvas-tab-item\.is-active \{ flex: 0 0 auto !important; \}/);
  assert.match(block, /> :not\(\.canvas-tab-name\),[\s\S]*?\{\s*flex-shrink: 0 !important;/);
  assert.ok(tabs.includes("title={tab.name}"));
});

test("a click with 1-5px of jitter is a tap; only 6px or more starts a reorder", () => {
  assert.equal(TAB_DRAG_ACTIVATION_DISTANCE, 6);
  assert.equal(exceedsDragActivation(3, 4), false); // 5px
  assert.equal(exceedsDragActivation(6, 0), true);
  const jitter = createTabPress({ id: "a", x: 100, y: 10 });
  assert.equal(jitter.move(103, 12), false);
  assert.equal(jitter.release(), "tap");
  const drag = createTabPress({ id: "a", x: 100, y: 10 });
  assert.equal(drag.move(112, 10), true);
  assert.equal(drag.release(), "drag");
  const locked = createTabPress({ id: "todo", x: 0, y: 0, canDrag: false });
  assert.equal(locked.move(80, 0), false);
});

test("native HTML5 drag, which swallowed clicks, is gone from the tab button", () => {
  assert.ok(!tabs.includes("draggable="));
  assert.ok(!tabs.includes("onDragStart"));
  assert.ok(tabs.includes("data-canvas-tab-id"));
  assert.ok(tabs.includes("onClick={() => {"));
  // No handler in the tab bar may cancel the pointer/mouse events a click is built from.
  assert.ok(!/onPointerDown=|onMouseDown=/.test(tabs.replace(/onMouseDown=\{\(event\) => \{ event\.stopPropagation/g, "")));
  const gesture = read("src/features/workspace/tabPointerGesture.js") + tabs.slice(tabs.indexOf("// Pointer handling for the tab bar"), tabs.indexOf("document.addEventListener(\"pointerdown\", onDown, true);"));
  assert.ok(!/preventDefault\(\)|stopPropagation\(\)/.test(gesture));
});

test("a press over the passive Task inspector scrim still finds and switches to the tab beneath it", () => {
  const tabEl = { closest: (sel) => (sel === "[data-canvas-tab-id]" ? tabEl : null), getAttribute: () => "tab-2" };
  const scrim = { closest: (sel) => (sel === ".tm-scrim" ? scrim : null) };
  const doc = { elementsFromPoint: () => [scrim, tabEl] };
  const root = { contains: (node) => node === tabEl };
  assert.equal(isPassiveBackdrop(scrim), true);
  assert.equal(tabIdAtPoint(doc, 10, 10, root), "tab-2");
  assert.equal(tabIdAtPoint(doc, 10, 10, { contains: () => false }), null);
  assert.ok(tabs.includes("isPassiveBackdrop(target)"));
  assert.ok(tabs.includes("clickSeqRef.current === finished.seq")); // fallback only when the click was swallowed
});

test("an open Excalidraw text editor is committed (blurred) before the tab switches", () => {
  let blurred = 0;
  const editor = { blur: () => { blurred += 1; }, closest: (sel) => (sel.includes(".excalidraw-textEditorContainer") ? editor : null) };
  assert.equal(commitCanvasTextEditor({ activeElement: editor }), true);
  assert.equal(blurred, 1);
  const button = { blur: () => { blurred += 1; }, closest: () => null };
  assert.equal(commitCanvasTextEditor({ activeElement: button }), false);
  assert.equal(blurred, 1);
  assert.match(tabs, /commitCanvasTextEditor\(document\)\) window\.setTimeout\(\(\) => latestRef\.current\.onSelect\?\.\(tabId\), 0\)/);
});

test("narrow windows move tabs into the +N menu instead of squeezing the active title", () => {
  assert.equal(visibleTabLimit(1440), 3);
  assert.equal(visibleTabLimit(1440, MAX_VISIBLE_TABS_WIDE), 5);
  assert.equal(visibleTabLimit(1300, MAX_VISIBLE_TABS_WIDE), 4);
  assert.equal(visibleTabLimit(1200, MAX_VISIBLE_TABS_WIDE), 3);
  assert.equal(visibleTabLimit(900), 2);
  assert.equal(visibleTabLimit(600), 1);
  assert.ok(tabs.includes("visibleLimit - pinned.length"));
  assert.match(tabs, /useVisibleTabLimit\(aiPanelOpen\)/, "an open AI panel leaves room for fewer tabs");
});
