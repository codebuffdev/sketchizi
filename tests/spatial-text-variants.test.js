import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCodeBlockData, codeBlockFileId } from "../src/features/canvas/codeBlock/codeBlockModel.js";
import { measureCodeBlock } from "../src/features/canvas/codeBlock/codeBlockLayout.js";
import { drawCodeBlock } from "../src/features/canvas/codeBlock/codeBlockRenderer.js";
import { LANGUAGE_EXTENSION, languageForFilename, withLanguage } from "../src/features/canvas/codeBlock/codeLanguages.js";
import { applyCodeToolbarPatch, codeLanguageOf } from "../src/features/canvas/codeBlock/codeToolbarModel.js";
import { CODE_TOOLBAR_LANGUAGES } from "../src/features/canvas/spatialText/spatialTextModel.js";
import { markdownBoxFileId, normalizeMarkdownBoxData, markdownStyleFields } from "../src/features/canvas/markdownBox/markdownBoxModel.js";
import { layoutMarkdownBox } from "../src/features/canvas/markdownBox/markdownBoxLayout.js";
import { parseInline } from "../src/features/canvas/markdownBox/markdownParse.js";

/* ------------------------------------------------------------------ code block */

test("code: legacy data round-trips unchanged (new display fields are omitted at defaults)", () => {
  const legacy = { v: 1, code: "a", filename: "x.ts", theme: "dark" };
  assert.deepEqual(normalizeCodeBlockData(legacy), legacy);
  assert.deepEqual(normalizeCodeBlockData({ ...legacy, fontSize: 14, showLineNumbers: false }), legacy);
});

test("code: font size and line numbers persist only when non-default, and are clamped", () => {
  const d = normalizeCodeBlockData({ code: "a", fontSize: 18, showLineNumbers: true });
  assert.equal(d.fontSize, 18);
  assert.equal(d.showLineNumbers, true);
  assert.equal(normalizeCodeBlockData({ code: "a", fontSize: 999 }).fontSize, 28);
  assert.equal(normalizeCodeBlockData({ code: "a", fontSize: 1 }).fontSize, 10);
});

test("code: file id is unchanged for legacy blocks and differs when display options change", () => {
  const base = { code: "a", filename: "x.ts", theme: "light" };
  assert.equal(codeBlockFileId(base), codeBlockFileId({ ...base, fontSize: 14, showLineNumbers: false }));
  assert.notEqual(codeBlockFileId(base), codeBlockFileId({ ...base, fontSize: 18 }));
  assert.notEqual(codeBlockFileId(base), codeBlockFileId({ ...base, showLineNumbers: true }));
});

test("code: language is derived from the filename; changing language renames the extension and keeps content", () => {
  assert.deepEqual([...CODE_TOOLBAR_LANGUAGES], ["typescript", "java", "sql", "json", "bash"]);
  for (const lang of CODE_TOOLBAR_LANGUAGES) {
    const renamed = withLanguage("test.ts", lang);
    assert.equal(languageForFilename(renamed), lang, lang);
    assert.ok(renamed.endsWith(`.${LANGUAGE_EXTENSION[lang]}`));
  }
  assert.equal(withLanguage("Main", "java"), "Main.java");
  assert.equal(withLanguage("", "sql"), "snippet.sql");
  assert.equal(withLanguage("a.b.c.ts", "json"), "a.b.c.json");
  const next = applyCodeToolbarPatch({ code: "SELECT 1", filename: "q.ts", theme: "dark" }, { language: "sql" });
  assert.equal(next.code, "SELECT 1");
  assert.equal(codeLanguageOf(next), "sql");
});

test("code toolbar patch: font size steps are clamped, size floor dropped when layout changes", () => {
  const base = { code: "x", filename: "a.ts", box: { width: 400, height: 200 } };
  assert.equal(applyCodeToolbarPatch(base, { fontSizeDelta: 1 }).fontSize, 15);
  assert.equal(applyCodeToolbarPatch({ ...base, fontSize: 28 }, { fontSizeDelta: 1 }).fontSize, 28);
  assert.equal(applyCodeToolbarPatch({ ...base, fontSize: 10 }, { fontSizeDelta: -1 }).fontSize, 10);
  assert.equal(applyCodeToolbarPatch(base, { fontSize: 18 }).box, undefined);
  assert.equal(applyCodeToolbarPatch(base, { showLineNumbers: true }).showLineNumbers, true);
  assert.deepEqual(applyCodeToolbarPatch(base, { language: "java" }).box, base.box, "a language change keeps the size");
});

