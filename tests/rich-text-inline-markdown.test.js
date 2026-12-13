import test from "node:test";
import assert from "node:assert/strict";
import { detectInlineMarkdown, isInlineTrigger } from "../src/features/canvas/richText/inlineMarkdown.js";
import { applyEdits, blankChars, setBlock, toggleFlag } from "../src/features/canvas/richText/charModel.js";

// Type `input` one character at a time and report the first conversion, like the editor's input handler does.
function typeAll(input) {
  let text = "";
  for (const ch of input) {
    text += ch;
    const hit = detectInlineMarkdown({ text, chars: blankChars(text.length), caret: text.length });
    if (hit) return { at: text, hit };
  }
  return null;
}
const convert = (text, hit) => {
  const out = applyEdits(text, blankChars(text.length), hit.edits);
  return { text: out.text, range: hit.range, caret: hit.caret };
};

test("**bold**, ~~strike~~ and `code` convert exactly when the closing delimiter is typed", () => {
  for (const [typedText, flag, inner] of [["**bold**", "bold", "bold"], ["~~gone~~", "strike", "gone"], ["`npm i`", "code", "npm i"]]) {
    const result = typeAll(typedText);
    assert.ok(result, typedText);
    assert.equal(result.at, typedText, "no earlier trigger, and it fires on the very last delimiter character");
    assert.equal(result.hit.flag, flag);
    const out = convert(result.at, result.hit);
    assert.equal(out.text, inner);
    assert.deepEqual(out.range, { start: 0, end: inner.length });
    assert.equal(out.caret, inner.length);
  }
});

test("conversion works mid-sentence and mid-line, and only touches that span", () => {
  const text = "ship **it** now".slice(0, "ship **it**".length);
  const hit = detectInlineMarkdown({ text, chars: blankChars(text.length), caret: text.length });
  assert.equal(hit.flag, "bold");
  const out = convert(text, hit);
  assert.equal(out.text, "ship it");
  assert.deepEqual(out.range, { start: 5, end: 7 });
  const multi = "first\nuse `code`";
  const c = detectInlineMarkdown({ text: multi, chars: blankChars(multi.length), caret: multi.length });
  assert.equal(c.flag, "code");
  assert.deepEqual(c.range, { start: 10, end: 14 });
});

test("incomplete, empty, spaced and over-long delimiters never convert", () => {
  for (const nope of ["**bold*", "****", "** x **", "~~ x~~", "`", "``", "` `", "***x***", "```js```", "a ** b ** c", "**a\nb**"]) {
    assert.equal(typeAll(nope), null, JSON.stringify(nope));
  }
  assert.equal(isInlineTrigger("*"), true);
  assert.equal(isInlineTrigger("a"), false);
});

test("an escaped opener (\\**x**) is left alone", () => {
  assert.equal(typeAll("\\**x**"), null);
});

test("nothing converts inside a code block line or on top of an existing code span", () => {
  const text = "x **y**";
  const inBlock = setBlock(blankChars(text.length), text, 0, text.length, "code");
  assert.equal(detectInlineMarkdown({ text, chars: inBlock, caret: text.length }), null);
  const codeChars = toggleFlag(blankChars(text.length), 2, 5, "code").chars;
  assert.equal(detectInlineMarkdown({ text, chars: codeChars, caret: text.length }), null);
});

test("existing per-character attrs inside the span survive the conversion", () => {
  const text = "**ab**";
  const chars = blankChars(text.length);
  const colored = chars.slice();
  colored[2] = { color: "#10b981" };
  const hit = detectInlineMarkdown({ text, chars: colored, caret: text.length });
  const out = applyEdits(text, colored, hit.edits);
  assert.equal(out.text, "ab");
  assert.equal(out.chars[0].color, "#10b981", "the colored 'a' is still colored");
});
