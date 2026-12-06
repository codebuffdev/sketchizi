import test from "node:test";
import assert from "node:assert/strict";
import { applyIconStyleToSelection, resolveIconTargets, getSharedIconStyle, nativeShapeColors } from "../iconCanvasAdapter.js";
import { getIconTargetKind, classifyElementTarget } from "../iconClassifier.js";
import { readIconStyle, readOriginalArtwork, dataUrlToText, svgToDataUrl } from "../iconStylePersistence.js";
import { styledFileId } from "../iconStyleService.js";
import { CUSTOM_KEY } from "../../../system-design/sceneModel.js";
import { createFakeApi, svgFile, imageEl, shapeEl, CAPTURE } from "./fakeApi.js";
import { FILL_STROKE, FILL_ONLY, CSS_CLASSES } from "./helpers.js";
import { parseSvg, walkElements } from "../svgParser.js";

const P = "#059669"; const S = "#334155";
const MONO = { mode: "monochrome", primaryColor: P, opacity: 100 };
const DUO = { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 100 };

const eraser = (id, fileId, extra = {}) => imageEl(id, fileId, { diagramIcon: true, iconId: "essentials-user", iconName: "User", iconCategory: "Essentials", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "essentials-user", format: "svg" }, iconStyle: { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 }, ...extra });
const awsCard = (rid, fileId) => ([
  shapeEl(`${rid}-box`, { customData: { diagramIcon: true, awsResource: { awsResourceId: rid }, awsResourcePart: "container" } }),
  imageEl(`${rid}-icon`, fileId, { diagramIcon: true, iconId: "aws-lambda", awsResource: { awsResourceId: rid, name: "fn" }, awsResourcePart: "icon" }),
  { ...shapeEl(`${rid}-name`, { type: "text", text: "fn" }), customData: { diagramIcon: true, awsResource: { awsResourceId: rid }, awsResourcePart: "name" } },
]);
const fill = (api, id) => {
  const file = api.getFiles()[api.byId(id).fileId];
  const parsed = parseSvg(dataUrlToText(file.dataURL));
  return [...walkElements(parsed.root)].filter((e) => e.name !== "svg" && e.attrs).map((e) => `${e.attrs.fill ?? "-"}|${e.attrs.stroke ?? "-"}`);
};
const run = (api, ids, style, extra = {}) => applyIconStyleToSelection({ api, selectedElements: ids.map((id) => api.byId(id)), style, ...CAPTURE, now: 5000, random: () => 0.5, ...extra });

