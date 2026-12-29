import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeStampColors } from "../src/features/canvas/stampColors.js";
import { STAMP_FILL, STAMP_KINDS, buildStampSkeleton, stampColorPatch, stampFillOf, stampSvg, nextStampNumber, stampKindOfTool, stampToolId } from "../src/features/canvas/stamps.js";
import { dockToolIdOf, styleToolTypeOf } from "../src/features/canvas/presetShapes.js";
import { ALL_CHILDREN, DOCK_SLOTS, armedIdOfChild, defaultSlotMemory, resolveActiveChild } from "../src/components/app/primaryDockModel.js";
import { MAX_COLUMNS, MAX_ROWS, deleteColumn, deleteRow, hitTestTable, insertColumn, insertRow, normalizeRows, parseCells, pasteCells, tableToText } from "../src/features/canvas/table/tableModel.js";
import { measureTable, wrapCell } from "../src/features/canvas/table/tableLayout.js";
import { COMMENT_KEY, anchorAt, commentElement, commentThreads, isCommentElement, timeAgo, withoutComments } from "../src/features/comments/commentModel.js";
import { buildDiagramContext } from "../src/features/ai/diagramContextBuilder.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

/* ------------------------------------------------------------------ stamps */

test("every stamp has a dock tool that arms it", () => {
  for (const kind of STAMP_KINDS) {
    const armed = { type: "custom", customType: stampToolId(kind) };
    const child = ALL_CHILDREN.find((item) => item.stamp === kind);
    assert.equal(stampKindOfTool(armed), kind);
    assert.equal(armedIdOfChild(child), dockToolIdOf(armed));
    assert.equal(resolveActiveChild({ activeToolType: dockToolIdOf(armed), slotMemory: defaultSlotMemory() }).id, child.id);
    assert.equal(styleToolTypeOf(armed), "custom", "a stamp keeps its own colors");
  }
  assert.equal(stampKindOfTool({ type: "custom", customType: "sketchizi-shape-cloud" }), null);
});

test("a stamp is centred on the click", () => {
  for (const kind of ["check", "cross", "question", "number"]) {
    const [disc] = buildStampSkeleton(kind, { cx: 100, cy: 50 });
    assert.deepEqual([disc.x + disc.width / 2, disc.y + disc.height / 2], [100, 50], kind);
  }
  const [star] = buildStampSkeleton("star", { cx: 100, cy: 50 });
  assert.ok(Math.abs(star.x - 100) < 1);
});

test("numbered dots count on from the highest number left", () => {
  const dot = (text, extra = {}) => ({ type: "text", text, customData: { sketchiziStamp: "number" }, ...extra });
  assert.equal(nextStampNumber([]), 1);
  assert.equal(nextStampNumber([dot("1"), dot("4"), dot("9", { isDeleted: true }), { type: "text", text: "70" }]), 5);
  assert.equal(buildStampSkeleton("number", { number: 12 })[1].text, "12");
});

test("the menu, the pointer and the canvas show the same stamp", () => {
  for (const kind of STAMP_KINDS) {
    assert.equal(buildStampSkeleton(kind)[0].backgroundColor, STAMP_FILL[kind]);
    assert.ok(stampSvg(kind).includes(STAMP_FILL[kind]) && !/NaN|undefined/.test(stampSvg(kind)));
  }
  const question = buildStampSkeleton("question", { cx: 0, cy: 0 });
  assert.deepEqual(question.map((part) => part.type), ["rectangle", "line", "ellipse"], "drawn, so it is as bold as the check");
});

test("a stamp takes another color as a whole, and what is written on it stays readable", () => {
  for (const kind of STAMP_KINDS) {
    for (const [fill, ink] of [["#1e1e1e", "#ffffff"], ["#ffe066", "#1e1e1e"]]) {
      const wanted = buildStampSkeleton(kind, { fill }).map((part) => [part.strokeColor, part.backgroundColor]);
      const recolored = buildStampSkeleton(kind).map((part) => ({ ...part, ...stampColorPatch(part, fill) }));
      assert.deepEqual(recolored.map((part) => [part.strokeColor, part.backgroundColor]), wanted, kind);
      assert.deepEqual(recolored.map(stampFillOf).filter(Boolean), [fill], kind);
      if (kind !== "star") assert.ok(recolored.slice(1).every((part) => part.strokeColor === ink), kind);
    }
  }
  // Round stamps from before are recolored too.
  const old = { type: "ellipse", backgroundColor: "#7048e8", customData: { sketchiziStamp: "question" } };
  assert.deepEqual(stampColorPatch(old, "#e03131"), { strokeColor: "#e03131", backgroundColor: "#e03131" });
  assert.equal(stampFillOf({ type: "ellipse", backgroundColor: "#7048e8" }), null, "not a stamp");
});

