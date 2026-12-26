import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { documentWithoutPages, elementsWithoutPages, tabWithoutPages } from "../src/features/workspace/pagesToFrames.js";
import { getBoardFrames } from "../src/features/frames/frameModel.js";
import { resolveCloudTabMode } from "../src/features/workspace/cloudTabMode.js";
import { normalizeCloudDiagramResponse } from "../src/features/workspace/cloudDiagramPayload.js";
import { documentSignatures, mergeScenes, sameScene } from "../src/features/offline/sceneMerge.js";
import { normalizeStoredTabs } from "../src/features/workspace/startupTabs.js";
import { parseDrawing } from "../src/fileSystem.js";

// The saved tabs of a browser in which the last version with a Pages tab was used: three pages, two of them parked.
const oldTabs = () => JSON.parse(readFileSync(new URL("./fixtures/old-pages-tabs.json", import.meta.url), "utf8"));
const live = (elements) => elements.filter((element) => !element.isDeleted);
const page = (id, order, x, y = 0, extra = {}) => ({ id, type: "frame", x, y, width: 1000, height: 600, version: 3, versionNonce: 7, name: "Untitled Page", customData: { sketchiziPage: true, pageOrder: order, ...extra } });
const paper = (id, x) => ({ id: `${id}-paper`, type: "rectangle", x, y: 0, width: 1000, height: 600, frameId: id, version: 1, customData: { sketchiziPagePaper: id } });
const box = (id, x, y, extra = {}) => ({ id, type: "rectangle", x, y, width: 100, height: 50, version: 5, versionNonce: 9, ...extra });

test("a real Pages tab opens as a canvas: its pages in order, side by side, each drawing where it was on its page", () => {
  const [before] = oldTabs();
  const [after] = normalizeStoredTabs(oldTabs());
  assert.deepEqual([before.type, after.type, after.mode], ["pages", "canvas", "infinity"]);
  assert.equal(after.name, before.name);
  assert.ok(!("chapters" in after.snapshot) && !("activeChapterId" in after.snapshot));

  const was = new Map(before.snapshot.elements.map((element) => [element.id, element]));
  const now = live(after.snapshot.elements);
  const frames = getBoardFrames(now);
  assert.deepEqual(frames.map((frame) => frame.name), ["Intro", "Middle", "Page 3"]);
  assert.deepEqual(frames.map((frame) => frame.y), [0, 0, 0]);
  for (let i = 1; i < frames.length; i += 1) assert.ok(frames[i].x >= frames[i - 1].x + frames[i - 1].width, "frames do not overlap");

  const drawn = live(before.snapshot.elements).filter((element) => !element.customData?.sketchiziPagePaper);
  assert.deepEqual(now.map((element) => element.id).sort(), drawn.map((element) => element.id).sort(), "only the papers are gone");
  for (const element of now) {
    if (element.type === "frame") continue;
    const old = was.get(element.id); const frame = frames.find((item) => item.id === element.frameId);
    assert.equal(element.frameId, old.frameId);
    assert.deepEqual([element.x - frame.x, element.y - frame.y], [old.x - was.get(frame.id).x, old.y - was.get(frame.id).y]);
    const { x: _x, y: _y, version: _v, versionNonce: _n, ...rest } = element; const { x: _ox, y: _oy, version: _ov, versionNonce: _on, ...oldRest } = old;
    assert.deepEqual(rest, oldRest);
  }
  assert.equal(frames[0].customData.tagline, "What this is about", "the summary line stays in the file");
  assert.equal(after.snapshot.appState.viewBackgroundColor, "#f8f9fa");
  assert.equal(after.snapshot.appState.zoom, undefined, "shown whole");
});

test("turning pages into frames happens once, and anything else is left exactly as it is", () => {
  const once = tabWithoutPages(oldTabs()[0]);
  assert.equal(tabWithoutPages(once), once);
  const canvas = { id: "a", type: "canvas", snapshot: { elements: [box("b", 0, 0), { id: "f", type: "frame", x: 0, y: 0, customData: { frameOrder: 1 } }], chapters: [] } };
  assert.equal(tabWithoutPages(canvas), canvas);
  assert.equal(documentWithoutPages(canvas.snapshot), canvas.snapshot);
  assert.equal(documentWithoutPages(null), null);
  assert.equal(elementsWithoutPages(undefined), undefined);
});

