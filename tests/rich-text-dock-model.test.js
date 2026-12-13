import test from "node:test";
import assert from "node:assert/strict";
import {
  DOCK_FONTS, DOCK_LINE_HEIGHTS, TYPOGRAPHY_PRESETS, activePreset, applyDockFont, applyListType, applyListTypeToText,
  applyTypographyPreset, listTypeOf, nearestDockLineHeight, toggleBadgeFill,
} from "../src/features/canvas/richText/textDockModel.js";
import { wrapTextToWidth } from "../src/features/canvas/richText/wrapText.js";
import { blankChars, getBadge, toggleFlag, getRichRuns } from "../src/features/canvas/richText/charModel.js";

const el = (text, extra = {}) => ({ id: "t", type: "text", text, originalText: text, x: 0, y: 0, width: 100, height: 25, fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left", strokeColor: "#1e1e1e", ...extra });
const measure = ({ text, fontSize, lineHeight }) => { const lines = text.split("\n"); return { width: Math.max(...lines.map((l) => l.length)) * 10, height: lines.length * fontSize * lineHeight }; };

test("the four semantic presets match the spec sizes", () => {
  assert.deepEqual(TYPOGRAPHY_PRESETS.map((p) => [p.label, p.fontSize]), [["Title", 28], ["Heading", 20], ["Body", 15], ["Mono Note", 13]]);
  assert.deepEqual(DOCK_FONTS.map((f) => f.label), ["Kalam", "Excalifont", "Comic Shanns", "JetBrains Mono", "Handwritten"]);
  assert.deepEqual(DOCK_LINE_HEIGHTS, [1.2, 1.5, 1.8]);
  assert.equal(nearestDockLineHeight(1.25), 1.2);
  assert.equal(nearestDockLineHeight(1.6), 1.5);
  assert.equal(nearestDockLineHeight(undefined), 1.2);
});

test("Title / Heading set size + bold weight + heading level; Body clears them; Mono Note switches the face", () => {
  const title = applyTypographyPreset(el("Hi"), "title", { measure });
  assert.equal(title.fontSize, 28);
  assert.deepEqual(title.customData, { fontWeight: 700, markdownHeading: 1 });
  assert.equal(activePreset(title).id, "title");
  const body = applyTypographyPreset(title, "body", { measure });
  assert.equal(body.fontSize, 15);
  assert.equal(body.customData, undefined);
  const mono = applyTypographyPreset(body, "mono-note", { measure });
  assert.deepEqual([mono.fontSize, mono.fontFamily], [13, 21]);
  assert.equal(activePreset(mono).id, "mono-note");
  const plain = el("x");
  assert.equal(applyTypographyPreset(plain, "nope"), plain, "unknown preset is a no-op");
});

test("fonts map to Excalidraw ids (Handwritten is Virgil, JetBrains Mono is the host font)", () => {
  assert.deepEqual(DOCK_FONTS.map((f) => [f.id, f.fontFamily]), [["kalam", 4], ["excalifont", 5], ["comic-shanns", 8], ["mono", 21], ["handwritten", 1]]);
  assert.equal(applyDockFont(el("x"), "kalam", { measure }).fontFamily, 4);
  assert.equal(applyDockFont(el("x"), "mono", { measure }).fontFamily, 21);
  assert.equal(applyDockFont(el("x", { fontFamily: 21 }), "handwritten", { measure }).fontFamily, 1);
  assert.equal(applyDockFont(el("x"), "nope", { measure }).fontFamily, 5, "unknown font is a no-op");
});

test("badge: set, replace, and clicking the active color again removes it", () => {
  let e = toggleBadgeFill(el("x"), "#34d399");
  assert.deepEqual(getBadge(e), { color: "#34d399" });
  e = toggleBadgeFill(e, "#0ea5e9");
  assert.deepEqual(getBadge(e), { color: "#0ea5e9" });
  assert.equal(getBadge(toggleBadgeFill(e, "#0EA5E9")), null);
});

test("list type: bullets / checklist replace old markers and keep per-char formatting; none strips them", () => {
  const text = "one\n2․ two\n\nthree";
  const chars = toggleFlag(blankChars(text.length), 0, 3, "bold").chars;
  const bullets = applyListTypeToText(text, chars, "bullets");
  assert.equal(bullets.text, "● one\n● two\n\n● three");
  assert.equal(bullets.chars[2].bold, true, "'one' is still bold after the marker was inserted");
  assert.equal(bullets.chars[0].bold, undefined);
  const check = applyListTypeToText(bullets.text, bullets.chars, "checklist");
  assert.equal(check.text, "☐ one\n☐ two\n\n☐ three");
  assert.equal(applyListTypeToText(check.text, check.chars, "none").text, "one\ntwo\n\nthree");
  assert.equal(applyListTypeToText("● a", blankChars(3), "bullets"), null, "already that type");
});

test("list type on a range only touches the lines in that range", () => {
  const text = "a\nb\nc";
  const out = applyListTypeToText(text, blankChars(5), "bullets", 2, 3);
  assert.equal(out.text, "a\n● b\nc");
});

test("applyListType updates text, originalText, width and runs together", () => {
  const e = applyListType(el("ab\ncd"), "checklist", { measure });
  assert.equal(e.originalText, "☐ ab\n☐ cd");
  assert.equal(e.text, e.originalText);
  assert.equal(e.width, 40);
  assert.equal(listTypeOf(e.originalText), "checklist");
  assert.equal(applyListType(e, "checklist", { measure }), e);
  const bold = { ...el("ab"), customData: { richRuns: [{ text: "ab", bold: true }] } };
  const withBullet = applyListType(bold, "bullets", { measure });
  assert.deepEqual(getRichRuns(withBullet), [{ text: "● " }, { text: "ab", bold: true }]);
});

test("wrapTextToWidth only swaps break-spaces for newlines or splits long words", () => {
  const m = (s) => s.length * 10;
  assert.equal(wrapTextToWidth("aaa bbb ccc", 70, m), "aaa bbb\nccc");
  assert.equal(wrapTextToWidth("one\ntwo three", 40, m), "one\ntwo\nthree".replace("two\nthree", "two\nthree"));
  assert.equal(wrapTextToWidth("abcdefghij", 40, m), "abcd\nefgh\nij");
  assert.equal(wrapTextToWidth("short", 500, m), "short");
});