test("damaged stamp colors fall back to the usual ones", () => {
  assert.deepEqual(sanitizeStampColors(null), STAMP_FILL);
  assert.deepEqual(sanitizeStampColors({ star: "red", number: "#ABCDEF", other: "#000000" }), { ...STAMP_FILL, number: "#abcdef" });
});

/* ------------------------------------------------------------------ table */

test("rows and columns can be added and removed, down to one cell", () => {
  const rows = [["a", "b"], ["c", "d"]];
  assert.deepEqual(insertRow(rows, 1), [["a", "b"], ["", ""], ["c", "d"]]);
  assert.deepEqual(insertColumn(rows, 2), [["a", "b", ""], ["c", "d", ""]]);
  assert.deepEqual(deleteRow(rows, 0), [["c", "d"]]);
  assert.deepEqual(deleteColumn(rows, 0), [["b"], ["d"]]);
  assert.deepEqual(deleteRow([["x"]], 0), [["x"]]);
  assert.deepEqual(deleteColumn([["x"]], 0), [["x"]]);
});

test("cells copied from a spreadsheet fill the table and grow it", () => {
  assert.equal(parseCells("just text\nsecond line"), null);
  assert.deepEqual(parseCells("a\tb\r\nc\td\r\n"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(parseCells('"two\nlines ""x"""\tb'), [['two\nlines "x"', "b"]]);
  assert.deepEqual(pasteCells([["1", "2"], ["3", "4"]], 1, 1, [["x", "y"], ["z", ""]]), [["1", "2", ""], ["3", "x", "y"], ["", "z", ""]]);
});

test("damaged or huge table data is still a table", () => {
  assert.deepEqual(normalizeRows(null), [[""]]);
  assert.deepEqual(normalizeRows([["a"], null, ["b", 2]]), [["a", ""], ["", ""], ["b", "2"]]);
  const big = normalizeRows(Array.from({ length: 500 }, () => Array(90).fill("x")));
  assert.deepEqual([big.length, big[0].length], [MAX_ROWS, MAX_COLUMNS]);
});

test("columns fit their text up to a limit, then the text wraps and the row grows", () => {
  const measure = (text) => text.length * 8;
  assert.deepEqual(wrapCell("one two three", 60, measure), ["one two", "three"]);
  assert.deepEqual(wrapCell("abcdefghij", 40, measure), ["abcde", "fghij"]);
  assert.deepEqual(wrapCell("a\n\nb", 40, measure), ["a", "", "b"]);
  const layout = measureTable({ rows: [["Name", "Note"], ["x", "word ".repeat(30)]], header: true }, measure);
  assert.deepEqual(layout.columns, [104, 300]);
  assert.ok(layout.heights[1] > layout.heights[0]);
  assert.equal(layout.width, 404);
});

test("AI Ask reads a table as text and never sees comments", () => {
  const table = { id: "t", type: "image", x: 0, y: 0, width: 10, height: 10, customData: { sketchiziTable: { rows: [["Plan", "Price"], ["Pro", "9"]] } } };
  assert.equal(hitTestTable([table], { x: 5, y: 5 }), table);
  assert.equal(tableToText(table.customData.sketchiziTable), "Plan | Price\nPro | 9");
  const sent = JSON.stringify(buildDiagramContext([table, commentElement({ x: 0, y: 0, text: "private remark", author: "A" })]));
  assert.match(sent, /Pro \| 9/);
  assert.doesNotMatch(sent, /private remark/);
});

/* ------------------------------------------------------------------ comments */

test("a comment is an invisible locked element, so it saves and syncs but cannot be drawn over or picked", () => {
  const element = commentElement({ x: 5, y: 6, root: true, text: "  hi  ", author: "Ana" });
  assert.deepEqual([element.opacity, element.locked, element.type], [0, true, "freedraw"]);
  assert.equal(element.customData[COMMENT_KEY].text, "hi");
  const box = { id: "b", type: "rectangle" };
  assert.deepEqual(withoutComments([box, element]), [box]);
  assert.match(read("../src/features/export/sceneExport.js"), /exportSceneToSvg\(request\) \{\s*const options = \{ \.\.\.request, elements: withoutComments/);
  assert.match(read("../src/features/export/sceneExport.js"), /drawPng\(request\) \{\s*const options = \{ \.\.\.request, elements: withoutComments/);
});

test("answers are elements of their own, so two people can answer at once", () => {
  const root = commentElement({ x: 1, y: 2, threadId: "t1", root: true, text: "Why?", at: 10 });
  const second = commentElement({ x: 1, y: 2, threadId: "t1", text: "B", at: 30 });
  const first = commentElement({ x: 1, y: 2, threadId: "t1", text: "A", at: 20 });
  const [thread, ...rest] = commentThreads([second, root, first, commentElement({ x: 0, y: 0, threadId: "gone", text: "orphan" })]);
  assert.deepEqual(thread.messages.map((message) => message.text), ["Why?", "A", "B"]);
  assert.equal(rest.length, 0, "an answer without its thread is not shown");
  assert.deepEqual(commentThreads([{ ...root, isDeleted: true }, first]), []);
});

test("a pin follows the thing it was put on, and stays put when that is deleted", () => {
  const box = { id: "b", type: "rectangle", x: 100, y: 100, width: 200, height: 100 };
  const anchor = anchorAt([box], { x: 150, y: 150 });
  assert.deepEqual(anchor, { id: "b", rx: 0.25, ry: 0.5 });
  const pin = commentElement({ x: 150, y: 150, root: true, text: "x", anchor });
  const at = (target) => { const [{ x, y }] = commentThreads([target, pin]); return [x, y]; };
  assert.deepEqual(at({ ...box, x: 300, width: 400 }), [400, 150]);
  assert.deepEqual(at({ ...box, x: 300, isDeleted: true }), [150, 150]);
  assert.equal(anchorAt([box, pin], { x: 0, y: 0 }), null);
  assert.ok(!isCommentElement(box));
});

test("comment times read naturally", () => {
  assert.equal(timeAgo(0, 30_000), "just now");
  assert.equal(timeAgo(0, 5 * 60_000), "5 min ago");
  assert.equal(timeAgo(0, 3 * 3600_000), "3 h ago");
});

test("the Shapes menu shows icons only; the names stay as tooltips and for screen readers", () => {
  const dock = read("../src/components/app/PrimaryDock.jsx");
  assert.deepEqual(DOCK_SLOTS.filter((slot) => slot.iconGrid).map((slot) => slot.id), ["shapes"]);
  assert.match(dock, /\{!openSlot\.iconGrid && <span className="sketchizi-tool-sidebar-name">/);
  assert.match(dock, /aria-label=\{child\.label\}\s*title=\{tooltipLabelWithShortcuts\(child, platform\)\}/);
});

test("the docks and the size labels stay under every open dialog", () => {
  const css = read("../src/styles/drawing-dock.css");
  const open = ':root:has([aria-modal="true"]:not(.color-picker-container, .FontPicker__container))';
  assert.ok(css.includes(`${open} { --sk-dock-layer: 30; }`));
  assert.ok(css.includes(`${open} :is(.sketchizi-tool-sidebar, .ob-view-bar) { z-index: 30 !important; }`));
  assert.match(read("../src/components/app/SketchiziCanvas.jsx"), /dock\.style\.setProperty\("z-index", "var\(--sk-dock-layer, 10030\)", "important"\)/);
  assert.ok(css.includes(`${open} .sk-shape-measurements { visibility: hidden; }`));
  assert.ok(read("../src/styles/compact-hud.css").includes(`${open} .app.canvas-first-header.sk-compact-hud .desktop-app-workspace-trigger { z-index: 30 !important; }`));
});
