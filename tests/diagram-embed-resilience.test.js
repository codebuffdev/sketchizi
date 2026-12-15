import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CLOSED_TABS, MAX_PROTECTED_CLOSED_TABS, buildClosedTabRecord, pushClosedTab, findClosedByOriginalId, restoreClosedTab,
} from "../src/features/workspace/closedTabs.js";
import { collectTabLinks, backlinksFor, buildLinkIndex, referencedTabIds } from "../src/features/links/linkIndex.js";
import {
  MAX_ENTRIES, MAX_SVG_CHARS, saveEmbedSnapshot, loadEmbedSnapshot, forgetEmbedSnapshot, sanitizeSvgMarkup,
} from "../src/features/links/diagramEmbedCache.js";

const el = (id) => ({ id, type: "rectangle", isDeleted: false });
const canvas = (id) => ({ id, name: `Canvas ${id}`, snapshot: { elements: [el("1")], appState: {}, files: {} } });
const memoryStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';

test("a closed diagram is found again by the tab id its embed points at", () => {
  const record = buildClosedTabRecord(canvas("canvas-9"), null, 1);
  assert.equal(findClosedByOriginalId([record], "canvas-9"), record);
  assert.equal(findClosedByOriginalId([record], "other"), null);
  assert.equal(findClosedByOriginalId(undefined, "canvas-9"), null);
});

test("restoring then re-opening binds the embed to the same address (no document edit needed)", () => {
  const record = buildClosedTabRecord(canvas("canvas-9"), null, 1);
  assert.equal(restoreClosedTab(record, ["canvas-1"], 50).id, "canvas-9");
});

test("tabs that a document still embeds survive the normal eviction cap", () => {
  const embedded = buildClosedTabRecord(canvas("keep-me"), null, 1);
  let list = pushClosedTab([], embedded);
  const protectedIds = new Set(["keep-me"]);
  for (let i = 2; i <= 40; i += 1) list = pushClosedTab(list, buildClosedTabRecord(canvas(`t${i}`), null, i), undefined, protectedIds);
  assert.ok(list.some((r) => r.originalId === "keep-me"), "the embedded canvas is still recoverable");
  assert.equal(list.length, MAX_CLOSED_TABS + 1, "only the protected one exceeds the cap");
  assert.ok(list.length <= MAX_PROTECTED_CLOSED_TABS);
});

test("without protection the cap behaves exactly as before", () => {
  let list = [];
  for (let i = 1; i <= 20; i += 1) list = pushClosedTab(list, buildClosedTabRecord(canvas(`t${i}`), null, i));
  assert.equal(list.length, MAX_CLOSED_TABS);
  assert.equal(list[0].originalId, "t20");
});

test("the link index sees diagram embeds, not just [text](link) links", () => {
  const doc = { id: "doc", type: "markdown", markdownDoc: { text: "# Notes\n\n```sketchizi-diagram\nsketchizi://tab/canvas-9\n```\n\nSee [other](sketchizi://tab/canvas-3)." } };
  const links = collectTabLinks(doc);
  assert.deepEqual(links.map((l) => [l.sourceKind, l.address]), [["markdown", "sketchizi://tab/canvas-3"], ["embed", "sketchizi://tab/canvas-9"]]);
  assert.equal(backlinksFor(buildLinkIndex([doc]), "canvas-9").length, 1);
  assert.deepEqual([...referencedTabIds([doc])].sort(), ["canvas-3", "canvas-9"]);
});

test("an empty embed fence is ignored", () => {
  const doc = { id: "doc", type: "markdown", markdownDoc: { text: "```sketchizi-diagram\n\n```" } };
  assert.deepEqual(collectTabLinks(doc), []);
});

test("the embed remembers its last picture and gives it back", () => {
  const s = memoryStorage();
  assert.equal(saveEmbedSnapshot(s, "sketchizi://tab/canvas-9", { svg: SVG, name: "Auth flow" }, 5), true);
  assert.deepEqual(loadEmbedSnapshot(s, "sketchizi://tab/canvas-9"), { svg: SVG, name: "Auth flow", at: 5 });
  assert.equal(loadEmbedSnapshot(s, "sketchizi://tab/nope"), null);
  forgetEmbedSnapshot(s, "sketchizi://tab/canvas-9");
  assert.equal(loadEmbedSnapshot(s, "sketchizi://tab/canvas-9"), null);
});

test("a frame embed and a whole-canvas embed of the same tab are cached separately", () => {
  const s = memoryStorage();
  saveEmbedSnapshot(s, "sketchizi://tab/c1", { svg: SVG, name: "whole" }, 1);
  saveEmbedSnapshot(s, "sketchizi://tab/c1#el=frameA", { svg: SVG, name: "frame" }, 2);
  assert.equal(loadEmbedSnapshot(s, "sketchizi://tab/c1").name, "whole");
  assert.equal(loadEmbedSnapshot(s, "sketchizi://tab/c1#el=frameA").name, "frame");
});

test("the cache is bounded and rejects bad input instead of failing", () => {
  const s = memoryStorage();
  for (let i = 0; i < MAX_ENTRIES + 10; i += 1) saveEmbedSnapshot(s, `sketchizi://tab/t${i}`, { svg: SVG }, i);
  assert.equal(loadEmbedSnapshot(s, "sketchizi://tab/t0"), null, "oldest evicted");
  assert.ok(loadEmbedSnapshot(s, `sketchizi://tab/t${MAX_ENTRIES + 9}`));
  assert.equal(saveEmbedSnapshot(s, "sketchizi://tab/big", { svg: `<svg>${"x".repeat(MAX_SVG_CHARS)}</svg>` }), false);
  assert.equal(saveEmbedSnapshot(s, "not-an-address", { svg: SVG }), false);
  assert.equal(saveEmbedSnapshot(s, "sketchizi://tab/x", { svg: "<div/>" }), false);
  const full = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
  assert.equal(saveEmbedSnapshot(full, "sketchizi://tab/x", { svg: SVG }), false);
  assert.equal(loadEmbedSnapshot({ getItem: () => "{broken" }, "sketchizi://tab/x"), null);
  assert.equal(loadEmbedSnapshot(null, "sketchizi://tab/x"), null);
});

