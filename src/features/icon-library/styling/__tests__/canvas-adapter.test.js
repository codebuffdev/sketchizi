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

test("recognition by metadata for every library, legacy images and native shapes", () => {
  assert.equal(getIconTargetKind(eraser("a", "f")), "image");
  assert.equal(getIconTargetKind(awsCard("r", "f")[1]), "image");
  assert.equal(getIconTargetKind(imageEl("k", "f", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k" }, kubernetesResourcePart: "icon" })), "image");
  assert.equal(getIconTargetKind(imageEl("legacy", "f", { diagramIcon: true, iconId: "old" })), "image", "legacy metadata (no iconStyle) is still recognised");
  assert.equal(getIconTargetKind(imageEl("custom", "f", { iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format: "svg" } })), "image");
  assert.equal(getIconTargetKind(imageEl("photo", "f", {})), null, "plain images are not icons");
  assert.equal(getIconTargetKind(shapeEl("s")), null);
  assert.equal(getIconTargetKind(shapeEl("t", { type: "text", customData: { editableTemplate: true } })), null);
  assert.equal(getIconTargetKind(shapeEl("u", { customData: { editableTemplate: true, iconSource: "uml" } })), "native");
  assert.equal(getIconTargetKind(shapeEl("g", { customData: { networkingResourcePart: "glyph", networkingResource: { networkingResourceId: "n" } } })), "native");
  assert.equal(getIconTargetKind(shapeEl("n", { customData: { [CUSTOM_KEY]: { role: "node", meta: {} } } })), "system-design-node");
  assert.equal(getIconTargetKind(imageEl("d", "f", { diagramIcon: true }, { isDeleted: true })), null);
  assert.equal(classifyElementTarget(eraser("a", "f")).source, "eraser");
  assert.equal(classifyElementTarget(awsCard("r", "f")[1]).source, "aws");
  assert.equal(classifyElementTarget(imageEl("legacy", "f", { diagramIcon: true, iconId: "k8s-pod" })).source, "kubernetes");
});

test("selecting an AWS card (container OR icon) targets only its icon; text/container are never styled", () => {
  const scene = awsCard("r1", "f1");
  for (const pick of [scene[0], scene[1]]) {
    const targets = resolveIconTargets([pick], scene);
    assert.deepEqual(targets.map((t) => t.element.id), ["r1-icon"]);
  }
  assert.deepEqual(resolveIconTargets([scene[2]], scene), [], "label-only selection is not an icon selection");
  assert.deepEqual(resolveIconTargets([shapeEl("x")], scene), []);
  assert.equal(resolveIconTargets(scene, scene).length, 1, "whole-card selection resolves to one target");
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

test("existing resource metadata on AWS / Kubernetes icon parts survives styling", async () => {
  const scene = awsCard("r9", "aws-file");
  const api = createFakeApi({ elements: scene, files: { "aws-file": svgFile("aws-file", FILL_STROKE) } });
  await run(api, ["r9-box"], MONO);
  const icon = api.byId("r9-icon");
  assert.equal(icon.customData.awsResource.awsResourceId, "r9");
  assert.equal(icon.customData.awsResourcePart, "icon");
  assert.equal(icon.customData.iconId, "aws-lambda");
  assert.equal(icon.customData.iconMetadata.source, "aws", "legacy image gets canonical metadata lazily");
  assert.equal(api.byId("r9-box"), scene[0]);
  assert.equal(api.byId("r9-name"), scene[2]);
});

test("multi-selection: same style on every supported icon, ONE logical undo/redo step, mixed sources", async () => {
  const aws = awsCard("r2", "f-aws");
  const k8s = imageEl("k1", "f-k8s", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k1" }, kubernetesResourcePart: "icon" });
  const em = eraser("e1", "f-e");
  const rect = shapeEl("plain");
  const api = createFakeApi({ elements: [...aws, k8s, em, rect], files: { "f-aws": svgFile("f-aws", FILL_STROKE), "f-k8s": svgFile("f-k8s", FILL_ONLY), "f-e": svgFile("f-e", CSS_CLASSES) } });
  const outcome = await run(api, ["r2-icon", "k1", "e1", "plain", "r2-name"], MONO);
  assert.equal(outcome.targets, 3);
  assert.equal(outcome.results.filter((r) => r.ok).length, 3);
  assert.equal(api.state.updates, 1, "one updateScene call");
  assert.equal(api.state.history.length, 1, "one history entry");
  assert.equal(api.byId("plain"), rect);
  assert.equal(api.byId("r2-name").text, "fn");
  for (const id of ["r2-icon", "k1", "e1"]) assert.equal(readIconStyle(api.byId(id).customData).primaryColor, P, id);
  api.undo();
  assert.equal(api.byId("r2-icon").fileId, "f-aws");
  assert.equal(api.byId("k1").fileId, "f-k8s");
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

test("raster: monochrome PNG tints, multicolour PNG and JPEG keep artwork but accept opacity; duotone refused", async () => {
  const mono = { decode: async () => ({ width: 2, height: 1, data: Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 0]) }), encode: async ({ data }) => `data:image/png;base64,T${data.length}` };
  const multi = { decode: async () => ({ width: 2, height: 1, data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 0, 255, 255]) }), encode: async () => "x" };
  const png = (id) => ({ id, dataURL: "data:image/png;base64,AAAA", mimeType: "image/png", created: 1, lastRetrieved: 1 });
  const el = (id, fid) => imageEl(id, fid, { diagramIcon: true, iconId: "x" });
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

test("native editable templates: native shape styling, text / grouping / ids preserved, reset restores", async () => {
  const mk = (id, extra) => shapeEl(id, { groupIds: ["grp"], customData: { diagramIcon: true, editableTemplate: true, iconId: "uml-class", iconSource: "uml" }, ...extra });
  const scene = [
    mk("box", { strokeColor: "#3267b2", backgroundColor: "#eff6ff" }),
    mk("line", { type: "line", strokeColor: "#3267b2", backgroundColor: "transparent" }),
    { ...mk("label", { type: "text", strokeColor: "#1e1e1e" }), text: "Class" },
  ];
  const api = createFakeApi({ elements: scene });
  await run(api, ["box", "line", "label"], DUO);
  assert.equal(api.byId("box").backgroundColor, P);
  assert.equal(api.byId("box").strokeColor, S);
  assert.equal(api.byId("line").strokeColor, S);
  assert.equal(api.byId("line").backgroundColor, "transparent");
  assert.equal(api.byId("label"), scene[2], "text untouched (same object)");
  assert.deepEqual(api.byId("box").groupIds, ["grp"]);
  assert.equal(api.byId("box").customData.iconSource, "uml");
  assert.equal(api.state.history.length, 1);
  await run(api, ["box"], MONO);
  assert.equal(api.byId("box").strokeColor, P);
  assert.equal(api.byId("box").backgroundColor, "#eff6ff", "mono keeps a pale fill that isn't the stroke colour");
  await run(api, ["box", "line"], { mode: "original" });
  assert.equal(api.byId("box").strokeColor, "#3267b2");
  assert.equal(api.byId("box").backgroundColor, "#eff6ff");
  assert.equal(api.byId("box").customData.iconOriginal, undefined);
  assert.deepEqual(nativeShapeColors({ strokeColor: "#000", backgroundColor: "#000" }, { mode: "monochrome", primaryColor: P }), { strokeColor: P, backgroundColor: P });
});

test("networking glyph parts are styled natively; the card container and labels are not", async () => {
  const container = shapeEl("c", { customData: { diagramIcon: true, networkingResource: { networkingResourceId: "n1" }, networkingResourcePart: "container" }, backgroundColor: "#fff" });
  const glyph = shapeEl("g", { type: "ellipse", strokeColor: "#2563a6", backgroundColor: "#eaf3ff", customData: { diagramIcon: true, networkingResource: { networkingResourceId: "n1" }, networkingResourcePart: "glyph" } });
  const api = createFakeApi({ elements: [container, glyph] });
  await run(api, ["c"], MONO);
  assert.equal(api.byId("c"), container);
  assert.equal(api.byId("g").strokeColor, P);
});

test("System Design nodes keep native rendering: style lands in meta.iconStyle only", async () => {
  const node = shapeEl("sd", { customData: { [CUSTOM_KEY]: { role: "node", meta: { kind: "load-balancer", label: "API" } } } });
  const api = createFakeApi({ elements: [node] });
  await run(api, ["sd"], MONO);
  const meta = api.byId("sd").customData[CUSTOM_KEY].meta;
  assert.equal(meta.kind, "load-balancer");
  assert.equal(meta.label, "API");
  assert.deepEqual(meta.iconStyle, { mode: "monochrome", primaryColor: P, secondaryColor: null, opacity: 100 });
  await run(api, ["sd"], { mode: "original" });
  assert.equal("iconStyle" in api.byId("sd").customData[CUSTOM_KEY].meta, false);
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
