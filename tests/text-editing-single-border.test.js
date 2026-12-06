import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/alignment-guides.css");

test("canvas selection border is transparent while the text editor exists, and repainted on open/close", () => {
  assert.match(css, /\.excalidraw:has\(\.excalidraw-textEditorContainer textarea\) \{\s*--color-selection: transparent !important;/);
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.ok(canvas.includes("MutationObserver"));
  assert.ok(canvas.includes("apiRef?.current?.refresh?.()"));
});

test("only the Precision Drafting wrapper draws a frame; the textarea has none", () => {
  const wrapper = css.match(/\.excalidraw-textEditorContainer \{([^}]*)\}/)[1];
  assert.match(wrapper, /border: none/);
  assert.match(wrapper, /outline: none/);
  const frame = css.match(/\.sketchizi-text-editor-frame \{([^}]*)\}/)[1];
  assert.match(frame, /border: 1px solid var\(--pd-border\)/);
  assert.match(frame, /border-radius: 2px/);
  assert.match(frame, /background: var\(--pd-scrim\)/);
  assert.match(frame, /box-shadow: 0 0 0 3px var\(--pd-ring\)/);
  assert.match(frame, /--pd-border: rgba\(100, 116, 139, 0\.45\)/);
  assert.match(frame, /--pd-scrim: rgba\(255, 255, 255, 0\.72\)/);
  const dark = css.match(/theme--dark \.excalidraw-textEditorContainer \.sketchizi-text-editor-frame \{([^}]*)\}/)[1];
  assert.match(dark, /--pd-border: rgba\(148, 163, 184, 0\.45\)/);
  assert.match(dark, /--pd-scrim: rgba\(15, 17, 21, 0\.55\)/);
  assert.match(dark, /--pd-tick-bg: #0f1115/);
  const tick = css.match(/\.sketchizi-text-editor-frame__tick \{([^}]*)\}/)[1];
  assert.match(tick, /width: 4px/);
  assert.match(tick, /height: 4px/);
  assert.match(tick, /pointer-events: none/);
  const textarea = css.match(/\.excalidraw-textEditorContainer textarea,[\s\S]*?\{([^}]*)\}/)[1];
  assert.match(textarea, /border: none !important/);
  assert.match(textarea, /outline: none !important/);
  assert.match(textarea, /box-shadow: none !important/);
  assert.match(textarea, /background: transparent/);
  assert.ok(css.includes(".excalidraw-textEditorContainer textarea:focus-visible"));
});

test("frame follows strokeColor (--active-ink, caret) and grows around the textarea without moving it", async () => {
  const src = read("src/features/canvas/textEditorFrame.js");
  assert.ok(src.includes('"--active-ink"'));
  assert.ok(src.includes('"caret-color"'));
  assert.ok(src.includes("element?.strokeColor"));
  assert.ok(src.includes("MutationObserver") && src.includes("ResizeObserver") && src.includes('"input"'));
  assert.ok(read("src/components/app/SketchiziCanvas.jsx").includes("attachTextEditorFrame"));
  const { computeFrameBox, safeInk } = await import("../src/features/canvas/textEditorFrame.js");
  assert.deepEqual(computeFrameBox({ left: 100, top: 50, width: 80, height: 24 }), { left: 92, top: 46, width: 96, height: 32 });
  assert.equal(safeInk("red; x"), "#2f2f33");
  assert.equal(safeInk("#d25555"), "#d25555");
});

test("rich-text run coloring is gone; color swatches recolor the whole box and keep editor focus", () => {
  for (const gone of ["RichTextBox.jsx", "richTextColorBridge.js", "richTextModel.js"]) {
    assert.equal(existsSync(new URL(`../src/features/canvas/${gone}`, import.meta.url)), false, gone);
  }
  const toolbar = read("src/components/app/ContextualFormattingToolbar.jsx");
  assert.ok(!toolbar.includes("applyRichTextColor"));
  assert.ok(toolbar.includes("onMouseDown={(e) => e.preventDefault()}"));
});

test("no second overlay frame is drawn over the canvas selection", () => {
  assert.equal(existsSync(new URL("../src/components/app/SelectionFrame.jsx", import.meta.url)), false);
  assert.ok(!read("src/components/app/SketchiziCanvas.jsx").includes("SelectionFrame"));
});

test("the font-size badge skips the text box being edited", () => {
  assert.ok(read("src/components/app/TextSizeIndicator.jsx").includes("element.id === editingId"));
});

import { resolveCaretColor } from "../src/features/canvas/textEditorFrame.js";
import { test as caretTest } from "node:test";
import caretAssert from "node:assert/strict";

caretTest("caret is forced to #f8fafc (dark) / #0f172a (light)", () => {
  caretAssert.equal(resolveCaretColor({ isDark: true, filtered: false }), "#f8fafc");
  caretAssert.equal(resolveCaretColor({ isDark: false }), "#0f172a");
  // Inside Excalidraw's invert filter the stored value is the inverse of what is displayed.
  caretAssert.equal(resolveCaretColor({ isDark: true, filtered: true }), "#0f172a");
});

test("pill outline root cause: the editor override outranks the app-wide textarea focus-visible rule", () => {
  const globalFocus = read("src/styles.css");
  assert.match(globalFocus, /\.app :is\(button, \[role="button"\], a\[href\], input, select, textarea, \[tabindex\]:not\(\[tabindex="-1"\]\)\):focus-visible/);
  const override = css.match(/ROOT-CAUSE FIX[\s\S]*?\*\/\s*([\s\S]*?\{[^}]*\})/)[1];
  assert.match(override, /\.app \.excalidraw \.excalidraw-textEditorContainer :is\(textarea, \.excalidraw-wysiwyg, \.sketchizi-runs-editor\):is\(:focus, :focus-visible, :active\)/);
  for (const rule of [/border: 0 !important/, /border-radius: 2px !important/, /outline: none !important/, /box-shadow: none !important/, /background: transparent !important/]) {
    assert.match(override, rule);
  }
});

test("runtime enforcement sets inline !important styles on the textarea and its container", async () => {
  const { enforceDraftingEditorStyle } = await import("../src/features/canvas/textEditorFrame.js");
  const store = new Map();
  const node = { style: {
    getPropertyValue: (k) => store.get(k)?.value ?? "",
    getPropertyPriority: (k) => store.get(k)?.priority ?? "",
    setProperty: (k, v, p = "") => store.set(k, { value: v, priority: p }),
  } };
  enforceDraftingEditorStyle(node);
  for (const [key, value] of [["border", "0"], ["border-radius", "2px"], ["outline", "none"], ["box-shadow", "none"], ["background", "transparent"]]) {
    assert.deepEqual(store.get(key), { value, priority: "important" }, key);
  }
  const before = new Map(store);
  enforceDraftingEditorStyle(node);
  assert.deepEqual([...store], [...before]);
  const src = read("src/features/canvas/textEditorFrame.js");
  assert.ok(src.includes("enforceDraftingEditorStyle(textarea.parentElement)"));
  assert.ok(src.includes('"focusin"'));
});
