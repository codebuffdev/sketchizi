import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideCloseTabShortcut, isCloseTabShortcut, isReopenTabShortcut, latestClosedTabId } from "../src/features/workspace/closeTabShortcut.js";

const tabs = [{ id: "a" }, { id: "b" }];

test("Ctrl+W and Cmd+W are the shortcut; Shift/Alt variants and plain W are not", () => {
  assert.equal(isCloseTabShortcut({ ctrlKey: true, key: "w" }), true);
  assert.equal(isCloseTabShortcut({ metaKey: true, key: "W" }), true);
  assert.equal(isCloseTabShortcut({ ctrlKey: true, key: "ŵ", code: "KeyW" }), true);
  assert.equal(isCloseTabShortcut({ ctrlKey: true, shiftKey: true, key: "W" }), false);
  assert.equal(isCloseTabShortcut({ ctrlKey: true, altKey: true, key: "w" }), false);
  assert.equal(isCloseTabShortcut({ key: "w" }), false);
  assert.equal(isCloseTabShortcut({ ctrlKey: true, key: "w", isComposing: true }), false);
});

test("closes the active tab, one per press", () => {
  assert.deepEqual(decideCloseTabShortcut({ ready: true, tabs, activeId: "b" }), { action: "close", tabId: "b" });
  assert.deepEqual(decideCloseTabShortcut({ ready: true, tabs, activeId: "gone" }), { action: "close", tabId: "a" });
});

test("the Todo pseudo-tab closes through its own handler", () => {
  assert.deepEqual(decideCloseTabShortcut({ ready: true, tabs, activeId: "todo:a" }), { action: "close-todo", canvasId: "a" });
});

test("no tabs left (welcome screen): the browser gets the key and closes the window", () => {
  assert.deepEqual(decideCloseTabShortcut({ ready: true, tabs: [], activeId: null }), { action: "browser" });
});

test("never lets the browser close while tabs are still restoring", () => {
  assert.deepEqual(decideCloseTabShortcut({ ready: false, tabs: [] }), { action: "swallow" });
});

test("pressing again on the unsaved-draft prompt closes and keeps the draft (recoverable)", () => {
  assert.deepEqual(decideCloseTabShortcut({ ready: true, tabs, activeId: "a", prompt: { tabId: "a" } }), { action: "close-keep", tabId: "a" });
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /decision\.action === "close-keep"\) \{ state\.setCloseTabPrompt\?\.\(null\); state\.performCloseCanvasTab\(decision\.tabId\); \}/);
});

test("App wires it on window keydown (capture) through the same close path as the tab's × button", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /window\.addEventListener\("keydown", onKeyDown, true\)/);
  assert.match(app, /if \(decision\.action === "browser"\) return;\s*event\.preventDefault\(\);/);
  assert.match(app, /state\.closeCanvasTab\(decision\.tabId\)/);
  assert.match(app, /if \(event\.repeat\) return;/);
});

test("Ctrl/Cmd+Shift+T reopens the newest closed tab", () => {
  assert.equal(isReopenTabShortcut({ ctrlKey: true, shiftKey: true, key: "T" }), true);
  assert.equal(isReopenTabShortcut({ metaKey: true, shiftKey: true, key: "t" }), true);
  assert.equal(isReopenTabShortcut({ ctrlKey: true, key: "t" }), false);
  assert.equal(latestClosedTabId([{ closedId: "new" }, { closedId: "old" }]), "new");
  assert.equal(latestClosedTabId([]), null);
});
