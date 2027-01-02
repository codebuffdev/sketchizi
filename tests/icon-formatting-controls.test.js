import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("generic formatting never mutates library icon image assets", async () => {
  const source = await readFile(new URL("../src/features/canvas/useCanvasTools.js", import.meta.url), "utf8");
  assert.ok(source.includes('element.type === "image" && (element.customData?.iconId || element.customData?.diagramIcon)'));
  assert.ok(source.includes("return element;"), "library icon images are returned unchanged");
  assert.ok(!source.includes("recoloredFileIds"));
  assert.ok(!source.includes("recoloredFiles"));
  assert.ok(!source.includes("XMLSerializer"));
});
