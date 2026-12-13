import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY, applyEdits, attrs, blankChars, charsFor, charsToRuns, checklistItems, clearInline, colorState,
  elementWithBadge, elementWithChars, flagState, getBadge, getRichRuns, inheritAttrs, normalizeColor,
  rebaseChars, runsToChars, setBlock, setColor, toggleChecklistItem, toggleFlag,
} from "../src/features/canvas/richText/charModel.js";

const el = (text, extra = {}) => ({ id: "t", type: "text", text, originalText: text, strokeColor: "#1e1e1e", ...extra });
const shape = (runs) => runs.map((r) => { const { text, ...rest } = r; return [text, rest]; });

test("normalizeColor accepts hex and rgb and rejects junk (colors reach CSS)", () => {
  assert.equal(normalizeColor("#F0A"), "#ff00aa");
  assert.equal(normalizeColor("rgb(16, 185, 129)"), "#10b981");
  assert.equal(normalizeColor("red; background:url(x)"), "");
  assert.equal(normalizeColor(null), "");
});

test("attrs are canonical and shared, unknown keys and values are dropped", () => {
  assert.equal(attrs({ bold: true, color: "#FFF" }), attrs({ color: "#ffffff", bold: 1, nonsense: 5 }));
  assert.equal(attrs({ block: "weird" }), EMPTY);
  assert.equal(attrs(null), EMPTY);
});

test("runs <-> chars round trip and compact; color equal to the base color is dropped", () => {
  const text = "ab cd";
  let chars = blankChars(text.length);
  chars = toggleFlag(chars, 3, 5, "bold").chars;
  chars = setColor(chars, 0, 2, "#10b981");
  assert.deepEqual(shape(charsToRuns(text, chars, "#1e1e1e")), [["ab", { color: "#10b981" }], [" ", {}], ["cd", { bold: true }]]);
  // recoloring back to the base color leaves no override behind
  chars = setColor(chars, 0, 2, "#1E1E1E");
  assert.deepEqual(shape(charsToRuns(text, chars, "#1e1e1e")), [["ab ", {}], ["cd", { bold: true }]]);
  const back = runsToChars(charsToRuns(text, chars, "#1e1e1e"), text.length);
  assert.deepEqual(back.map((a) => a.bold || false), [false, false, false, true, true]);
});

test("stale runs (length mismatch) are ignored instead of corrupting the text", () => {
  const e = el("hello", { customData: { richRuns: [{ text: "hi", bold: true }] } });
  assert.equal(runsToChars(getRichRuns(e), 5), null);
  assert.deepEqual(charsFor(e), blankChars(5));
});

test("elementWithChars stores runs, drops the key when nothing is formatted, keeps unrelated customData", () => {
  const e = el("abc", { customData: { markdownHeading: 1 } });
  const bold = elementWithChars(e, toggleFlag(blankChars(3), 0, 3, "bold").chars);
  assert.deepEqual(bold.customData, { markdownHeading: 1, richRuns: [{ text: "abc", bold: true }] });
  const plain = elementWithChars(bold, blankChars(3));
  assert.deepEqual(plain.customData, { markdownHeading: 1 });
  assert.equal(elementWithChars(el("abc"), blankChars(3)).customData, undefined);
});

test("badge fill is stored beside the runs and cleared with null", () => {
  const e = elementWithBadge(el("x"), "#34D399");
  assert.deepEqual(getBadge(e), { color: "#34d399" });
  assert.equal(elementWithBadge(e, null).customData, undefined);
  assert.equal(getBadge(el("x")), null);
});