test("code layout: default metrics are unchanged; font size scales glyphs and rows; line numbers add a gutter", () => {
  const base = measureCodeBlock("let a\nlet b", { charWidth: 8 });
  const same = measureCodeBlock("let a\nlet b", { charWidth: 8, fontSize: 14, showLineNumbers: false });
  assert.deepEqual(same, base);
  const big = measureCodeBlock("let a\nlet b", { charWidth: 8, fontSize: 28 });
  assert.equal(big.lineHeight, 42);
  assert.equal(big.charWidth, 16);
  const tenLines = Array(10).fill("x").join("\n");
  assert.ok(measureCodeBlock(tenLines, { charWidth: 8, fontSize: 28 }).cardHeight > measureCodeBlock(tenLines, { charWidth: 8 }).cardHeight);
  const numbered = measureCodeBlock(Array(120).fill("x".repeat(60)).join("\n"), { charWidth: 8, showLineNumbers: true });
  const plain = measureCodeBlock(Array(120).fill("x".repeat(60)).join("\n"), { charWidth: 8 });
  assert.ok(numbered.gutter > 0 && numbered.cardWidth > plain.cardWidth);
});

function recorder() {
  const calls = { text: [], fills: [], strokes: [] };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop === "measureText") return (t) => ({ width: String(t).length * 8 });
      if (prop === "fillText") return (text, x, y) => calls.text.push({ text, x, y, align: target.textAlign });
      if (prop === "fill") return () => calls.fills.push({ fill: target.fillStyle });
      if (prop === "stroke") return () => calls.strokes.push({ stroke: target.strokeStyle, width: target.lineWidth });
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
  return { ctx, calls };
}

test("code renderer: line numbers are drawn right-aligned in the gutter, code shifts right; dark surface is #111622", () => {
  const code = "one\ntwo\nthree";
  const layout = measureCodeBlock(code, { charWidth: 8, showLineNumbers: true });
  const { ctx, calls } = recorder();
  drawCodeBlock(ctx, { code, filename: "a.ts", theme: "dark", showLineNumbers: true }, layout);
  const nums = calls.text.filter((c) => /^[123]$/.test(c.text));
  assert.deepEqual(nums.map((n) => n.text), ["1", "2", "3"]);
  assert.ok(nums.every((n) => n.align === "right"));
  const first = calls.text.find((c) => c.text === "one");
  assert.ok(first.x > nums[0].x, "code starts to the right of the numbers");
  assert.ok(calls.fills.some((f) => f.fill === "#111622"));
  assert.ok(calls.strokes.some((s) => s.width === 1));
});

/* ------------------------------------------------------------------ markdown / sticky */

const fakeCtx = () => ({ font: "", measureText(t) { const size = /(\d+(?:\.\d+)?)px/.exec(this.font); return { width: String(t).length * (size ? Number(size[1]) * 0.5 : 7) }; } });

test("markdown: legacy data (no style keys) is unchanged and keeps its file id", () => {
  const legacy = { v: 1, source: "# Hi", theme: "dark", width: 380 };
  assert.deepEqual(normalizeMarkdownBoxData(legacy), legacy);
  assert.deepEqual(markdownStyleFields({}), {});
  assert.equal(markdownBoxFileId({ ...legacy }), markdownBoxFileId({ ...legacy, fontFamily: "sans", fontSize: 15, textAlign: "left", surfaceTint: "none" }));
});

test("sticky: variant, colour and style persist; defaults for a sticky are not stored", () => {
  const d = normalizeMarkdownBoxData({ source: "x", variant: "sticky", stickyColor: "sky", fontSize: 17 });
  assert.equal(d.variant, "sticky");
  assert.equal(d.stickyColor, "sky");
  assert.equal(d.fontSize, undefined, "17 is the sticky default");
  assert.equal(normalizeMarkdownBoxData({ source: "x", variant: "sticky", fontSize: 22 }).fontSize, 22);
  assert.notEqual(markdownBoxFileId({ source: "x", variant: "sticky", stickyColor: "sky" }), markdownBoxFileId({ source: "x", variant: "sticky", stickyColor: "amber" }));
});