test("cached SVG is stripped of scripts and event handlers before it is shown again", () => {
  const dirty = '<svg onload="steal()"><script>alert(1)</script><a href="javascript:x()"><rect onclick=\'x()\'/></a></svg>';
  const clean = sanitizeSvgMarkup(dirty);
  assert.doesNotMatch(clean, /script|onload|onclick|javascript:/i);
  assert.match(clean, /<rect/);
});

import { parseEmbedCode, buildEmbedCode, STATIC_ADDRESS, MAX_EMBED_SVG_CHARS, snapshotChanged } from "../src/features/links/embedPayload.js";
import { documentStats } from "../src/features/markdown/markdownDocModel.js";

test("the picture is stored inside the embed and read back unchanged, including non-Latin text", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Auth flow – 認証 ✓</text></svg>';
  const code = buildEmbedCode("sketchizi://tab/canvas-9", { svg, name: "Auth flow", at: 42 });
  assert.equal(code.split("\n")[0], "sketchizi://tab/canvas-9", "line 1 stays the address");
  assert.deepEqual(parseEmbedCode(code), { address: "sketchizi://tab/canvas-9", snapshot: { svg, name: "Auth flow", at: 42 } });
});

test("old one-line embeds, empty code and damaged payloads still parse", () => {
  assert.deepEqual(parseEmbedCode("sketchizi://tab/a"), { address: "sketchizi://tab/a", snapshot: null });
  assert.deepEqual(parseEmbedCode(""), { address: "", snapshot: null });
  assert.equal(parseEmbedCode("sketchizi://tab/a\nsvg: !!!notbase64").snapshot, null);
  assert.equal(parseEmbedCode("sketchizi://tab/a\nsvg: " + btoa("<div>")).snapshot, null);
});

test("an oversized picture is left out of the document rather than truncated", () => {
  const big = `<svg>${"x".repeat(MAX_EMBED_SVG_CHARS)}</svg>`;
  assert.equal(buildEmbedCode("sketchizi://tab/a", { svg: big }), "sketchizi://tab/a");
});

test("freezing keeps the picture and drops the link", () => {
  const picture = { svg: SVG, name: "Auth flow", at: 1 };
  const frozen = parseEmbedCode(buildEmbedCode(STATIC_ADDRESS, picture));
  assert.equal(frozen.address, STATIC_ADDRESS);
  assert.equal(frozen.snapshot.svg, SVG);
  assert.deepEqual(collectTabLinks({ id: "d", type: "markdown", markdownDoc: { text: "```sketchizi-diagram\nstatic\nsvg: x\n```" } }), []);
});

test("snapshotChanged only reports real differences, so viewing never rewrites the document", () => {
  assert.equal(snapshotChanged(null, { svg: SVG, name: "a" }), true);
  assert.equal(snapshotChanged({ svg: SVG, name: "a", at: 1 }, { svg: SVG, name: "a", at: 999 }), false);
  assert.equal(snapshotChanged({ svg: SVG, name: "a" }, { svg: SVG + " ", name: "a" }), true);
});

test("the saved picture does not inflate word or character counts", () => {
  const fence = (payload) => `hello world\n\n\`\`\`sketchizi-diagram\nsketchizi://tab/a\n${payload}\`\`\``;
  const without = documentStats(fence(""));
  const withEmbed = documentStats(fence(`svg: ${"QUJD".repeat(500)}\n`));
  assert.equal(withEmbed.words, without.words);
  assert.ok(withEmbed.characters < without.characters + 5);
});

import { svgSize, svgForViewing, svgToDataUri, imageScene } from "../src/features/links/embedToCanvas.js";

const STORED = '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 260" style="width:100%;height:auto;display:block"><rect/></svg>';

test("a stored picture gets its real size back so it can be enlarged", () => {
  assert.deepEqual(svgSize(STORED), { width: 420, height: 260 });
  const view = svgForViewing(STORED);
  assert.match(view, /width="420" height="260"/);
  assert.doesNotMatch(view, /style=/);
  assert.match(view, /viewBox="0 0 420 260"/);
  assert.match(svgToDataUri(STORED), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
});

test("size falls back to width/height, then to a safe default", () => {
  assert.deepEqual(svgSize('<svg width="300" height="150"></svg>'), { width: 300, height: 150 });
  assert.deepEqual(svgSize("<svg></svg>"), { width: 800, height: 600 });
  assert.match(svgForViewing("<svg><rect/></svg>"), /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
});

test("a picture with no editable scene opens as one image element with its file", () => {
  const scene = imageScene(STORED, { id: "img", now: 7 });
  assert.equal(scene.editable, false);
  assert.equal(scene.elements.length, 1);
  assert.equal(scene.elements[0].type, "image");
  assert.deepEqual([scene.elements[0].width, scene.elements[0].height], [420, 260]);
  assert.equal(scene.elements[0].fileId, "img-file");
  assert.match(scene.files["img-file"].dataURL, /^data:image\/svg\+xml;base64,/);
  const decoded = Buffer.from(scene.files["img-file"].dataURL.split(",")[1], "base64").toString("utf8");
  assert.match(decoded, /<rect\/>/);
});
