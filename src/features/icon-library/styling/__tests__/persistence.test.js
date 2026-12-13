import test from "node:test";
import assert from "node:assert/strict";
import { applyIconStyleToSelection } from "../iconCanvasAdapter.js";
import { readIconStyle, readOriginalArtwork, captureOriginalImage, originalToFileData, dataUrlToText, svgToDataUrl, withStyleData, ORIGINAL_SVG_EMBED_LIMIT } from "../iconStylePersistence.js";
import { createCloudDocument } from "../../../workspace/cloudDocument.js";
import { parseSvg } from "../svgParser.js";
import { createFakeApi, svgFile, imageEl, shapeEl, CAPTURE } from "./fakeApi.js";
import { FILL_STROKE } from "./helpers.js";

const P = "#059669"; const S = "#334155";
const DUO = { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 80 };
const icon = (id, fileId) => imageEl(id, fileId, { diagramIcon: true, iconId: "essentials-user", iconName: "User", iconCategory: "Essentials", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "essentials-user", format: "svg" } });
const style = (api, ids, st) => applyIconStyleToSelection({ api, selectedElements: ids.map((i) => api.byId(i)), style: st, ...CAPTURE });
// What local/cloud save + reload does: only files referenced by live elements survive, everything is JSON.
const saveAndReload = (api) => {
  const doc = JSON.parse(JSON.stringify(createCloudDocument({ api, elements: api.getSceneElements(), appState: {} })));
  return createFakeApi({ elements: doc.elements, files: doc.files });
};
const clone = (el, id) => JSON.parse(JSON.stringify({ ...el, id }));

test("cloud save + reload keeps the styled file, the style, and the (otherwise unreferenced) original", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  const styledId = api.byId("a").fileId;
  const doc = createCloudDocument({ api, elements: api.getSceneElements(), appState: {} });
  assert.deepEqual(Object.keys(doc.files), [styledId], "cloud keeps only referenced files - the original file is NOT saved");
  const reloaded = saveAndReload(api);
  assert.equal(reloaded.byId("a").fileId, styledId);
  assert.equal(reloaded.getFiles()[styledId].mimeType, "image/svg+xml");
  assert.equal(reloaded.getFiles().orig, undefined);
  assert.deepEqual(readIconStyle(reloaded.byId("a").customData), { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 80 });
  assert.equal(reloaded.byId("a").opacity, 80);
});

test("reset after reload restores the original artwork from the embedded copy - no network, no cache", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  const reloaded = saveAndReload(api);
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("network used"); };
  try {
    await style(reloaded, ["a"], { mode: "original", opacity: 100 });
  } finally { globalThis.fetch = realFetch; }
  const el = reloaded.byId("a");
  assert.equal(el.fileId, "orig");
  const file = reloaded.getFiles().orig;
  assert.ok(file, "original re-registered through addFiles");
  assert.equal(dataUrlToText(file.dataURL), FILL_STROKE, "byte-identical original source");
  assert.equal(file.mimeType, "image/svg+xml");
  assert.equal(el.customData.iconOriginal, undefined);
  // and it survives another save/reload
  const again = saveAndReload(reloaded);
  assert.equal(again.byId("a").fileId, "orig");
});

test("restyling after reload works (original recovered from the element)", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], { mode: "monochrome", primaryColor: P, opacity: 100 });
  const reloaded = saveAndReload(api);
  await style(reloaded, ["a"], DUO);
  const text = dataUrlToText(reloaded.getFiles()[reloaded.byId("a").fileId].dataURL);
  assert.ok(text.includes(S));
  assert.ok(text.includes('viewBox="0 0 24 24"'));
});

test("duplicate and copy/paste: the copy carries its own original; styling one never changes the other", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  const pasted = clone(api.byId("a"), "a-copy");
  api.state.elements = [...api.state.elements, pasted]; // same fileId: Excalidraw clipboard carries the file
  assert.equal(pasted.fileId, api.byId("a").fileId);
  await style(api, ["a-copy"], { mode: "monochrome", primaryColor: "#ff0000", opacity: 100 });
  assert.notEqual(api.byId("a-copy").fileId, api.byId("a").fileId);
  assert.deepEqual(readIconStyle(api.byId("a").customData), { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 80 });
  await style(api, ["a-copy"], { mode: "original" });
  assert.equal(api.byId("a-copy").fileId, "orig");
  assert.equal(api.byId("a").fileId.startsWith("icon-style-"), true);
});