test("markdown tint is stored only for markdown cards, never for stickies", () => {
  assert.equal(normalizeMarkdownBoxData({ source: "x", surfaceTint: "emerald" }).surfaceTint, "emerald");
  assert.equal(normalizeMarkdownBoxData({ source: "x", variant: "sticky", surfaceTint: "emerald" }).surfaceTint, undefined);
});

test("sticky layout: tinted surface from the chosen colour, peel corner, roomy padding, minimum height", () => {
  const layout = layoutMarkdownBox(fakeCtx(), "hi", { width: 240, theme: "light", style: { variant: "sticky", stickyColor: "emerald" } });
  assert.equal(layout.surface.kind, "sticky");
  assert.equal(layout.surface.fill, "#BDEFD8");
  assert.ok(layout.surface.peel > 0);
  assert.ok(layout.height >= 128);
  assert.ok(layout.pad.x >= 18);
  const dark = layoutMarkdownBox(fakeCtx(), "hi", { width: 240, theme: "dark", style: { variant: "sticky", stickyColor: "emerald" } });
  assert.notEqual(dark.surface.fill, layout.surface.fill);
});

test("sticky layout: height grows with content (no clipping)", () => {
  const style = { variant: "sticky", stickyColor: "amber" };
  const short = layoutMarkdownBox(fakeCtx(), "hi", { width: 200, style });
  const long = layoutMarkdownBox(fakeCtx(), Array(40).fill("a long line of sticky note text").join("\n\n"), { width: 200, style });
  assert.ok(long.height > short.height * 3);
});

test("markdown layout: font size scales rows; alignment applies to paragraphs; plain markdown stays identical", () => {
  const plain = layoutMarkdownBox(fakeCtx(), "hello", { width: 380 });
  const sameDefaults = layoutMarkdownBox(fakeCtx(), "hello", { width: 380, style: { fontSize: 15, fontFamily: "sans", textAlign: "left" } });
  assert.deepEqual(sameDefaults.ops, plain.ops);
  assert.equal(plain.surface.kind, "markdown");
  const big = layoutMarkdownBox(fakeCtx(), "hello\n\nworld", { width: 380, style: { fontSize: 30 } });
  const small = layoutMarkdownBox(fakeCtx(), "hello\n\nworld", { width: 380, style: { fontSize: 12 } });
  assert.ok(big.height > small.height);
  const centred = layoutMarkdownBox(fakeCtx(), "hi", { width: 380, style: { textAlign: "center" } });
  const left = layoutMarkdownBox(fakeCtx(), "hi", { width: 380 });
  assert.ok(centred.ops.find((o) => o.kind === "text").x > left.ops.find((o) => o.kind === "text").x);
});

test("markdown tint overlays the surface; font family stack reaches the canvas font", () => {
  const tinted = layoutMarkdownBox(fakeCtx(), "hi", { width: 380, style: { surfaceTint: "sky" } });
  assert.ok(tinted.surface.tint);
  const mono = layoutMarkdownBox(fakeCtx(), "hi", { width: 380, style: { fontFamily: "mono" } });
  assert.match(mono.ops.find((o) => o.kind === "text").font, /JetBrains Mono|Consolas/);
});

test("inline <u> underline and ~~strike~~ produce styled runs; unmatched markers stay literal", () => {
  const runs = parseInline("a <u>under</u> b ~~gone~~ <u>open");
  assert.equal(runs.find((r) => r.text === "under").underline, true);
  assert.equal(runs.find((r) => r.text === "gone").strike, true);
  assert.ok(runs.map((r) => r.text).join("").endsWith("<u>open"));
});

test("sticky layout carries underline/strike marks to draw ops", () => {
  const layout = layoutMarkdownBox(fakeCtx(), "<u>under</u> ~~gone~~", { width: 300, style: { variant: "sticky" } });
  const texts = layout.ops.filter((o) => o.kind === "text");
  assert.ok(texts.some((o) => o.underline && o.text.includes("under")));
  assert.ok(texts.some((o) => o.strike && o.text.includes("gone")));
});