test("flag toggling: partial -> on, all -> off; state is none / mixed / all", () => {
  let chars = blankChars(6);
  assert.equal(flagState(chars, 1, 4, "strike"), "none");
  chars = toggleFlag(chars, 1, 3, "strike").chars;
  assert.equal(flagState(chars, 1, 4, "strike"), "mixed");
  const widened = toggleFlag(chars, 1, 4, "strike");
  assert.equal(widened.on, true, "mixed selection turns the flag on for everything");
  assert.equal(flagState(widened.chars, 1, 4, "strike"), "all");
  const off = toggleFlag(widened.chars, 1, 4, "strike");
  assert.equal(off.on, false);
  assert.equal(flagState(off.chars, 0, 6, "strike"), "none");
});

test("colorState: caret color is the char before it, ranges report one color or null (mixed)", () => {
  let chars = setColor(blankChars(5), 2, 5, "#e05252");
  assert.equal(colorState(chars, 0, 0, "#1e1e1e"), "#1e1e1e");
  assert.equal(colorState(chars, 4, 4, "#1e1e1e"), "#e05252");
  assert.equal(colorState(chars, 2, 5, "#1e1e1e"), "#e05252");
  assert.equal(colorState(chars, 1, 4, "#1e1e1e"), null);
});

test("clearInline removes color/bold/strike/code but keeps line blocks and ticked checkboxes", () => {
  const text = "☐ a\nb";
  let chars = blankChars(text.length);
  chars = setBlock(chars, text, 4, 5, "callout");
  chars = toggleFlag(chars, 0, text.length, "bold").chars;
  chars = toggleFlag(chars, 0, 1, "done").chars;
  const cleared = clearInline(chars, 0, text.length);
  assert.equal(cleared[0].done, true);
  assert.equal(cleared[0].bold, undefined);
  assert.equal(cleared[4].block, "callout");
});

test("setBlock marks every character of the touched lines, newline included", () => {
  const text = "one\ntwo\nthree";
  const chars = setBlock(blankChars(text.length), text, 5, 5, "code");
  const marked = chars.map((a) => (a.block ? "#" : "."));
  assert.equal(marked.join(""), "....####.....", "only 'two\\n' (offsets 4..7)");
  assert.equal(setBlock(chars, text, 5, 5, null).every((a) => !a.block), true);
  const two = setBlock(blankChars(text.length), text, 1, 6, "callout");
  assert.equal(two.map((a) => (a.block ? "#" : ".")).join(""), "########.....", "a range touching two lines marks both");
});

/* -------------------------------------------------------- applyEdits */

test("applyEdits keeps attrs of untouched chars and gives inserted chars the supplied attrs", () => {
  const text = "ab cd";
  const chars = toggleFlag(blankChars(5), 3, 5, "bold").chars;
  const out = applyEdits(text, chars, [{ start: 0, end: 2, text: "XYZ", attrs: { color: "#10b981" } }]);
  assert.equal(out.text, "XYZ cd");
  assert.deepEqual(out.chars.map((a) => (a.color ? "c" : a.bold ? "b" : "-")).join(""), "ccc-bb");
});

/* -------------------------------------------------------- rebase / inheritance */

const typed = (oldText, oldChars, newText, caret, pending) => rebaseChars(oldText, oldChars, newText, { caret, pending });
const sig = (chars) => chars.map((a) => `${a.bold ? "B" : ""}${a.code ? "C" : ""}${a.strike ? "S" : ""}${a.block ? a.block[0] : ""}` || "-").map((s) => s || "-").join(",");

test("typing at the end of bold continues bold; typing before bold does not (caret disambiguates repeated chars)", () => {
  const bold = toggleFlag(blankChars(1), 0, 1, "bold").chars; // "a" bold
  assert.equal(sig(typed("a", bold, "aa", 2)), "B,B", "after: continues");
  assert.equal(sig(typed("a", bold, "aa", 1)), "-,B", "before the bold 'a': plain, even though the text is identical");
});