test("where a page was parked does not matter, and two devices make the same file", () => {
  const scene = (one, two) => [page("one", 1, one), paper("one", one), box("a", one + 40, 50, { frameId: "one" }), page("two", 2, two), box("b", two + 10, 20, { frameId: "two" })];
  const places = (elements) => live(elementsWithoutPages(elements)).map(({ id, x, y }) => [id, x, y]);
  assert.deepEqual(places(scene(0, 45760)), places(scene(45760, 0)));
  assert.deepEqual(places(scene(0, 0)), [["one", 0, 0], ["a", 40, 50], ["two", 1160, 0], ["b", 1170, 20]]);
  assert.ok(sameScene(elementsWithoutPages(scene(0, 45760)), elementsWithoutPages(scene(0, 45760))));
});

test("text in a shape, a frame on a page and what only lies on the page move with it; the rest stays put above the pages", () => {
  const elements = [
    page("one", 1, 5000), box("shape", 5100, 100, { frameId: "one" }), { ...box("label", 5110, 110), type: "text", containerId: "shape" },
    { ...box("inner", 5200, 200), type: "frame", width: 300, height: 200 }, box("deep", 5210, 210, { frameId: "inner" }),
    box("loose", 5300, 500), box("outside", -400, 900), box("gone", 5001, 1, { isDeleted: true }),
  ];
  const after = new Map(elementsWithoutPages(elements).map((element) => [element.id, element]));
  const at = (id) => [after.get(id).x, after.get(id).y, after.get(id).frameId];
  const top = 950 + 160;
  assert.deepEqual([at("one"), at("shape"), at("label")], [[0, top, undefined], [100, top + 100, "one"], [110, top + 110, "one"]]);
  assert.deepEqual([at("inner"), at("deep"), at("loose")], [[200, top + 200, undefined], [210, top + 210, "inner"], [300, top + 500, "one"]]);
  assert.equal(after.get("outside"), elements[6]);
  assert.equal(after.get("gone"), elements[7]);
});

test("the empty page a new tab started with disappears; one that was named or has a summary stays", () => {
  assert.deepEqual(live(elementsWithoutPages([page("p", 1, 0), paper("p", 0)])), []);
  assert.equal(live(elementsWithoutPages([page("p", 1, 0, 0, { chapterTitle: "Plan" }), paper("p", 0)]))[0].name, "Plan");
  assert.equal(live(elementsWithoutPages([page("p", 1, 0, 0, { tagline: "Why" })])).length, 1);
  assert.deepEqual(live(elementsWithoutPages([page("p", 1, 0), page("q", 2, 9000)])).map((frame) => frame.name), ["Page 1", "Page 2"]);
});

test("a tab that only kept its pages on their own gets the drawings back from them", () => {
  const tab = { id: "t", type: "page", snapshot: { elements: [], chapters: [{ id: "p", elements: [page("p", 1, 0), paper("p", 0), box("b", 5, 5, { frameId: "p" })] }] } };
  assert.deepEqual(live(tabWithoutPages(tab).snapshot.elements).map((element) => element.id), ["p", "b"]);
  assert.deepEqual(tabWithoutPages({ id: "u", type: "pages" }), { id: "u", type: "canvas", mode: "infinity" });
});

test("cloud files and files on disk come in without pages, as a normal canvas", () => {
  const { elements, appState } = oldTabs()[0].snapshot;
  const { document } = normalizeCloudDiagramResponse({ id: "d", name: "Old", revision: 4, document: { elements: live(elements), appState, files: {} } }, "d");
  assert.equal(getBoardFrames(document.elements).length, 3);
  assert.equal(resolveCloudTabMode(document), "", "not taken for a storyboard");
  const drawing = parseDrawing(JSON.stringify({ type: "excalidraw", version: 2, elements, appState }));
  assert.equal(getBoardFrames(drawing.elements).length, 3);
  assert.equal(drawing.appState.scrollX, undefined);
});

test("an edit of an old file that waited offline is merged with the converted server copy", () => {
  const base = { elements: [page("p", 1, 0), box("a", 10, 10, { frameId: "p" }), box("b", 20, 200, { frameId: "p" })], appState: {} };
  const waiting = { ...base, elements: [base.elements[0], { ...base.elements[1], x: 300, version: 6 }, base.elements[2]] };
  const { document } = mergeScenes({ local: waiting, remote: documentWithoutPages(base), baseSigs: documentSignatures(base) });
  assert.deepEqual(document.elements.map(({ id, x }) => [id, x]).sort(), [["a", 300], ["b", 20], ["p", 0]]);
  assert.ok(document.elements.every((element) => !element.customData?.sketchiziPage));
});