test("eligibility is Essential-category only, decided by metadata (never by id, filename or artwork)", () => {
  // Essential: canonical metadata, and legacy documents that only carry the old category fields.
  assert.equal(getIconTargetKind(eraser("a", "f")), "image");
  assert.equal(getIconTargetKind(imageEl("legacy-cat", "f", { diagramIcon: true, iconId: "old", iconCategory: "Eraser Icons" })), "image", "legacy iconCategory");
  assert.equal(getIconTargetKind(imageEl("legacy-src", "f", { diagramIcon: true, iconId: "old", iconSource: "eraser" })), "image", "legacy iconSource");
  // Not eligible: every other library, imports, and anything whose category is unknown.
  assert.equal(getIconTargetKind(awsCard("r", "f")[1]), null, "AWS");
  assert.equal(getIconTargetKind(imageEl("aws-meta", "f", { diagramIcon: true, iconMetadata: { schemaVersion: 1, source: "aws", iconId: "x", format: "svg" } })), null);
  assert.equal(getIconTargetKind(imageEl("k", "f", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k" }, kubernetesResourcePart: "icon" })), null, "Kubernetes");
  assert.equal(getIconTargetKind(imageEl("net", "f", { diagramIcon: true, networkingResource: { networkingResourceId: "n" }, networkingResourcePart: "icon" })), null, "Networking");
  assert.equal(getIconTargetKind(imageEl("custom", "f", { iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format: "svg" } })), null, "imported SVG");
  assert.equal(getIconTargetKind(imageEl("custom-png", "f", { iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format: "png" } })), null, "imported PNG/JPEG");
  assert.equal(getIconTargetKind(imageEl("legacy", "f", { diagramIcon: true, iconId: "old" })), null, "legacy image with no category metadata fails closed");
  assert.equal(getIconTargetKind(imageEl("photo", "f", {})), null, "plain images are not icons");
  // Metadata wins over fragile signals in BOTH directions.
  assert.equal(getIconTargetKind(imageEl("e-aws-id", "f", { diagramIcon: true, iconId: "aws-lambda", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "aws-lambda", format: "svg" } })), "image", "an Essential icon whose id starts with aws is still Essential");
  assert.equal(getIconTargetKind(imageEl("a-ess-id", "f", { diagramIcon: true, iconId: "essentials-user", iconMetadata: { schemaVersion: 1, source: "aws", iconId: "essentials-user", format: "svg" } })), null, "an id that looks Essential does not make an AWS icon Essential");
  // Native primitives keep their own formatting; they never become eligible through the Essential rule.
  assert.equal(getIconTargetKind(shapeEl("s")), null);
  assert.equal(getIconTargetKind(shapeEl("t", { type: "text", customData: { editableTemplate: true } })), null);
  assert.equal(getIconTargetKind(shapeEl("u", { customData: { editableTemplate: true, iconSource: "uml" } })), null, "UML");
  assert.equal(getIconTargetKind(shapeEl("m", { customData: { editableTemplate: true, iconSource: "mindmap" } })), null, "Mind Map");
  assert.equal(getIconTargetKind(shapeEl("u2", { customData: { editableTemplate: true, iconSource: "eraser", iconCategory: "Eraser Icons" } })), null, "editable templates are never Essential images");
  assert.equal(getIconTargetKind(shapeEl("g", { customData: { networkingResourcePart: "glyph", networkingResource: { networkingResourceId: "n" } } })), null, "Networking glyph");
  assert.equal(getIconTargetKind(shapeEl("n", { customData: { [CUSTOM_KEY]: { role: "node", meta: {} } } })), null, "System Design node");
  assert.equal(getIconTargetKind(imageEl("d", "f", { diagramIcon: true, iconCategory: "Eraser Icons" }, { isDeleted: true })), null);
  assert.equal(classifyElementTarget(eraser("a", "f")).source, "eraser");
  assert.equal(classifyElementTarget(awsCard("r", "f")[1]), null);
});

test("selecting an AWS card (container, icon or label) offers no styling target at all", () => {
  const scene = awsCard("r1", "f1");
  for (const pick of scene) assert.deepEqual(resolveIconTargets([pick], scene), []);
  assert.deepEqual(resolveIconTargets(scene, scene), [], "whole-card selection");
  assert.deepEqual(resolveIconTargets([shapeEl("x")], scene), []);
});

test("single icon: new content-derived file, only that element changes, shared original untouched", async () => {
  const f = svgFile("shared-file", FILL_STROKE);
  const a = eraser("a", "shared-file"); const b = eraser("b", "shared-file");
  const other = shapeEl("rect");
  const api = createFakeApi({ elements: [a, b, other], files: { "shared-file": f } });
  const before = JSON.stringify(api.getFiles()["shared-file"]);
  const outcome = await run(api, ["a"], DUO);
  assert.equal(outcome.committed, true);
  assert.equal(api.state.updates, 1);
  assert.equal(api.byId("b"), b, "identical icon is the same object (unchanged)");
  assert.equal(api.byId("rect"), other);
  const styled = api.byId("a");
  assert.notEqual(styled.fileId, "shared-file");
  assert.match(styled.fileId, /^icon-style-/);
  assert.equal(JSON.stringify(api.getFiles()["shared-file"]), before, "original file is never overwritten");
  assert.deepEqual(fill(api, "a"), [`${P}|-`, `none|${S}`]);
  assert.equal(styled.version, 4);
  assert.equal(styled.versionNonce, Math.floor(0.5 * 2147483647));
  assert.equal(styled.updated, 5000);
  for (const key of ["x", "y", "width", "height", "angle", "groupIds", "status", "type"]) assert.deepEqual(styled[key], a[key], key);
  assert.equal(styled.customData.iconId, "essentials-user");
  assert.equal(styled.customData.iconName, "User");
  assert.equal(styled.customData.diagramIcon, true);
  assert.deepEqual(styled.customData.iconMetadata, a.customData.iconMetadata);
  assert.deepEqual(readIconStyle(styled.customData), { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 100 });
  assert.equal(readOriginalArtwork(styled.customData).fileId, "shared-file");
});