test("code does NOT continue past its right edge, but does inside the span", () => {
  const chars = toggleFlag(blankChars(4), 1, 3, "code").chars; // a[bc]d
  assert.equal(sig(typed("abcd", chars, "abcxd", 4)), "-,C,C,-,-", "right edge: plain");
  assert.equal(sig(typed("abcd", chars, "abxcd", 3)), "-,C,-,C,-".replace("-,C,-,C,-", "-,C,C,C,-"), "inside: continues");
});

test("pending marks override inheritance (exit bold after a conversion, or start bold with a caret)", () => {
  const bold = toggleFlag(blankChars(1), 0, 1, "bold").chars;
  assert.equal(sig(typed("a", bold, "ab", 2, { bold: false })), "B,-", "explicit exit");
  assert.equal(sig(typed("a", blankChars(1), "ab", 2, { bold: true })), "-,B", "explicit start");
});

test("deleting characters just removes their attrs", () => {
  const chars = toggleFlag(blankChars(5), 2, 4, "strike").chars;
  assert.equal(sig(typed("abcde", chars, "abde", 2)), "-,-,S,-");
  assert.equal(sig(typed("abcde", chars, "abcd", 4)), "-,-,S,S", "backspace at end");
});

test("a replaced selection takes the attrs of the context, not of the removed text", () => {
  const chars = toggleFlag(blankChars(5), 1, 4, "bold").chars; // a[bcd]e
  assert.equal(sig(typed("abcde", chars, "aXe", 2)), "-,-,-", "prev 'a' is plain");
});

test("Enter inside a code block continues the block on the new line; typing at a plain line start does not", () => {
  const text = "ab";
  const chars = setBlock(blankChars(2), text, 0, 2, "code");
  const afterEnter = typed(text, chars, "ab\n", 3);
  assert.equal(sig(afterEnter), "c,c,c");
  const afterTyping = typed("ab\n", afterEnter, "ab\nx", 4);
  assert.equal(sig(afterTyping), "c,c,c,c", "the new line keeps the block");
  // start of a plain line that follows a block line
  const mixed = setBlock(blankChars(4), "ab\ncd", 0, 2, "code").slice(0, 5);
  const plainLine = typed("ab\ncd", setBlock(blankChars(5), "ab\ncd", 0, 2, "code"), "ab\nxcd", 4);
  assert.equal(sig(plainLine), "c,c,c,-,-,-");
  void mixed;
});

test("inheritAttrs never copies the 'done' flag", () => {
  const done = attrs({ done: true });
  const out = inheritAttrs({ prev: done, next: undefined, prevChar: "☐", nextChar: undefined });
  assert.equal(out.done, undefined);
});

/* -------------------------------------------------------- checklist */

test("checklistItems finds ☐/☑ markers (indented too); toggling is a pure attr flip that keeps widths", () => {
  const text = "☐ a\n  ☐ b\nplain\n☑ c";
  const chars = blankChars(text.length);
  const items = checklistItems(text, chars);
  assert.deepEqual(items.map((i) => [i.line, i.done]), [[0, false], [1, false], [3, true]]);
  const toggled = toggleChecklistItem(text, chars, 1);
  assert.equal(toggled.text, text, "marker char is unchanged, so layout cannot shift");
  assert.equal(toggled.done, true);
  assert.equal(checklistItems(toggled.text, toggled.chars)[1].done, true);
  const untick = toggleChecklistItem(text, chars, 3);
  assert.equal(untick.text[text.indexOf("☑")], "☐", "a typed ☑ is normalized to ☐");
  assert.equal(untick.done, false);
  assert.equal(toggleChecklistItem(text, chars, 2), null, "plain line is not an item");
});

test("lineBounds at offset 0 of a text that starts with a newline is the empty first line", async () => {
  const { lineBounds } = await import("../src/features/canvas/richText/charModel.js");
  assert.deepEqual(lineBounds("\nabc", 0), { start: 0, end: 0, nextStart: 1 });
  assert.deepEqual(lineBounds("ab\ncd", 4), { start: 3, end: 5, nextStart: 5 });
});
