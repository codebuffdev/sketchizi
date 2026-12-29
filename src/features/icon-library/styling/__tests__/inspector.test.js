// Restyling icons through the real engine: every kind of change, undo / redo, and isolation from other elements.

import test from "node:test";
import assert from "node:assert/strict";
import { applyIconStyleToSelection, getSharedIconStyle, resolveIconTargets } from "../iconCanvasAdapter.js";
import { getIconTargetKind } from "../iconClassifier.js";
import { dataUrlToText, readIconStyle } from "../iconStylePersistence.js";
import { normalizeIconStyle } from "../iconStylePresets.js";
import { parseSvg, walkElements } from "../svgParser.js";
import { CAPTURE, createFakeApi, imageEl, shapeEl, svgFile } from "./fakeApi.js";
import { FILL_STROKE } from "./helpers.js";

const essential = { diagramIcon: true, iconId: "essentials-funnel", iconCategory: "Essentials", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "essentials-funnel", format: "svg" } };
const meta = (source) => ({ diagramIcon: true, iconId: `${source}-x`, iconMetadata: { schemaVersion: 1, source, iconId: `${source}-x`, format: "svg" } });
const paints = (api, id) => [...walkElements(parseSvg(dataUrlToText(api.getFiles()[api.byId(id).fileId].dataURL)).root)]
  .filter((e) => e.name !== "svg" && e.attrs).map((e) => `${e.attrs.fill ?? "-"}|${e.attrs.stroke ?? "-"}`);
const scene = (extra = []) => createFakeApi({ elements: [imageEl("icon", "f-orig", essential), ...extra], files: { "f-orig": svgFile("f-orig", FILL_STROKE) } });
const run = (api, ids, style) => applyIconStyleToSelection({ api, selectedElements: ids.map((id) => api.byId(id)), style, ...CAPTURE, now: 9000, random: () => 0.5 });
const apply = (api, patch) => run(api, ["icon"], normalizeIconStyle({ ...getSharedIconStyle(resolveIconTargets([api.byId("icon")])), ...patch }));

// ---- eligibility (category metadata only) ------------------------------------------------------------

test("eligibility: only Essential-category metadata exposes the inspector; every other source and missing metadata fail closed", () => {
  const target = (customData, extra) => getIconTargetKind(imageEl("e", "f", customData, extra));
  assert.equal(target(essential), "image");
  for (const source of ["aws", "kubernetes", "networking", "uml", "mindmap", "system-design", "custom"]) {
    assert.equal(target(meta(source)), null, `${source} must not be styleable`);
  }
  for (const format of ["svg", "png", "jpeg"]) {
    assert.equal(target({ diagramIcon: true, iconId: "upload-1", iconMetadata: { schemaVersion: 1, source: "custom", iconId: "upload-1", format } }), null, `imported ${format}`);
  }
  // missing / ambiguous metadata: nothing may be inferred from id prefixes, file names or artwork
  assert.equal(target({ diagramIcon: true, iconId: "essentials-funnel" }), null);
  assert.equal(target({ diagramIcon: true, iconId: "essentials-funnel", fileName: "essentials-funnel.svg" }), null);
  assert.equal(target({}), null);
  assert.equal(target(undefined), null);
  assert.equal(target({ diagramIcon: true, iconMetadata: { source: "" } }), null);
});

// ---- adaptive layout --------------------------------------------------------------------------------

// ---- hex input --------------------------------------------------------------------------------------

// ---- patches ----------------------------------------------------------------------------------------

// ---- live preview through the real engine -----------------------------------------------------------

test("live preview: every change restyles the canvas element immediately (monochrome, duotone, swap, opacity, original, reset)", async () => {
  const api = scene();
  await apply(api, { mode: "monochrome", primaryColor: "#3a9663" });
  assert.equal(readIconStyle(api.byId("icon").customData).mode, "monochrome");
  assert.ok(paints(api, "icon").every((p) => !p.includes("#ff0000")), "source colours are gone");

  await apply(api, { mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" });
  const duo = paints(api, "icon").join();
  assert.ok(duo.includes("#111111") && duo.includes("#222222"), duo);

  await apply(api, { mode: "duotone", primaryColor: "#222222", secondaryColor: "#111111" });
  const swapped = readIconStyle(api.byId("icon").customData);
  assert.deepEqual([swapped.primaryColor, swapped.secondaryColor], ["#222222", "#111111"]);
  assert.deepEqual(paints(api, "icon"), ["#222222|-", "none|#111111"], "canvas reflects the swap: fill is now the old secondary, stroke the old primary");

  await apply(api, { opacity: 50 });
  assert.equal(api.byId("icon").opacity, 50);
  assert.equal(getSharedIconStyle(resolveIconTargets([api.byId("icon")])).opacity, 50, "inspector reads the same value back");

  await apply(api, { mode: "original" });
  assert.equal(api.byId("icon").fileId, "f-orig", "Original restores the exact original artwork");

  await apply(api, { mode: "monochrome", primaryColor: "#10b981", opacity: 40 });
  await run(api, ["icon"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(api.byId("icon").fileId, "f-orig");
  assert.equal(api.byId("icon").opacity, 100);
  assert.equal(api.byId("icon").customData.iconOriginal, undefined, "Reset drops the embedded copy");
});

test("the style is read back from the element, and undo/redo walks the edits", async () => {
  const api = scene();
  await apply(api, { mode: "duotone", primaryColor: "#123456", secondaryColor: "#abcdef", opacity: 75 });
  const afterEdit = api.byId("icon");
  const reopened = getSharedIconStyle(resolveIconTargets([afterEdit]));
  assert.deepEqual(reopened, { mode: "duotone", primaryColor: "#123456", secondaryColor: "#abcdef", opacity: 75 });
  api.undo();
  assert.equal(api.byId("icon").fileId, "f-orig");
  api.redo();
  assert.equal(api.byId("icon").customData.iconStyle.primaryColor, "#123456");
});

test("per-icon isolation and mixed selections: only Essential icons change, excluded elements stay byte-for-byte identical", async () => {
  const awsEl = imageEl("aws", "f-aws", meta("aws"));
  const imported = imageEl("imp", "f-imp", { diagramIcon: true, iconId: "u", iconMetadata: { schemaVersion: 1, source: "custom", iconId: "u", format: "svg" } });
  const otherEssential = imageEl("icon2", "f-orig", essential);
  const api = createFakeApi({
    elements: [imageEl("icon", "f-orig", essential), otherEssential, awsEl, imported, shapeEl("box")],
    files: { "f-orig": svgFile("f-orig", FILL_STROKE), "f-aws": svgFile("f-aws", FILL_STROKE), "f-imp": svgFile("f-imp", FILL_STROKE) },
  });
  const before = JSON.stringify(["aws", "imp", "box"].map((id) => api.byId(id)));
  await run(api, ["icon", "aws", "imp", "box"], { mode: "monochrome", primaryColor: "#ff00ff", secondaryColor: null, opacity: 30 });
  assert.equal(JSON.stringify(["aws", "imp", "box"].map((id) => api.byId(id))), before);
  assert.equal(api.byId("icon").opacity, 30);
  assert.equal(api.byId("icon2").opacity, 100, "an unselected Essential icon is isolated");
  assert.equal(api.byId("icon2").fileId, "f-orig");
});
