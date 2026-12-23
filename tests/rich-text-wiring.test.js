import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const dock = read("src/components/app/ToolOptionsDock.jsx");
const canvas = read("src/components/app/SketchiziCanvas.jsx");
const textDock = read("src/components/app/textDock/TextContextDock.jsx");
const editor = read("src/features/canvas/richText/richEditor.js");

test("text uses the capsule dock inside the single ToolOptionsDock mount", () => {
  assert.equal((canvas.match(/<ToolOptionsDock/g) || []).length, 1, "still exactly one contextual options surface");
  assert.match(dock, /import TextContextDock from "\.\/textDock\/TextContextDock\.jsx"/);
  assert.match(dock, /const textDockMode = isText && !iconOnlySelection/);
  assert.match(dock, /\{textDockMode \? \(\s*<TextContextDock/);
  assert.match(dock, /is-text-dock/);
});

test("canvas mounts the editor, overlay, width handle and slash menu", () => {
  assert.match(canvas, /attachRichTextEditor\(\{ apiRef \}\)/);
  for (const tag of ["RichTextOverlay", "TextWidthHandle", "SlashMenu"]) assert.match(canvas, new RegExp(`<${tag}`));
});

test("dock controls keep focus in the editor: every control prevents the mouse-down focus steal", () => {
  for (const button of textDock.match(/<button\b[\s\S]*?<\/button>/g)) assert.match(button, /onMouseDown=\{keepFocus\}/, button.slice(0, 90));
  // The font size field is the ONE native input: it must hand focus back to the editor and never commit it on its own.
  assert.equal((textDock.match(/<input\b/g) || []).length, 1, "only the font size field is a native input");
  assert.match(textDock, /editorBridge\.session\?\.refocus\(\)/);
  assert.match(editor, /relatedTarget\.closest\("\.sk-td"\)\) return;/, "editor ignores a blur that moves into the dock");
});

test("every text control is present, everyday ones in the bar", () => {
  for (const label of ["Text color", "Font size", "Alignment", "Text presets", "Font", "Line height", "List type", "Text case", "Text wrap", "Strikethrough", "Reset formatting", "Convert to Markdown box", "Badge fill"]) assert.ok(textDock.includes(label), label);
  assert.match(textDock, /<LayerRow/);
  assert.match(textDock, /<OpacityRow/);
  assert.match(textDock, /<>\{swatches\}<Separator \/>\{stepper\}<Separator \/>\{aligns\}<Separator \/>\{inlineControls\}<\/>/);
  assert.match(textDock, /const inlineControls = !compact/);
  assert.match(textDock, /const details = compact/);
  assert.doesNotMatch(textDock, /aria-label="Bold"|aria-label="Code"/, "Bold and Code are shortcut / markdown only");
});

test("editor wires the documented shortcuts, slash keys and commit", () => {
  assert.match(editor, /k === "b" && !event\.shiftKey/);
  assert.match(editor, /k === "x" && event\.shiftKey/);
  assert.match(editor, /k === "e" && !event\.shiftKey/);
  for (const key of ["ArrowDown", "ArrowUp", "Escape"]) assert.match(editor, new RegExp(`"${key}"`));
  assert.match(editor, /key === "Enter"\) \{ event\.preventDefault\(\); forwardToExcalidraw/);
});

test("bound text (labels, sticky notes) keeps Excalidraw's own editor", () => {
  assert.match(editor, /if \(element\?\.containerId\) return;/);
});

test("rich runs live under their own key, so legacy per-run color stripping is untouched", () => {
  const model = read("src/features/canvas/richText/charModel.js");
  assert.match(model, /RICH_KEY = "richRuns"/);
  assert.match(read("src/features/canvas/legacyTextRuns.js"), /customData\.runs|\.runs/);
});

test("host fonts are registered and loaded", () => {
  assert.match(dock, /registerHostFonts\(\)/);
  assert.match(read("src/main.jsx"), /import "@fontsource\/jetbrains-mono\/500\.css";/);
  assert.match(read("src/features/canvas/fontFamilyDefaults.js"), /9, 21\]/);
});
