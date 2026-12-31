import test from "node:test";
import assert from "node:assert/strict";
import { defaultProjectId, filesLabel, isFileSort, lastUsedAt, recentFiles, searchProjects, sortFiles } from "../src/features/workspace/dashboardModel.js";
import { fileKind, previewDimensions, previewElements, thinkingPreview } from "../src/features/workspace/filePreview.js";

const day = (n) => `2026-01-${String(n).padStart(2, "0")}T10:00:00Z`;
const files = [{ id: "a", name: "File 10", updatedAt: day(3) }, { id: "b", name: "file 2", updatedAt: day(9) }, { id: "c", name: "Alpha", updatedAt: day(5), lastOpenedAt: day(12) }];
const ids = (rows) => rows.map((row) => row.id).join("");

test("files sort by saved order, edit time, name and size without changing the list", () => {
  const before = [...files];
  assert.equal(ids(sortFiles(files, "mine")), "abc");
  assert.equal(ids(sortFiles(files, "edited")), "bca");
  assert.equal(ids(sortFiles(files, "name")), "cba");
  assert.equal(ids(sortFiles(files, "size", (file) => ({ a: 5, c: 9 }[file.id] ?? null))), "cab");
  assert.deepEqual(files, before);
  assert.ok(isFileSort("name") && !isFileSort("x") && !isFileSort(null));
});

test("recent files come from every project, by last edit or opening", () => {
  assert.equal(lastUsedAt(files[2]), day(12));
  assert.equal(lastUsedAt(files[0]), day(3));
  const recent = recentFiles([{ id: "p" }, { id: "q" }, { id: "not-loaded" }], { p: files, q: [{ id: "d", updatedAt: day(10) }] }, 3);
  assert.deepEqual(recent.map(({ project, chapter }) => project.id + chapter.id), ["pc", "qd", "pb"]);
});

test("a new file goes to the project in use, else the one changed last", () => {
  const projects = [{ id: "p", updatedAt: day(1) }, { id: "q", updatedAt: day(8) }];
  assert.equal(defaultProjectId(projects, "p"), "p");
  assert.equal(defaultProjectId(projects, "gone"), "q");
  assert.equal(defaultProjectId([], ""), "");
});

test("project search and counts", () => {
  assert.deepEqual(searchProjects([{ name: "Mobile" }, { name: "Web" }], " mob ").length, 1);
  assert.deepEqual(searchProjects([{ name: "Mobile" }], "  "), []);
  assert.deepEqual([0, 1, 2].map(filesLabel), ["0 files", "1 file", "2 files"]);
});

test("file kinds are read from the document, unknown until it is loaded", () => {
  const mode = (tabMode) => fileKind({ elements: [], extensions: { sketchiziWorkspace: { tabMode } } });
  assert.deepEqual([fileKind(null), fileKind({ elements: [] }), mode("markdown"), mode("thinking"), mode("frames"), mode("system-design"), mode("network"), mode("other")],
    ["", "canvas", "markdown", "thinking", "frames", "system-design", "network", "canvas"]);
  assert.equal(fileKind({ elements: [{ type: "frame", customData: { sketchiziPage: true } }] }), "canvas", "a file of the old Pages tab");
});

test("previews fit the card and are never enlarged more than twice", () => {
  assert.deepEqual(previewDimensions(100, 50), { width: 200, height: 100, scale: 2 });
  const big = previewDimensions(6400, 1000);
  assert.equal(big.width, 640);
  assert.ok(previewDimensions(100, 40000).height <= 400);
});

test("a thinking board preview covers its cards, whatever is stored", () => {
  assert.equal(thinkingPreview(null), null);
  assert.equal(thinkingPreview({ cards: [] }), null);
  const preview = thinkingPreview({ cards: [{ x: -10, y: 0, title: "Hi" }, null, { x: "bad", y: 100, width: 300, height: 50 }] }, () => "#123456");
  assert.equal(preview.boxes.length, 2);
  assert.deepEqual([preview.x, preview.y, preview.width, preview.height], [-10, 0, 310, 150]);
  assert.equal(preview.boxes[0].color, "#123456");
});

test("the preview of an old Pages file shows its pages side by side, without their paper", () => {
  const page = (id, pageOrder) => ({ id, type: "frame", x: pageOrder * 9000, y: 0, width: 100, height: 100, customData: { sketchiziPage: true, pageOrder } });
  const paper = (id) => ({ id: `${id}-paper`, type: "rectangle", frameId: id, customData: { sketchiziPagePaper: id } });
  const drawn = { id: "x", type: "ellipse", x: 18010, y: 5, width: 1, height: 1, frameId: "two" };
  const all = [page("two", 2), paper("two"), drawn, page("one", 1), paper("one")];
  assert.deepEqual(previewElements(all).map(({ id, x, y }) => [id, x, y]), [["two", 260, 0], ["x", 270, 5], ["one", 0, 0]]);
  assert.deepEqual(previewElements([page("one", 1), paper("one")]), []);
  assert.deepEqual(previewElements([drawn, null, { id: "gone", isDeleted: true }]), [drawn]);
  assert.deepEqual(previewElements(null), []);
});

test("a row's kind is read from the document of an old server, the outline of a new one, or what this device kept", async () => {
  const { rowKind } = await import("../src/features/workspace/filePreview.js");
  const full = { extensions: { sketchiziTabMode: "markdown" }, elements: [] };
  const kind = rowKind({ document: full });
  assert.equal(rowKind({ outline: full }), kind);
  assert.equal(rowKind({ kind: "todo" }), "todo");
  assert.equal(rowKind(undefined), "");
});