test("AWS / Kubernetes / Networking icons keep their original artwork: styling, opacity and reset are all no-ops", async () => {
  const aws = awsCard("r9", "aws-file");
  const k8s = imageEl("k1", "k-file", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k1" }, kubernetesResourcePart: "icon" });
  const net = imageEl("n1", "n-file", { diagramIcon: true, networkingResource: { networkingResourceId: "n1" }, networkingResourcePart: "icon" });
  const files = { "aws-file": svgFile("aws-file", FILL_STROKE), "k-file": svgFile("k-file", FILL_ONLY), "n-file": svgFile("n-file", FILL_ONLY) };
  const api = createFakeApi({ elements: [...aws, k8s, net], files });
  const scene = [...api.state.elements]; const filesBefore = JSON.stringify(api.getFiles());
  for (const style of [MONO, DUO, { ...MONO, opacity: 40 }, { mode: "original", opacity: 55 }, { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 }]) {
    const outcome = await run(api, ["r9-box", "r9-icon", "r9-name", "k1", "n1"], style);
    assert.equal(outcome.targets, 0);
    assert.equal(outcome.committed, false);
  }
  assert.equal(api.state.updates, 0, "the scene is never touched");
  assert.deepEqual(api.state.elements, scene);
  scene.forEach((el, i) => assert.equal(api.state.elements[i], el, `${el.id} is the very same object`));
  assert.equal(JSON.stringify(api.getFiles()), filesBefore, "no files are registered");
});

test("mixed selection: only Essential icons are styled; every excluded element is left untouched (one undo step)", async () => {
  const aws = awsCard("r2", "f-aws");
  const k8s = imageEl("k1", "f-k8s", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k1" }, kubernetesResourcePart: "icon" });
  const imported = imageEl("imp", "f-imp", { iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format: "svg" } });
  const uml = shapeEl("uml", { customData: { diagramIcon: true, editableTemplate: true, iconId: "uml-class", iconSource: "uml" } });
  const sd = shapeEl("sd", { customData: { [CUSTOM_KEY]: { role: "node", meta: { kind: "load-balancer" } } } });
  const em1 = eraser("e1", "f-e"); const em2 = eraser("e2", "f-e2");
  const rect = shapeEl("plain");
  const api = createFakeApi({ elements: [...aws, k8s, imported, uml, sd, em1, em2, rect], files: { "f-aws": svgFile("f-aws", FILL_STROKE), "f-k8s": svgFile("f-k8s", FILL_ONLY), "f-imp": svgFile("f-imp", FILL_ONLY), "f-e": svgFile("f-e", CSS_CLASSES), "f-e2": svgFile("f-e2", FILL_STROKE) } });
  const excluded = ["r2-box", "r2-icon", "r2-name", "k1", "imp", "uml", "sd", "plain"];
  const before = new Map(excluded.map((id) => [id, api.byId(id)]));
  const ids = [...excluded, "e1", "e2"];
  assert.deepEqual(resolveIconTargets(ids.map((id) => api.byId(id)), api.getSceneElements()).map((t) => t.element.id).sort(), ["e1", "e2"]);
  const outcome = await run(api, ids, MONO);
  assert.equal(outcome.targets, 2, "mixed-selection rule: Essential members are styled, the rest are ignored");
  assert.equal(outcome.results.filter((r) => r.ok).length, 2);
  assert.equal(api.state.updates, 1, "one updateScene call");
  assert.equal(api.state.history.length, 1, "one history entry");
  for (const [id, el] of before) assert.equal(api.byId(id), el, `${id} untouched (same object)`);
  for (const id of ["e1", "e2"]) assert.equal(readIconStyle(api.byId(id).customData).primaryColor, P, id);
  // Reset on the same mixed selection still only touches Essential members.
  await run(api, ids, { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  for (const [id, el] of before) assert.equal(api.byId(id), el, `${id} untouched by reset`);
  assert.equal(api.byId("e1").fileId, "f-e");
  api.undo(); api.undo();
  assert.equal(api.byId("e1").fileId, "f-e");
  assert.equal(readIconStyle(api.byId("e1").customData).mode, "original");
  api.redo();
  assert.match(api.byId("e1").fileId, /^icon-style-/);
  assert.ok(api.getFiles()[api.byId("e1").fileId], "styled file stays registered across undo/redo");
});

test("identical styled output is deduplicated; different output gets a different id", async () => {
  const f = svgFile("same", FILL_STROKE);
  const api = createFakeApi({ elements: [eraser("a", "same"), eraser("b", "same"), eraser("c", "same")], files: { same: f } });
  await run(api, ["a", "b"], MONO);
  assert.equal(api.byId("a").fileId, api.byId("b").fileId);
  assert.equal(api.state.addFilesCalls.flat().length, 1, "one cache entry for two identical results");
  await run(api, ["c"], DUO);
  assert.notEqual(api.byId("c").fileId, api.byId("a").fileId);
  await run(api, ["c"], MONO);
  assert.equal(api.byId("c").fileId, api.byId("a").fileId);
  assert.equal(api.state.addFilesCalls.flat().length, 2, "re-using an existing styled file adds nothing");
});

test("styled file ids never overwrite a different existing file", async () => {
  const content = "<svg/>"; const url = svgToDataUrl(content);
  const id1 = await styledFileId(content, url, {});
  const id2 = await styledFileId(content, url, { [id1]: { dataURL: "data:other" } });
  assert.notEqual(id1, id2);
  assert.equal(await styledFileId(content, url, { [id1]: { dataURL: url } }), id1);
});

test("restyling derives from the ORIGINAL, never from the previously styled file", async () => {
  const api = createFakeApi({ elements: [eraser("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
  await run(api, ["a"], MONO);
  await run(api, ["a"], DUO);
  assert.deepEqual(fill(api, "a"), [`${P}|-`, `none|${S}`], "fill-only path keeps no stroke: duotone came from original, not from the monochrome output");
  await run(api, ["a"], { mode: "monochrome", primaryColor: "#ff00ff" });
  assert.equal(readOriginalArtwork(api.byId("a").customData).fileId, "orig");
  assert.deepEqual(fill(api, "a"), ["#ff00ff|-", "none|#ff00ff"]);
});

test("reset restores the original file id and metadata, needs no network, and removes the embedded copy", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("network used"); };
  try {
    const api = createFakeApi({ elements: [eraser("a", "orig")], files: { orig: svgFile("orig", FILL_STROKE) } });
    await run(api, ["a"], DUO);
    await run(api, ["a"], { mode: "original", opacity: 100 });
    const el = api.byId("a");
    assert.equal(el.fileId, "orig");
    assert.equal(el.opacity, 100);
    assert.deepEqual(readIconStyle(el.customData), { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
    assert.equal(el.customData.iconOriginal, undefined);
    assert.equal(el.customData.iconId, "essentials-user");
  } finally { globalThis.fetch = realFetch; }
});

test("unsupported artwork fails safely: element, file and mode unchanged; opacity still works", async () => {
  const evil = `<svg xmlns="http://www.w3.org/2000/svg"><script>1</script><rect width="1" height="1"/></svg>`;
  const api = createFakeApi({ elements: [eraser("a", "bad")], files: { bad: svgFile("bad", evil) } });
  const before = api.byId("a");
  const outcome = await run(api, ["a"], DUO);
  assert.equal(outcome.committed, false);
  assert.equal(outcome.results[0].ok, false);
  assert.match(outcome.results[0].reason, /not allowed/);
  assert.equal(api.byId("a"), before);
  assert.equal(api.state.updates, 0);
  assert.deepEqual(Object.keys(api.getFiles()), ["bad"]);
  const opacity = await run(api, ["a"], { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 40 });
  assert.equal(opacity.results[0].ok, false);
  assert.equal(api.byId("a").opacity, 40);
  assert.equal(api.byId("a").fileId, "bad");
  assert.equal(readIconStyle(api.byId("a").customData).mode, "original", "mode stays original when the transform failed");
});

test("a failing icon does not block the others in a multi-selection", async () => {
  const evil = `<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>`;
  const api = createFakeApi({ elements: [eraser("good", "g"), eraser("bad", "b")], files: { g: svgFile("g", FILL_ONLY), b: svgFile("b", evil) } });
  const outcome = await run(api, ["good", "bad"], MONO);
  assert.equal(outcome.committed, true);
  assert.match(api.byId("good").fileId, /^icon-style-/);
  assert.equal(api.byId("bad").fileId, "b");
  assert.equal(outcome.results.find((r) => r.id === "bad").ok, false);
});

test("raster fail-safe on an Essential element: monochrome PNG tints, multicolour PNG and JPEG keep artwork but accept opacity; duotone refused", async () => {
  const mono = { decode: async () => ({ width: 2, height: 1, data: Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 0]) }), encode: async ({ data }) => `data:image/png;base64,T${data.length}` };
  const multi = { decode: async () => ({ width: 2, height: 1, data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 255, 255]) }), encode: async () => "x" };
  const png = (id) => ({ id, dataURL: "data:image/png;base64,AAAA", mimeType: "image/png", created: 1, lastRetrieved: 1 });
  const el = (id, fid) => eraser(id, fid); // eligibility is category-based; this exercises the raster fail-safe path of an Essential element
  let api = createFakeApi({ elements: [el("p", "pf")], files: { pf: png("pf") } });
  assert.equal((await run(api, ["p"], MONO, { io: mono })).committed, true);
  assert.equal(api.getFiles()[api.byId("p").fileId].mimeType, "image/png");
  assert.equal(readOriginalArtwork(api.byId("p").customData).format, "raster");
  assert.equal((await run(api, ["p"], DUO, { io: mono })).results[0].ok, false);
  await run(api, ["p"], { mode: "original" }, { io: mono });
  assert.equal(api.byId("p").fileId, "pf");

  api = createFakeApi({ elements: [el("m", "mf")], files: { mf: png("mf") } });
  const r = await run(api, ["m"], { ...MONO, opacity: 60 }, { io: multi });
  assert.equal(r.results[0].ok, false);
  assert.equal(api.byId("m").fileId, "mf");
  assert.equal(api.byId("m").opacity, 60);

  api = createFakeApi({ elements: [el("j", "jf")], files: { jf: { id: "jf", dataURL: "data:image/jpeg;base64,AAAA", mimeType: "image/jpeg" } } });
  const j = await run(api, ["j"], { ...MONO, opacity: 70 }, { io: mono });
  assert.equal(j.results[0].ok, false);
  assert.equal(api.byId("j").fileId, "jf");
  assert.equal(api.byId("j").opacity, 70);
});

test("UML / Mind Map editable templates keep native formatting: Icon Appearance never touches them", async () => {
  const mk = (id, source, extra) => shapeEl(id, { groupIds: ["grp"], customData: { diagramIcon: true, editableTemplate: true, iconId: `${source}-x`, iconSource: source }, ...extra });
  const scene = [mk("box", "uml", { strokeColor: "#3267b2", backgroundColor: "#eff6ff" }), mk("mind", "mindmap"), { ...mk("label", "uml", { type: "text" }), text: "Class" }];
  const api = createFakeApi({ elements: scene });
  for (const style of [MONO, DUO, { mode: "original", opacity: 30 }]) await run(api, ["box", "mind", "label"], style);
  scene.forEach((el) => assert.equal(api.byId(el.id), el, `${el.id} untouched`));
  assert.equal(api.state.updates, 0);
  // The pure native colour mapper is retained for existing callers.
  assert.deepEqual(nativeShapeColors({ strokeColor: "#000", backgroundColor: "#000" }, { mode: "monochrome", primaryColor: P }), { strokeColor: P, backgroundColor: P });
});

test("Networking glyph parts, cards and labels are never styled", async () => {
  const container = shapeEl("c", { customData: { diagramIcon: true, networkingResource: { networkingResourceId: "n1" }, networkingResourcePart: "container" }, backgroundColor: "#fff" });
  const glyph = shapeEl("g", { type: "ellipse", strokeColor: "#2563a6", backgroundColor: "#eaf3ff", customData: { diagramIcon: true, networkingResource: { networkingResourceId: "n1" }, networkingResourcePart: "glyph", iconMetadata: { schemaVersion: 1, source: "networking", iconId: "vpc", format: "native" } } });
  const api = createFakeApi({ elements: [container, glyph] });
  await run(api, ["c", "g"], MONO);
  assert.equal(api.byId("c"), container);
  assert.equal(api.byId("g"), glyph);
  assert.equal(api.state.updates, 0);
});

test("System Design nodes keep their own native behaviour: Icon Appearance never writes their meta", async () => {
  const node = shapeEl("sd", { customData: { [CUSTOM_KEY]: { role: "node", meta: { kind: "load-balancer", label: "API" } } } });
  const api = createFakeApi({ elements: [node] });
  await run(api, ["sd"], MONO);
  assert.equal(api.byId("sd"), node);
  assert.equal(api.state.updates, 0);
});

test("stale plans never clobber a concurrent edit", async () => {
  const api = createFakeApi({ elements: [eraser("a", "o")], files: { o: svgFile("o", FILL_ONLY) } });
  const targets = resolveIconTargets([api.byId("a")], api.getSceneElements());
  const { planIconStyleUpdate, commitIconStylePlan } = await import("../iconCanvasAdapter.js");
  const plan = await planIconStyleUpdate({ targets, files: api.getFiles(), style: MONO });
  const edited = { ...api.byId("a"), x: 999, version: 4 };
  api.state.elements = [edited];
  const result = commitIconStylePlan(api, plan, CAPTURE);
  assert.equal(result.committed, false);
  assert.equal(api.byId("a").x, 999);
});

test("shared style for the toolbar reflects the first target and element.opacity", () => {
  assert.deepEqual(getSharedIconStyle([]), { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  const el = { ...eraser("a", "f"), opacity: 35 };
  assert.equal(getSharedIconStyle([{ kind: "image", element: el }]).opacity, 35);
});

test("imported SVG / PNG / JPEG keep original artwork even when tagged as icons", async () => {
  const meta = (format) => ({ iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format } });
  const png = { id: "pf", dataURL: "data:image/png;base64,AAAA", mimeType: "image/png", created: 1, lastRetrieved: 1 };
  const jpg = { id: "jf", dataURL: "data:image/jpeg;base64,AAAA", mimeType: "image/jpeg", created: 1, lastRetrieved: 1 };
  const elements = [imageEl("svg", "sf", meta("svg")), imageEl("png", "pf", meta("png")), imageEl("jpg", "jf", meta("png")), imageEl("legacy-import", "sf", { diagramIcon: true, iconId: null, iconCategory: "Imported" })];
  const api = createFakeApi({ elements, files: { sf: svgFile("sf", FILL_STROKE), pf: png, jf: jpg } });
  for (const style of [MONO, DUO, { ...MONO, opacity: 50 }]) {
    const outcome = await run(api, elements.map((e) => e.id), style);
    assert.equal(outcome.targets, 0);
  }
  elements.forEach((el) => assert.equal(api.byId(el.id), el));
  assert.equal(api.state.updates, 0);
});

test("Essential: monochrome, duotone, opacity and Reset round-trip to the exact original artwork", async () => {
  const original = svgFile("orig", FILL_STROKE);
  const api = createFakeApi({ elements: [eraser("a", "orig")], files: { orig: original } });
  const originalJson = JSON.stringify(original);
  assert.equal((await run(api, ["a"], MONO)).committed, true);
  assert.deepEqual(fill(api, "a"), [`${P}|-`, `none|${P}`]);
  assert.equal((await run(api, ["a"], DUO)).committed, true);
  assert.deepEqual(fill(api, "a"), [`${P}|-`, `none|${S}`], "restyling derives from the original");
  await run(api, ["a"], { ...DUO, opacity: 40 });
  assert.equal(api.byId("a").opacity, 40);
  await run(api, ["a"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  const reset = api.byId("a");
  assert.equal(reset.fileId, "orig", "Reset points back at the exact original file");
  assert.equal(reset.opacity, 100);
  assert.equal(reset.customData.iconOriginal, undefined);
  assert.deepEqual(readIconStyle(reset.customData), { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(JSON.stringify(api.getFiles().orig), originalJson, "original artwork is byte-identical");
});

test("save / reload: Essential eligibility, styling and Reset survive serialisation and a cold file registry", async () => {
  const original = svgFile("orig", FILL_STROKE);
  const api = createFakeApi({ elements: [eraser("a", "orig")], files: { orig: original } });
  await run(api, ["a"], DUO);
  const saved = JSON.parse(JSON.stringify(api.getSceneElements()));
  const savedFiles = JSON.parse(JSON.stringify({ [saved[0].fileId]: api.getFiles()[saved[0].fileId] })); // original NOT in the saved registry
  const reloaded = createFakeApi({ elements: saved, files: savedFiles });
  const targets = resolveIconTargets(reloaded.getSceneElements(), reloaded.getSceneElements());
  assert.equal(targets.length, 1, "still eligible after reload");
  assert.deepEqual(getSharedIconStyle(targets), { mode: "duotone", primaryColor: P, secondaryColor: S, opacity: 100 });
  await run(reloaded, ["a"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(reloaded.byId("a").fileId, "orig", "Reset restores the original from the embedded copy, with no network");
  assert.equal(reloaded.getFiles().orig.dataURL, original.dataURL);
});

test("legacy documents: Essential icons saved without iconMetadata / iconStyle stay styleable and reset safely", async () => {
  const legacy = imageEl("old", "of", { diagramIcon: true, iconId: "user", iconName: "User", iconCategory: "Eraser Icons" });
  const api = createFakeApi({ elements: [legacy], files: { of: svgFile("of", FILL_ONLY) } });
  assert.equal((await run(api, ["old"], MONO)).committed, true);
  assert.equal(api.byId("old").customData.iconMetadata.source, "eraser", "canonical metadata is added lazily");
  await run(api, ["old"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(api.byId("old").fileId, "of");
});

test("Essential icons of every SVG shape in the engine's fixture set support monochrome and duotone", async () => {
  const fixtures = Object.entries(await import("./helpers.js")).filter(([name, value]) => typeof value === "string" && value.startsWith("<svg") && !["GRADIENT", "GRADIENT_BOTH", "MASKED", "WITH_TEXT"].includes(name));
  assert.ok(fixtures.length >= 6);
  for (const [name, svg] of fixtures) {
    const api = createFakeApi({ elements: [eraser("a", "f")], files: { f: svgFile("f", svg) } });
    assert.equal((await run(api, ["a"], MONO)).results[0].ok, true, `${name} monochrome`);
    assert.equal((await run(api, ["a"], DUO)).results[0].ok, true, `${name} duotone`);
  }
});

test("every bundled Essential SVG (public/eraser-icons, when synced) supports monochrome and duotone", async (t) => {
  const { readdirSync, readFileSync, existsSync } = await import("node:fs");
  const dir = new URL("../../../../../public/eraser-icons/", import.meta.url);
  if (!existsSync(dir)) { t.skip("public/eraser-icons is not present; run `npm run sync:eraser` to enable this sweep"); return; }
  const names = readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".svg"));
  if (!names.length) { t.skip("no Essential SVGs synced"); return; }
  const { classifySvgText } = await import("../iconClassifier.js");
  const failures = [];
  for (const name of names) {
    const c = classifySvgText(readFileSync(new URL(name, dir), "utf8"));
    if (!c.capabilities.monochrome || !c.capabilities.duotone) failures.push(`${name}: ${c.reason}`);
  }
  assert.deepEqual(failures, [], `${failures.length} of ${names.length} Essential icons cannot be recoloured`);
});

test("planIconStyleUpdate refuses forged targets: an excluded element can never be restyled", async () => {
  const { planIconStyleUpdate } = await import("../iconCanvasAdapter.js");
  const aws = awsCard("r3", "fa")[1];
  const uml = shapeEl("uml", { customData: { diagramIcon: true, editableTemplate: true, iconSource: "uml" } });
  const sd = shapeEl("sd", { customData: { [CUSTOM_KEY]: { role: "node", meta: {} } } });
  const forged = [{ kind: "image", element: aws }, { kind: "native", element: uml }, { kind: "system-design-node", element: sd }];
  const plan = await planIconStyleUpdate({ targets: forged, files: { fa: svgFile("fa", FILL_STROKE) }, style: DUO });
  assert.equal(plan.changed, false);
  assert.equal(plan.replacements.size, 0);
  assert.equal(plan.files.length, 0);
  assert.ok(plan.results.every((r) => r.ok && !r.changed && r.skipped === "not-essential"), "skipped silently, no warning");
});
