import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ALL_CHILDREN, DOCK_SLOTS, MAX_PINNED, activeDockSlotId, defaultSlotMemory, dockLayoutSlots, findChild, findSlot, isGroupedSlot,
  isPinnable, pinnedSlots, pushRecent, resolveActiveChild, resolveSelectToggle, sanitizePins, sectionBreakAfter,
  togglePin, tooltipLabel, variantChildIdForElement, visibleRecents,
} from "../src/components/app/primaryDockModel.js";
import { DOCK_PREFERENCES_KEY, loadDockPreferences, sanitizeSlotMemory, saveDockPreferences } from "../src/components/app/dockPreferences.js";
import { SHORTCUT_DEFINITIONS, TOOLS_WITHOUT_SHORTCUT, findShortcutConflicts } from "../src/features/commands/keyboardShortcutRegistry.js";
import { filterStyleForTool } from "../src/features/canvas/toolStylePresets.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
};

/* ------------------------------------------------------------------ layout */

test("slot order: Todo is gone, Frame / Blocks / Line are their own slots, Laser sits with Hand", () => {
  assert.deepEqual(DOCK_SLOTS.map((s) => s.id), ["selection", "hand", "shapes", "connectors", "line", "freehand", "text", "blocks", "media", "frame", "review", "eraser"]);
  assert.deepEqual(DOCK_SLOTS.map((s) => s.section).join(""), "AABBBBBBBBBC");
  assert.deepEqual(findSlot("hand").tools.map((t) => t.id), ["hand", "laser"]);
  assert.deepEqual(findSlot("media").tools.map((t) => t.id), ["image"]);
  assert.deepEqual(findSlot("frame").tools.map((t) => t.id), ["frame"]);
  assert.deepEqual(findSlot("text").tools.map((t) => t.id), ["text"]);
  assert.deepEqual(findSlot("eraser").tools.map((t) => t.id), ["eraser"]);
  assert.equal(findChild("todo"), null);
  assert.ok(ALL_CHILDREN.every((c) => c.kind !== "action"), "no workspace actions inside the tool dock");
});

test("child ids are unique and every child has its own icon glyph", () => {
  const ids = ALL_CHILDREN.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  const icons = read("../src/components/app/primaryDockIcons.jsx");
  const hasIcon = (id) => new RegExp(`^  (?:"${id}"|${id}): <`, "m").test(icons);
  for (const id of [...ids, "pin", "more", "hide-tools", "show-tools"]) assert.ok(hasIcon(id), `missing icon for ${id}`);
});

/* ------------------------------------------------------------------ what the dock shows */

test("ten everyday tools, then the user's pins, the tool last picked from More, and More", () => {
  const ids = (options) => dockLayoutSlots(options).map((slot) => slot.id);
  const everyday = ["selection", "hand", "shapes", "connectors", "line", "freehand", "text", "review", "eraser", "frame"];
  assert.deepEqual(ids(), [...everyday, "more"]);
  assert.deepEqual(ids({ pins: ["dashed-arrow", "lasso"], moreTool: "sticky-note" }), [...everyday, "pin:dashed-arrow", "pin:lasso", "recent", "more"]);
  assert.deepEqual(ids({ pins: ["sticky-note"], moreTool: "sticky-note" }), [...everyday, "pin:sticky-note", "more"], "a pinned tool is not shown twice");
  assert.deepEqual(ids({ moreTool: "rectangle" }), [...everyday, "more"], "only More tools can be the extra button");
  // One divider: after the drawing tools, before the eraser.
  const slots = dockLayoutSlots({ pins: ["lasso"], moreTool: "table" });
  assert.deepEqual(slots.filter((slot, i) => sectionBreakAfter(slot, i, slots)).map((slot) => slot.id), ["review"]);
});

