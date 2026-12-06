import test from "node:test";
import assert from "node:assert/strict";
import { activeMarkdownFormats, applyMarkdownFormat, formatWholeSource, toggleBullet, toggleChecklist, toggleWrap } from "../src/features/canvas/markdownBox/markdownFormat.js";

const st = (value, a = 0, b = a) => ({ value, selectionStart: a, selectionEnd: b });

test("H1/H2 toggle on the caret line and keep the caret on the same text", () => {
  const r = applyMarkdownFormat("h1", st("hello", 3));
  assert.equal(r.value, "# hello");
  assert.equal(r.selectionStart, 5);
  assert.equal(applyMarkdownFormat("h1", st("# hello", 5)).value, "hello");
  assert.equal(applyMarkdownFormat("h2", st("# hello", 4)).value, "## hello", "H1 -> H2 swaps the prefix");
  assert.equal(applyMarkdownFormat("h2", st("a\nb\nc", 3)).value, "a\n## b\nc", "only the caret line changes");
});

test("Body strips heading, list, checklist, numbered and quote prefixes", () => {
  for (const [input, out] of [["## T", "T"], ["- x", "x"], ["- [ ] x", "x"], ["3. x", "x"], ["> q", "q"], ["plain", "plain"]]) {
    assert.equal(applyMarkdownFormat("body", st(input, 1)).value, out, input);
  }
});

test("bold / italic / inline code wrap a selection, keep it selected, and unwrap symmetrically", () => {
  for (const [id, mark] of [["bold", "**"], ["italic", "*"], ["code", "`"]]) {
    const on = applyMarkdownFormat(id, st("say hi now", 4, 6));
    assert.equal(on.value, `say ${mark}hi${mark} now`, id);
    assert.equal(on.value.slice(on.selectionStart, on.selectionEnd), "hi", `${id} keeps selection`);
    const off = applyMarkdownFormat(id, st(on.value, on.selectionStart, on.selectionEnd));
    assert.equal(off.value, "say hi now", `${id} unwraps`);
    assert.equal(off.value.slice(off.selectionStart, off.selectionEnd), "hi");
  }
});

test("collapsed caret inserts a selected placeholder so typing replaces it", () => {
  const r = applyMarkdownFormat("bold", st("a ", 2));
  assert.equal(r.value, "a **bold text**");
  assert.equal(r.value.slice(r.selectionStart, r.selectionEnd), "bold text");
});

test("selection that already includes the marks is unwrapped", () => {
  const r = toggleWrap(st("**hi**", 0, 6), "**");
  assert.equal(r.value, "hi");
});

test("underline and strike (sticky) use <u> and ~~", () => {
  assert.equal(applyMarkdownFormat("underline", st("ab", 0, 2)).value, "<u>ab</u>");
  assert.equal(applyMarkdownFormat("strike", st("ab", 0, 2)).value, "~~ab~~");
});

test("bullet and checklist are independent toggles on the caret line, indent-safe", () => {
  const a = toggleBullet(st("task", 2));
  assert.equal(a.value, "- task");
  assert.equal(toggleBullet(st(a.value, a.selectionStart)).value, "task");
  const c = toggleChecklist(st("task", 2));
  assert.equal(c.value, "- [ ] task");
  assert.equal(toggleChecklist(st(c.value, c.selectionStart)).value, "task");
  assert.equal(toggleChecklist(st("- task", 3)).value, "- [ ] task", "bullet -> checklist");
  assert.equal(toggleBullet(st("- [x] task", 5)).value, "- task", "checklist -> bullet");
  assert.equal(toggleChecklist(st("  - x", 4)).value, "  - [ ] x");
  assert.equal(toggleBullet(st("1. x", 2)).value, "- x");
});

test("formatWholeSource: inline marks wrap each line after its prefix and toggle off when all wrapped", () => {
  const once = formatWholeSource("bold", "# Title\n\n- item\nplain");
  assert.equal(once, "# **Title**\n\n- **item**\n**plain**");
  assert.equal(formatWholeSource("bold", once), "# Title\n\n- item\nplain");
  assert.equal(formatWholeSource("underline", "a"), "<u>a</u>");
  assert.equal(formatWholeSource("strike", "a"), "~~a~~");
  assert.equal(formatWholeSource("bold", "**a**\nb"), "**a**\n**b**", "mixed: only unwrapped lines gain the mark");
});

test("formatWholeSource: block actions apply to every non-empty line and never touch fenced code", () => {
  assert.equal(formatWholeSource("list", "a\n\nb"), "- a\n\n- b");
  assert.equal(formatWholeSource("list", "- a\n- b"), "a\nb");
  assert.equal(formatWholeSource("checklist", "a\nb"), "- [ ] a\n- [ ] b");
  assert.equal(formatWholeSource("h1", "a\nb"), "# a\n# b");
  assert.equal(formatWholeSource("body", "# a\n- b"), "a\nb");
  assert.equal(formatWholeSource("bold", "x\n```js\nlet a\n```"), "**x**\n```js\nlet a\n```");
  assert.equal(formatWholeSource("bold", ""), "");
  assert.equal(formatWholeSource("nope", "a"), "a");
});

test("activeMarkdownFormats reports caret-line state", () => {
  assert.equal(activeMarkdownFormats(st("# a", 1)).h1, true);
  assert.equal(activeMarkdownFormats(st("- [x] a", 3)).checklist, true);
  assert.equal(activeMarkdownFormats(st("- a", 2)).list, true);
  assert.equal(activeMarkdownFormats(st("a **b** c", 3)).bold, true);
  assert.equal(activeMarkdownFormats(st("plain", 1)).bold, false);
});

test("unknown action returns null", () => assert.equal(applyMarkdownFormat("nope", st("x")), null));
