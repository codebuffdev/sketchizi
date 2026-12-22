import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// ToolOptionsDock registers a window-level, capture-phase Escape handler when the app starts, so it runs before any editor
// listener. If it is allowed to act while the caret is in the Markdown tab, Escape is swallowed and the "/" menu,
// find bar and callout picker can never be dismissed from the keyboard.
test("the global Escape-to-primary-dock handler never steals Escape from the Markdown tab", () => {
  const source = readFileSync(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");
  const start = source.indexOf("const handleEscapeToPrimaryDock");
  assert.ok(start > 0, "handler not found");
  const handler = source.slice(start, source.indexOf("window.addEventListener(\"keydown\", handleEscapeToPrimaryDock", start));
  assert.match(handler, /\.closest\?\.\(\s*"[^"]*\.mdt-root[^"]*"/, "the Markdown tab root (.mdt-root) must be in the editable-surface guard");
});

test("Escape while a line is being placed is left to Excalidraw, which finishes it", () => {
  const source = readFileSync(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");
  const start = source.indexOf("const handleEscapeToPrimaryDock");
  const guard = source.indexOf("if (liveState?.multiElement || liveState?.newElement) return;", start);
  assert.ok(guard > start && guard < source.indexOf("event.preventDefault()", start));
});
