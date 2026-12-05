import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/alignment-guides.css");

test("native Excalidraw selection outline is not hidden during text editing", () => {
  assert.doesNotMatch(css, /--color-selection:\s*transparent/);
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.ok(canvas.includes("attachTextRunsEditor"));
  assert.ok(!canvas.includes("attachTextEditorFrame"));
  assert.ok(canvas.includes("NativeTextRichContentLayer"));
});

test("native text editor does not add a second DOM bounding frame", () => {
  assert.doesNotMatch(css, /sketchizi-text-editor-frame/);
  assert.match(css, /\.excalidraw-textEditorContainer \{[^}]*border: none/s);
  assert.match(css, /\.excalidraw-textEditorContainer textarea,[\s\S]*?border: none !important/);
  assert.match(css, /\.app \.excalidraw \.excalidraw-textEditorContainer/);
});

test("rich formatting remains attached to the native Excalidraw text element", () => {
  const mirror = read("src/features/canvas/textEditorRunsMirror.js");
  const display = read("src/components/app/NativeTextRichContentLayer.jsx");
  const htmlModel = read("src/features/canvas/nativeRichTextHtml.js");
  assert.ok(mirror.includes("NATIVE_RICH_TEXT_HTML_KEY"));
  assert.ok(mirror.includes("CaptureUpdateAction.IMMEDIATELY"));
  assert.ok(display.includes("NATIVE_RICH_TEXT_HTML_KEY"));
  assert.ok(htmlModel.includes("sanitizeNativeRichTextHtml"));
  assert.ok(read("src/components/app/SketchiziCanvas.jsx").includes("NativeTextRichContentLayer"));
});

test("selection-only formatting capsule uses vector icons and preserves the active range", () => {
  const capsule = read("src/components/app/NativeTextFormattingCapsule.jsx");
  for (const label of ["Bold", "Italic", "Inline code", "Highlight", "Heading 1", "Heading 2", "Numbered list", "Bullet list"]) {
    assert.ok(capsule.includes(label), label);
  }
  assert.ok(capsule.includes("savedRange.current"));
  assert.ok(capsule.includes("onMouseDown={(event) => event.preventDefault()}"));
  assert.ok(capsule.includes("createPortal"));
  assert.doesNotMatch(capsule, /\["align",/);
  assert.doesNotMatch(capsule, /action === "align"/);
});

test("line-start shortcuts and depth-scoped semantic lists are supported", () => {
  const mirror = read("src/features/canvas/textEditorRunsMirror.js");
  for (const marker of ['"# "', '"## "', '"- "', '"* "', '"1. "']) assert.ok(mirror.includes(marker), marker);
  for (const helper of ["indentListItem", "outdentListItem", "exitEmptyListItem"]) assert.ok(mirror.includes(helper), helper);
  assert.ok(mirror.includes('continuation.setAttribute("start", String(nextNumber))'));
  assert.ok(mirror.includes('nested.start = 1'));
});

test("native text property dock retains color, font, size, layer and opacity controls", () => {
  const dock = read("src/components/app/ToolOptionsDock.jsx");
  for (const font of ["Cascadia", "Kalam", "Excalifont", "Lilita One", "Comic Shanns"]) assert.ok(dock.includes(font), font);
  assert.ok(dock.includes("Decrease font size"));
  assert.ok(dock.includes("Increase font size"));
  assert.ok(dock.includes("Layer order"));
  assert.ok(dock.includes("Opacity"));
  assert.ok(dock.includes("NATIVE_RICH_TEXT_COLOR_KEY"));
});

test("native rich text color changes preserve the original Excalidraw text element", () => {
  const dock = read("src/components/app/ToolOptionsDock.jsx");
  assert.ok(dock.includes('nextElement.strokeColor = "transparent"'));
  assert.ok(dock.includes("[NATIVE_RICH_TEXT_COLOR_KEY]: effectivePatch.strokeColor"));
  assert.ok(read("src/features/canvas/textRuns.js").includes('4: "Kalam"'));
});

test("font-size badge remains attached to the native text box while editing", () => {
  const indicator = read("src/components/app/TextSizeIndicator.jsx");
  assert.ok(indicator.includes("pushUnique(byId.get(editingId), true)"));
});

test("no second selection-frame overlay is mounted", () => {
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.ok(!canvas.includes("SelectionFrame"));
  assert.ok(!canvas.includes("sketchizi-text-editor-frame"));
});

test("caret remains legible in light and dark themes", async () => {
  const { resolveCaretColor } = await import("../src/features/canvas/textEditorFrame.js");
  assert.equal(resolveCaretColor({ isDark: true, filtered: false }), "#f8fafc");
  assert.equal(resolveCaretColor({ isDark: false }), "#0f172a");
  assert.equal(resolveCaretColor({ isDark: true, filtered: true }), "#0f172a");
});

test("native editor focus reset removes the app-wide rounded focus ring", () => {
  assert.match(css, /\.app \.excalidraw \.excalidraw-textEditorContainer :is\(textarea, \.excalidraw-wysiwyg, \.sketchizi-runs-editor\):is\(:focus, :focus-visible, :active\)/);
  for (const rule of [/border: 0 !important/, /border-radius: 2px !important/, /outline: none !important/, /box-shadow: none !important/, /background: transparent !important/]) {
    assert.match(css, rule);
  }
});