test("no tool is lost: every tool of the catalogue is on a button or in a menu, on every screen", () => {
  for (const compact of [false, true]) {
    const reachable = new Set(dockLayoutSlots({ compact }).flatMap((slot) => slot.tools.map((tool) => tool.id)));
    assert.deepEqual(ALL_CHILDREN.map((tool) => tool.id).filter((id) => !reachable.has(id)), []);
  }
  const more = dockLayoutSlots().at(-1);
  assert.deepEqual(dockLayoutSlots({ compact: true }).at(-1).groups[0], { label: "Lines", tools: ALL_CHILDREN.filter((tool) => tool.slotId === "line") }, "a phone has no room for a line button");
  assert.deepEqual(more.groups.map((group) => [group.label, group.tools.map((tool) => tool.id)]), [
    ["Insert", ["markdown-box", "sticky-note", "code-block", "table", "templates", "image"]],
  ]);
  assert.ok(dockLayoutSlots().some((slot) => slot.id === "frame"), "frames have their own button");
  const onPhone = dockLayoutSlots({ compact: true });
  assert.ok(!onPhone.some((slot) => slot.id === "frame"));
  assert.equal(activeDockSlotId(onPhone, findChild("frame")), "more", "the row of a phone has no room for it");
});

test("a phone always has eight buttons; pinned tools lead the More menu", () => {
  const slots = dockLayoutSlots({ pins: ["dashed-arrow", "lasso"], moreTool: "line", compact: true });
  assert.equal(slots.length, 8);
  assert.deepEqual(slots.at(-1).groups.at(-1).tools.map((tool) => tool.id), findSlot("review").tools.map((tool) => tool.id), "comments and stamps are in More there");
  assert.equal(activeDockSlotId(slots, findChild("stamp-star")), "more");
  assert.deepEqual(slots.at(-1).groups[0].tools.map((tool) => tool.id), ["dashed-arrow", "lasso"]);
});

test("exactly one button is lit for the tool in use", () => {
  const lit = (options, id) => activeDockSlotId(dockLayoutSlots(options), findChild(id));
  assert.equal(lit({}, "ellipse"), "shapes");
  assert.equal(lit({}, "line"), "line");
  assert.equal(lit({ moreTool: "line" }, "dashed-line"), "line", "a line remembered from the old More menu is not shown twice");
  assert.equal(lit({ compact: true }, "line"), "more");
  assert.equal(lit({ moreTool: "table" }, "table"), "recent");
  assert.equal(lit({ moreTool: "frame" }, "frame"), "frame", "a frame remembered from the old More menu is not shown twice");
  assert.equal(lit({ moreTool: "table" }, "image"), "more");
  assert.equal(lit({ pins: ["table"], moreTool: "image" }, "table"), "pin:table");
  assert.equal(lit({ pins: ["lasso"] }, "lasso"), "selection");
  assert.equal(activeDockSlotId(dockLayoutSlots(), null), null);
});

/* ------------------------------------------------------------------ line variants */

test("Line is a 4-variant slot: solid, dashed, dotted, connector", () => {
  const line = findSlot("line");
  assert.equal(isGroupedSlot(line), true);
  assert.deepEqual(line.tools.map((t) => t.id), ["line", "dashed-line", "dotted-line", "smart-line"]);
  assert.ok(line.tools.every((t) => t.kind === "tool" && t.tool === "line"));
  assert.equal(findChild("line").keyHint, "L");
  assert.equal(tooltipLabel(findChild("line")), "Line (L)");
});

test("every line variant records a COMPLETE style patch the per-tool preset memory accepts", () => {
  const expected = {
    line: { strokeStyle: "solid", lineGeometry: "straight" },
    "dashed-line": { strokeStyle: "dashed", lineGeometry: "straight" },
    "dotted-line": { strokeStyle: "dotted", lineGeometry: "straight" },
    "smart-line": { strokeStyle: "solid", lineGeometry: "elbow" },
  };
  for (const [id, want] of Object.entries(expected)) {
    const child = findChild(id);
    assert.deepEqual(child.record.targets, ["line"]);
    const kept = filterStyleForTool("line", child.record.patch);
    assert.equal(kept.strokeStyle, want.strokeStyle, id);
    assert.equal(kept.lineGeometry, want.lineGeometry, id);
    assert.equal(kept.startArrowhead, null, `${id}: a line never inherits an arrowhead`);
    assert.equal(kept.endArrowhead, null, `${id}: a line never inherits an arrowhead`);
  }
});