test("pasting into a fresh document (no original file anywhere) still resets cleanly", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  const styledId = api.byId("a").fileId;
  const target = createFakeApi({ elements: [clone(api.byId("a"), "pasted")], files: { [styledId]: api.getFiles()[styledId] } });
  await style(target, ["pasted"], { mode: "original" });
  assert.equal(target.byId("pasted").fileId, "orig");
  assert.ok(target.getFiles().orig);
});

test("group / ungroup change groupIds only; styling and targets are unaffected", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig"), shapeEl("s")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  api.state.elements = api.state.elements.map((e) => ({ ...e, groupIds: ["g1"], version: e.version + 1 }));
  assert.deepEqual(readIconStyle(api.byId("a").customData).mode, "duotone");
  await style(api, ["a"], { mode: "original" });
  assert.equal(api.byId("a").fileId, "orig");
  assert.deepEqual(api.byId("a").groupIds, ["g1"]);
  api.state.elements = api.state.elements.map((e) => ({ ...e, groupIds: [] }));
  assert.equal(readOriginalArtwork(api.byId("a").customData), null);
});

test("export prerequisites: every image element resolves to a real, well-formed, same-size SVG file", async () => {
  const api = createFakeApi({ elements: [icon("a", "orig"), icon("b", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await style(api, ["a"], DUO);
  for (const el of api.getSceneElements()) {
    const file = api.getFiles()[el.fileId];
    assert.ok(file, `${el.id} has a registered file`);
    assert.match(file.dataURL, /^data:image\/svg\+xml;base64,/);
    const parsed = parseSvg(dataUrlToText(file.dataURL));
    assert.equal(parsed.ok, true);
    assert.equal(parsed.root.attrs.viewBox, "0 0 24 24");
    assert.equal(parsed.root.attrs.width, "48");
  }
  assert.notEqual(api.byId("a").fileId, api.byId("b").fileId);
});

test("no original source file is ever overwritten across a long sequence of operations", async () => {
  const original = svgFile("orig", FILL_STROKE);
  const snapshot = JSON.stringify(original);
  const api = createFakeApi({ elements: [icon("a", "orig"), icon("b", "orig")], files: { orig: original } });
  for (const st of [DUO, { mode: "monochrome", primaryColor: "#123456", opacity: 100 }, { mode: "original" }, DUO]) await style(api, ["a", "b"], st);
  assert.equal(JSON.stringify(api.getFiles().orig), snapshot);
});

test("embedded original: captured once, restorable, size-limited, raster supported", () => {
  const svgCap = captureOriginalImage({ fileId: "f", file: svgFile("f", FILL_STROKE), opacity: 100 });
  assert.equal(svgCap.format, "svg");
  assert.equal(svgCap.svg, FILL_STROKE);
  const restored = originalToFileData(svgCap, 7);
  assert.equal(restored.id, "f");
  assert.equal(dataUrlToText(restored.dataURL), FILL_STROKE);
  const big = `<svg xmlns="http://www.w3.org/2000/svg">${"<g/>".repeat(ORIGINAL_SVG_EMBED_LIMIT)}</svg>`;
  assert.equal(captureOriginalImage({ fileId: "f", file: { dataURL: svgToDataUrl(big), mimeType: "image/svg+xml" } }), null);
  const raster = captureOriginalImage({ fileId: "p", file: { dataURL: "data:image/png;base64,AAAA", mimeType: "image/png" } });
  assert.equal(raster.format, "raster");
  assert.equal(originalToFileData(raster).dataURL, "data:image/png;base64,AAAA");
  assert.equal(captureOriginalImage({ fileId: "p", file: null }), null);
});

test("unicode SVG survives the data-URL round trip", () => {
  const text = '<svg xmlns="http://www.w3.org/2000/svg"><title>Zürich – 東京 ✓</title></svg>';
  assert.equal(dataUrlToText(svgToDataUrl(text)), text);
  assert.equal(dataUrlToText("data:image/svg+xml;utf8,%3Csvg%2F%3E"), "<svg/>");
  assert.equal(dataUrlToText("nope"), null);
});

test("withStyleData preserves every unrelated customData key and normalises style", () => {
  const cd = { diagramIcon: true, iconId: "x", awsResource: { a: 1 }, custom: [1, 2] };
  const next = withStyleData(cd, { mode: "bogus", primaryColor: "nope", opacity: 500 }, null);
  assert.deepEqual({ ...next, iconStyle: undefined }, { ...cd, iconStyle: undefined });
  assert.deepEqual(next.iconStyle, { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(cd.iconStyle, undefined, "input not mutated");
});
