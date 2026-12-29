// The options bar for icons: what it shows, and one click that colors several icons (and shapes) in one undo step.
import test from "node:test";
import assert from "node:assert/strict";
import { applyIconStyleToSelection, readTargetStyle } from "../iconCanvasAdapter.js";
import { ICON_INK, ICON_RESTORE_PATCH, iconBarState, iconColorPatch, iconWidthPatch } from "../iconBarModel.js";
import { dataUrlToText } from "../iconStylePersistence.js";
import { CAPTURE, createFakeApi, imageEl, shapeEl, svgFile } from "./fakeApi.js";

const meta = (source, extra = {}) => ({ iconId: `${source}-x`, iconMetadata: { schemaVersion: 1, source, iconId: `${source}-x`, format: "svg", ...extra } });
const LINE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#1e1e1e" stroke-width="1.6"><path d="M4 4h16"/></svg>';
const COLORFUL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#b57cff" d="M0 0h9v9z"/><path fill="#00ff00" d="M9 9h9v9z"/></svg>';
const UNSAFE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>1</script><rect width="9" height="9"/></svg>';
const scene = () => createFakeApi({
  elements: [imageEl("line", "bar-line", meta("basic")), imageEl("line2", "bar-line", meta("basic")), imageEl("color", "bar-color", meta("eraser")), shapeEl("box")],
  files: { "bar-line": svgFile("bar-line", LINE), "bar-color": svgFile("bar-color", COLORFUL), "bar-bad": svgFile("bar-bad", UNSAFE) },
});
const apply = (api, ids, patch, others) => applyIconStyleToSelection({
  api, selectedElements: ids.map(api.byId), others, ...CAPTURE, now: 5000, random: () => 0.5,
  style: (target) => { const style = readTargetStyle(target); const change = patch(style, target.element.customData); return change && { ...style, ...change }; },
});
const state = (api, ...ids) => iconBarState(ids.map(api.byId), api.getFiles());
const svg = (api, id) => dataUrlToText(api.getFiles()[api.byId(id).fileId].dataURL);

test("a fresh line icon shows as black with its line width; one with several colors shows no color and no width", () => {
  const api = scene();
  assert.deepEqual(state(api, "line"), { canRecolor: true, color: ICON_INK, width: 1.5, canRestore: false });
  assert.deepEqual(state(api, "color"), { canRecolor: true, color: "", width: null, canRestore: false });
  assert.deepEqual(iconBarState([imageEl("bad", "bar-bad", meta("eraser"))], api.getFiles()), { canRecolor: false, color: "", width: null, canRestore: false });
  assert.equal(iconBarState([imageEl("late", "bar-late", meta("basic"))], {}).canRecolor, false, "its file is still loading");
  assert.equal(iconBarState([imageEl("late", "bar-late", meta("basic"))], { "bar-late": svgFile("bar-late", LINE) }).canRecolor, true);
});

test("one color for several icons and the shape beside them is one undo step", async () => {
  const api = scene();
  await apply(api, ["line", "line2"], () => iconColorPatch("#E05252"), { ids: new Set(["box"]), transform: (element) => ({ ...element, strokeColor: "#e05252" }) });
  assert.equal(api.state.updates, 1);
  for (const id of ["line", "line2"]) assert.match(svg(api, id), /stroke="#e05252"/);
  assert.equal(api.byId("box").strokeColor, "#e05252");
  assert.equal(api.byId("box").version, 2);
  assert.equal(state(api, "line").color, "#e05252");
  api.undo();
  assert.equal(api.byId("line").fileId, "bar-line");
  assert.equal(api.byId("box").strokeColor, "#1e1e1e");
});

test("opacity and width keep what differs between the icons", async () => {
  const api = scene();
  await apply(api, ["line"], () => iconColorPatch("#2b79c2"));
  await apply(api, ["line", "line2", "color"], () => ({ opacity: 40 }));
  await apply(api, ["line", "line2", "color"], (style, data) => iconWidthPatch(style, data, 3));
  assert.deepEqual(["line", "line2", "color"].map((id) => state(api, id).color), ["#2b79c2", ICON_INK, ""]);
  assert.deepEqual(["line", "line2", "color"].map((id) => api.byId(id).opacity), [40, 40, 40]);
  assert.match(svg(api, "line"), /stroke-width="3"/);
  assert.equal(api.byId("color").fileId, "bar-color");
  await apply(api, ["line"], () => iconColorPatch("#3a9663"));
  assert.match(svg(api, "line"), /stroke-width="3"/, "a new color keeps the width");
});

test("two-colored icons from before stay as they are until a color is picked", async () => {
  const api = scene();
  await apply(api, ["line"], () => ({ mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" }));
  await apply(api, ["line"], () => ({ opacity: 50 }));
  assert.equal(readTargetStyle({ kind: "image", element: api.byId("line") }).mode, "duotone");
  await apply(api, ["line"], () => iconColorPatch("#d9820b"));
  const style = readTargetStyle({ kind: "image", element: api.byId("line") });
  assert.deepEqual([style.mode, style.primaryColor, style.secondaryColor, style.opacity], ["monochrome", "#d9820b", null, 50]);
});

test("an icon with colors of its own can go back to them", async () => {
  const api = scene();
  await apply(api, ["color"], () => iconColorPatch("#1e1e1e"));
  assert.equal(state(api, "color").canRestore, true);
  await apply(api, ["color"], () => ICON_RESTORE_PATCH);
  assert.equal(api.byId("color").fileId, "bar-color");
  assert.equal(state(api, "color").canRestore, false);
  await apply(api, ["line"], () => iconColorPatch("#e05252"));
  assert.equal(state(api, "line").canRestore, false, "for a black icon the black swatch does it");
  assert.equal(iconColorPatch("red"), null);
});