test("selecting a line / arrow variant is reflected on the slot icon", () => {
  assert.equal(variantChildIdForElement({ type: "line", strokeStyle: "solid" }), "line");
  assert.equal(variantChildIdForElement({ type: "line", strokeStyle: "dashed" }), "dashed-line");
  assert.equal(variantChildIdForElement({ type: "line", strokeStyle: "dotted" }), "dotted-line");
  assert.equal(variantChildIdForElement({ type: "line", strokeStyle: "dashed", customData: { sketchiziLineGeometry: "elbow" } }), "smart-line");
  assert.equal(variantChildIdForElement({ type: "arrow", strokeStyle: "solid" }), "arrow");
  assert.equal(variantChildIdForElement({ type: "arrow", strokeStyle: "dashed" }), "dashed-arrow");
  assert.equal(variantChildIdForElement({ type: "arrow", elbowed: true }), "elbow-arrow");
  assert.equal(variantChildIdForElement({ type: "arrow", roundness: { type: 2 } }), "curved-arrow");
  assert.equal(variantChildIdForElement({ type: "arrow", startArrowhead: "arrow" }), "double-arrow");
  assert.equal(variantChildIdForElement({ type: "rectangle" }), null);
  assert.equal(variantChildIdForElement(null), null);

  const memory = { ...defaultSlotMemory(), connectors: "curved-arrow", line: "dotted-line" };
  // A selected dashed arrow wins over the last-used variant...
  assert.equal(resolveActiveChild({ activeToolType: "selection", selectedType: "arrow", selectedVariantId: "dashed-arrow", slotMemory: memory }).id, "dashed-arrow");
  assert.equal(resolveActiveChild({ activeToolType: "selection", selectedType: "line", selectedVariantId: "smart-line", slotMemory: memory }).id, "smart-line");
  // ...but while a drawing tool is armed the remembered variant is what the next stroke will be.
  assert.equal(resolveActiveChild({ activeToolType: "arrow", selectedType: "arrow", selectedVariantId: "dashed-arrow", slotMemory: memory }).id, "curved-arrow");
  assert.equal(resolveActiveChild({ activeToolType: "line", slotMemory: memory }).id, "dotted-line");
  // A stale variant from another tool can never hijack the slot.
  assert.equal(resolveActiveChild({ activeToolType: "selection", selectedType: "line", selectedVariantId: "dashed-arrow", slotMemory: memory }).id, "dotted-line");
});

/* ------------------------------------------------------------------ lasso toggle */

test("V toggles Select <-> Lasso; every other tool is untouched", () => {
  assert.equal(resolveSelectToggle("select", "select"), "lasso");
  assert.equal(resolveSelectToggle("select", "lasso"), "select");
  assert.equal(resolveSelectToggle("select", "rectangle"), "select");
  assert.equal(resolveSelectToggle("select", null), "select");
  assert.equal(resolveSelectToggle("rectangle", "select"), "rectangle");
  assert.equal(tooltipLabel(findChild("lasso")), "Lasso Select (V again)");
  const dock = read("../src/components/app/PrimaryDock.jsx");
  assert.match(dock, /resolveSelectToggle\(definition\.toolId, shortcutRef\.current\.activeChildId\)/);
});

/* ------------------------------------------------------------------ shortcuts */

test("new sub-tools have unique chords, no conflicts, and live under their own slots", () => {
  const sub = (id) => SHORTCUT_DEFINITIONS.find((d) => d.scope === "sub" && d.toolId === id);
  assert.deepEqual(["smart-line", "dashed-line", "dotted-line"].map((id) => sub(id).key), ["3", "4", "5"]);
  for (const id of ["smart-line", "dashed-line", "dotted-line", "line"]) assert.equal(sub(id).slotId, "line");
  for (const id of ["markdown-box", "sticky-note", "code-block"]) assert.equal(sub(id).slotId, "blocks");
  assert.equal(sub("frame").slotId, "frame");
  assert.equal(sub("laser").slotId, "hand");
  assert.deepEqual(findShortcutConflicts(), { duplicates: [], reserved: [] });
  for (const child of ALL_CHILDREN.filter((c) => c.id !== "hand" && !TOOLS_WITHOUT_SHORTCUT.includes(c.id))) assert.ok(sub(child.id), `${child.id} needs a chord`);
  // Bare Shift+V stays Excalidraw's flip: no definition claims it.
  assert.ok(!SHORTCUT_DEFINITIONS.some((d) => d.key === "V" && d.modifiers.shift && !d.modifiers.alt));
});

