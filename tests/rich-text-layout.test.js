import test from "node:test";
import assert from "node:assert/strict";
import { hitCheckbox, layoutRich, needsRichPaint } from "../src/features/canvas/richText/layout.js";
import { elementWithBadge, elementWithChars, blankChars, toggleFlag, toggleChecklistItem, textOf, charsFor } from "../src/features/canvas/richText/charModel.js";

const m = (s) => s.length * 10;
const el = (text, extra = {}) => ({ id: "t", type: "text", text, originalText: text, x: 100, y: 50, width: 200, height: 50, fontSize: 20, lineHeight: 1.25, fontFamily: 5, textAlign: "left", strokeColor: "#1e1e1e", angle: 0, ...extra });

test("needsRichPaint: plain text no, runs / badge / heading weight / checklist lines yes", () => {
  assert.equal(needsRichPaint(el("plain")), false);
  assert.equal(needsRichPaint(elementWithBadge(el("x"), "#10b981")), true);
  assert.equal(needsRichPaint(el("x", { customData: { fontWeight: 700 } })), true);
  assert.equal(needsRichPaint(el("a\n☐ b")), true);
  assert.equal(needsRichPaint(elementWithChars(el("ab"), toggleFlag(blankChars(2), 0, 1, "bold").chars)), true);
});

test("segments split where attrs change and x advances by exact prefix measurement", () => {
  const e = elementWithChars(el("ab cd"), toggleFlag(blankChars(5), 3, 5, "bold").chars);
  const { lines } = layoutRich(e, m);
  assert.deepEqual(lines[0].segments.map((s) => [s.text, s.x, s.width, !!s.attrs.bold]), [["ab ", 0, 30, false], ["cd", 30, 20, true]]);
});

test("wrapped text maps back to original runs (a break replaces one space)", () => {
  const e = elementWithChars(el("aa bb", { text: "aa\nbb" }), toggleFlag(blankChars(5), 3, 5, "strike").chars);
  const { lines } = layoutRich(e, m);
  assert.equal(lines.length, 2);
  assert.equal(lines[1].segments[0].attrs.strike, true);
  assert.equal(lines[0].segments[0].attrs.strike, undefined);
});

test("a stale / unrelated wrapped text yields no layout instead of garbage", () => {
  assert.equal(layoutRich(el("hello", { text: "totally different" }), m), null);
});

test("center / right alignment offsets and block kind per line", () => {
  const e = el("ab", { textAlign: "right", width: 100 });
  assert.equal(layoutRich(e, m).lines[0].offsetX, 80);
});

test("checkbox: position, done state, and hit testing in scene space (incl. rotation and slop)", () => {
  let e = el("☐ buy\n☐ eat");
  const layout = layoutRich(e, m);
  assert.deepEqual([layout.lines[0].checkbox.x, layout.lines[0].checkbox.width, layout.lines[0].checkbox.done], [0, 10, false]);
  const lineH = 25;
  assert.deepEqual(hitCheckbox(e, m, 105, 50 + 5), { elementId: "t", originalLine: 0 });
  assert.deepEqual(hitCheckbox(e, m, 105, 50 + lineH + 5), { elementId: "t", originalLine: 1 });
  assert.equal(hitCheckbox(e, m, 140, 55), null, "clicking the text is not a toggle");
  const t = toggleChecklistItem(textOf(e), charsFor(e), 1);
  e = elementWithChars(e, t.chars);
  assert.equal(layoutRich(e, m).lines[1].checkbox.done, true);
  // 90deg rotation about the center (115, 62.5): the marker's local offset (-10, 0) from the center lands at (0, -10).
  const rot = el("☐ a", { angle: Math.PI / 2, width: 30, height: 25 });
  assert.deepEqual(hitCheckbox(rot, m, 115, 52.5), { elementId: "t", originalLine: 0 });
  assert.equal(hitCheckbox(rot, m, 105, 62.5), null, "the unrotated marker position is no longer a hit");
});