/* ------------------------------------------------------------------ pinned favourites */

test("only flyout tools are pinnable; pins are unique, validated and capped", () => {
  assert.equal(isPinnable("dashed-arrow"), true);
  assert.equal(isPinnable("highlighter"), true);
  assert.equal(isPinnable("laser"), true);
  assert.equal(isPinnable("text"), false, "single-tool buttons are already one click away");
  assert.equal(isPinnable("table"), true, "everything in the More menu can be pinned");
  assert.equal(isPinnable("frame"), false, "it has its own button");
  assert.equal(isPinnable("nope"), false);
  assert.deepEqual(sanitizePins(["dashed-arrow", "dashed-arrow", "text", 7, null, "lasso"]), ["dashed-arrow", "lasso"]);
  assert.deepEqual(sanitizePins("nope"), []);

  let pins = [];
  for (const id of ["dashed-arrow", "lasso", "hexagon", "highlighter"]) {
    const result = togglePin(pins, id);
    assert.equal(result.pinned, true, id);
    pins = result.pins;
  }
  assert.equal(pins.length, MAX_PINNED);
  const over = togglePin(pins, "laser");
  assert.deepEqual({ pinned: over.pinned, reason: over.reason }, { pinned: false, reason: "limit" });
  assert.deepEqual(over.pins, pins);
  assert.equal(togglePin(pins, "text").reason, "invalid");
  const removed = togglePin(pins, "lasso");
  assert.deepEqual({ pinned: removed.pinned, reason: removed.reason }, { pinned: false, reason: null });
  assert.ok(!removed.pins.includes("lasso"));
});

test("pinned tools render as single-tool slots", () => {
  const slots = pinnedSlots(["dashed-arrow", "lasso"]);
  assert.deepEqual(slots.map((s) => s.id), ["pin:dashed-arrow", "pin:lasso"]);
  assert.ok(slots.every((s) => s.pinned && s.tools.length === 1 && !isGroupedSlot(s)));
});

/* ------------------------------------------------------------------ recent tools */

test("recent tools: newest first, unique, capped; the strip only shows tools that would cost a flyout trip", () => {
  let recents = [];
  for (const id of ["dashed-arrow", "hexagon", "dashed-arrow", "text", "lasso", "bogus", "highlighter", "laser"]) recents = pushRecent(recents, id);
  assert.deepEqual(recents, ["laser", "highlighter", "lasso", "text", "dashed-arrow", "hexagon"]);

  const shown = visibleRecents({ recents, pins: ["lasso"], slotMemory: { ...defaultSlotMemory(), freehand: "highlighter" }, activeChildId: "laser" });
  // laser = active, highlighter = slot face, lasso = pinned, text = single slot -> left: dashed-arrow, hexagon.
  assert.deepEqual(shown.map((c) => c.id), ["dashed-arrow", "hexagon"]);
  assert.equal(visibleRecents({ recents, limit: 1 }).length, 1);
  assert.equal(visibleRecents({ recents: [] }).length, 0);
  assert.ok(visibleRecents({ recents: ["a", "b", "c", "d", "e"].map(() => "dashed-arrow") }).length <= 3);
});

/* ------------------------------------------------------------------ persistence */

test("dock preferences round-trip, validate against the live slots, and survive corrupt storage", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadDockPreferences(storage), { slotMemory: defaultSlotMemory(), pins: [], recents: [], moreTool: null, folded: false });

  const prefs = { slotMemory: { ...defaultSlotMemory(), connectors: "dashed-arrow", line: "smart-line" }, pins: ["lasso", "text", "hexagon"], recents: ["lasso", "hexagon"], moreTool: "sticky-note", folded: true };
  assert.equal(saveDockPreferences(prefs, storage), true);
  const loaded = loadDockPreferences(storage);
  assert.equal(loaded.slotMemory.connectors, "dashed-arrow");
  assert.equal(loaded.slotMemory.line, "smart-line");
  assert.deepEqual(loaded.pins, ["lasso", "hexagon"], "unpinnable ids are dropped");
  assert.deepEqual(loaded.recents, ["lasso", "hexagon"]);
  assert.deepEqual([loaded.moreTool, loaded.folded], ["sticky-note", true]);
  // Preferences saved before the More menu existed still load, with the dock open.
  storage.data[DOCK_PREFERENCES_KEY] = JSON.stringify({ slotMemory: { shapes: "ellipse" }, pins: ["lasso"], recents: [] });
  const older = loadDockPreferences(storage);
  assert.deepEqual([older.slotMemory.shapes, older.pins, older.moreTool, older.folded], ["ellipse", ["lasso"], null, false]);

  // A child remembered under the wrong slot, an unknown slot, and junk are all ignored.
  const memory = sanitizeSlotMemory({ connectors: "dashed-line", line: "dotted-line", ghost: "x", shapes: 4 });
  assert.equal(memory.connectors, "arrow");
  assert.equal(memory.line, "dotted-line");
  assert.equal(memory.shapes, "rectangle");
  assert.equal("ghost" in memory, false);

  storage.data[DOCK_PREFERENCES_KEY] = "{not json";
  assert.deepEqual(loadDockPreferences(storage), { slotMemory: defaultSlotMemory(), pins: [], recents: [], moreTool: null, folded: false });
  assert.deepEqual(loadDockPreferences(null), { slotMemory: defaultSlotMemory(), pins: [], recents: [], moreTool: null, folded: false });
  assert.equal(saveDockPreferences(prefs, null), false);
  assert.equal(saveDockPreferences(prefs, { setItem() { throw new Error("quota"); } }), false);
});

/* ------------------------------------------------------------------ wiring */

test("PrimaryDock wires persistence, pinning (context menu + long press) and variant icons; there is no recent-tools strip", () => {
  const dock = read("../src/components/app/PrimaryDock.jsx");
  assert.match(dock, /loadDockPreferences\(\)/);
  assert.match(dock, /saveDockPreferences\(\{ slotMemory, pins, recents: \[\], moreTool, folded: !expanded \}\)/);
  assert.match(dock, /onContextMenu=\{\(event\) => \{ event\.preventDefault\(\); togglePinChild\(child\); \}\}/);
  assert.match(dock, /onContextMenu=\{slot\.pinned \?/);
  assert.match(dock, /LONG_PRESS_PIN_MS/);
  assert.match(dock, /longPressedIdRef\.current === child\.id/);
  assert.doesNotMatch(dock, /sketchizi-tool-sidebar-recents/, "the recent-tools strip was removed from the dock");
  assert.match(dock, /selectedVariantId/);
  assert.match(dock, /role="status"/);
  assert.doesNotMatch(dock, /pushRecent|visibleRecents/);
  const css = read("../src/styles/drawing-dock.css");
  for (const selector of [".sketchizi-tool-sidebar-pin-note", ".sketchizi-tool-sidebar-button.is-pinned"]) {
    assert.ok(css.includes(selector), `${selector} is styled`);
  }
});

test("Todo List lives in the bottom-right HUD next to Map and opens the Todo tab", () => {
  const hud = read("../src/components/app/ZenHud.jsx");
  assert.match(hud, /onOpenTodo/);
  assert.match(hud, /aria-label="Todo List"/);
  assert.ok(hud.indexOf("sk-todo-pill") < hud.indexOf("<MapDock"), "Todo pill sits left of the Map pill");
  assert.match(hud, /!isZenMode && onOpenTodo/);
  assert.match(read("../src/App.jsx"), /onOpenTodo=\{(?:isThinkingTabActive(?: \|\| activeMarkdownTab)?(?: \|\| isNetworkTabActive)? \? null : )?openTodoTab\}/); // no Todo pill on Thinking Board / Markdown tabs
});
