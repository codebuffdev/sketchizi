import assert from "node:assert/strict";
import test from "node:test";
import { contentSignatures, sameContent } from "../src/features/offline/contentMerge.js";
import { describeMerge, documentSignatures, mergeScenes, sameDocument } from "../src/features/offline/sceneMerge.js";
import { EXAMPLES } from "../src/features/network-lab/networkExamples.js";
import { patchConfig, patchDevice, readLab, removeDevices, addDevice } from "../src/features/network-lab/networkModel.js";
import { withTabModeExtension } from "../src/features/workspace/cloudTabMode.js";

const doc = (tab) => ({ elements: [], files: {}, appState: {}, extensions: withTabModeExtension({}, tab) });
const net = (networkLab) => doc({ type: "network", networkLab });
const page = (text, more = {}) => doc({ type: "markdown", markdownDoc: { title: "T", text, ...more } });
const board = (thinkingBoard) => doc({ type: "thinking", thinkingBoard });
const own = (document) => { const { networkLab, markdownDoc, thinkingBoard } = document.extensions.sketchiziWorkspace; return networkLab || markdownDoc || thinkingBoard; };
const merge = (base, local, remote) => mergeScenes({ local, remote, baseSigs: base && documentSignatures(base) });
const text = (base, local, remote) => own(merge(page(base), page(local), page(remote)).document).text;
const lab = EXAMPLES.find((item) => item.id === "office")?.make() || EXAMPLES[0].make();
const pcs = lab.devices.filter((device) => device.kind === "pc");

test("a machine removed there and a machine added here are both respected", () => {
  const remote = removeDevices(lab, [pcs[0].id]), added = addDevice(lab, "pc", { name: "New" });
  const { document, stats, contestedIds } = merge(net(lab), net(added.lab), net(remote));
  const merged = own(document);
  assert.deepEqual(merged.devices.map((device) => device.id).sort(), [...remote.devices.map((device) => device.id), added.device.id].sort());
  assert.deepEqual(readLab(merged), merged, "no loose cables");
  assert.deepEqual([stats.remoteDeleted > 0, stats.localAdded, contestedIds.length], [true, 1, 0]);
  assert.match(describeMerge(stats), /removed/);
});

test("moving a machine here and changing its address there do not collide", () => {
  const id = pcs[0].id, { document, contestedIds } = merge(net(lab), net(patchDevice(lab, id, { x: 999 })), net(patchConfig(lab, id, { gateway: "10.9.9.9" })));
  const device = own(document).devices.find((item) => item.id === id);
  assert.deepEqual([device.x, device.config.gateway, contestedIds], [999, "10.9.9.9", []]);
});

test("the same setting changed in both places: ours stays, and it is reported so that a copy is kept", () => {
  const id = pcs[0].id, set = (gateway) => net(patchConfig(lab, id, { gateway }));
  const { document, contestedIds, stats } = merge(net(lab), set("1.1.1.1"), set("2.2.2.2"));
  assert.equal(own(document).devices.find((item) => item.id === id).config.gateway, "1.1.1.1");
  assert.deepEqual([contestedIds, stats.contested], [[id], 1]);
  assert.equal(merge(net(lab), set("1.1.1.1"), set("1.1.1.1")).contestedIds.length, 0);
});

test("an edit beats a deletion, and without a known start nothing is dropped", () => {
  const id = pcs[0].id, edited = patchConfig(lab, id, { gateway: "9.9.9.9" }), gone = removeDevices(lab, [id]);
  assert.ok(own(merge(net(lab), net(gone), net(edited)).document).devices.some((device) => device.id === id));
  assert.ok(own(merge(null, net(gone), net(lab)).document).devices.some((device) => device.id === id));
});

test("text: changes in different lines are merged, in the same place both are kept", () => {
  const base = "# A\n\none\n\ntwo\n\nthree";
  assert.equal(text(base, base.replace("one", "ONE"), base.replace("three", "THREE")), "# A\n\nONE\n\ntwo\n\nTHREE");
  assert.equal(text(base, base, `${base}\nfour`), `${base}\nfour`);
  assert.equal(text(base, base.replace("\n\ntwo", ""), `new\n${base}`), "new\n# A\n\none\n\nthree");
  const both = merge(page(base), page(base.replace("two", "mine")), page(base.replace("two", "theirs")));
  assert.equal(own(both.document).text, "# A\n\none\n\nmine\ntheirs\n\nthree");
  assert.match(describeMerge(both.stats), /both kept/);
  assert.equal(both.contestedIds.length, 0);
  assert.equal(merge(null, page("a"), page("b")).contestedIds.length, 1, "start unknown: a copy is kept");
  assert.equal(text("", "", "x"), "x");
});

test("text: random edits lose no line that a side added", () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 400; round += 1) {
    const base = Array.from({ length: random(12) }, (_, index) => `line ${index % 5}`);
    const edit = (tag) => { const lines = [...base], added = []; for (let n = 0; n < 1 + random(4); n += 1) { const at = random(lines.length + 1); if (random(3) || !lines.length) { const line = `${tag}${n}`; lines.splice(at, 0, line); added.push(line); } else { const [gone] = lines.splice(at, 1); if (added.includes(gone)) added.splice(added.indexOf(gone), 1); } } return { text: lines.join("\n"), added }; };
    const mine = edit("m"), theirs = edit("t"), out = text(base.join("\n"), mine.text, theirs.text).split("\n");
    for (const line of [...mine.added, ...theirs.added]) assert.ok(out.includes(line), `${round}: ${line}`);
    assert.equal(text(base.join("\n"), mine.text, base.join("\n")), mine.text);
    assert.equal(text(base.join("\n"), base.join("\n"), theirs.text), theirs.text);
  }
});

test("a Thinking board: cards of both sides, no line to a card that is gone, own view", () => {
  const card = (id, title = id) => ({ id, title, x: 0, y: 0 });
  const base = { title: "B", cards: [card("a"), card("b")], edges: [], viewport: { zoom: 1 } };
  const local = { ...base, cards: [...base.cards, card("c")], edges: [{ id: "e", sourceId: "a", targetId: "b" }], viewport: { zoom: 2 } };
  const remote = { ...base, title: "Better", cards: [card("a"), card("d")], viewport: { zoom: 3 } };
  const merged = own(merge(board(base), board(local), board(remote)).document);
  assert.deepEqual([merged.cards.map((item) => item.id).sort(), merged.edges, merged.title, merged.viewport.zoom], [["a", "c", "d"], [], "Better", 2]);
});

test("the order of the fields does not matter, the content does", () => {
  const flip = (value) => (Array.isArray(value) ? value.map(flip) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, flip(item)])) : value);
  assert.ok(sameContent(net(lab).extensions, flip(net(lab).extensions)));
  assert.equal(sameDocument(net(lab), net(removeDevices(lab, [pcs[0].id]))), false, "two empty drawings are not the same document");
  assert.deepEqual(contentSignatures({}), {});
});

test("an area drawn here and a note written there are both kept, also in a network that had neither", () => {
  const area = { id: "area-1", kind: "area", x: 0, y: 0, width: 300, height: 200, text: "Office" }, note = { id: "note-1", kind: "note", x: 5, y: 5, text: "Call" };
  const first = merge(net(lab), net({ ...lab, marks: [area] }), net({ ...lab, marks: [note] }));
  assert.deepEqual(own(first.document).marks.map((mark) => mark.id).sort(), ["area-1", "note-1"]);
  assert.deepEqual(first.contestedIds, []);
  const both = { ...lab, marks: [area, note] }, moved = merge(net(both), net({ ...lab, marks: [{ ...area, x: 50 }, note] }), net({ ...lab, marks: [{ ...area, text: "Main office" }] }));
  assert.deepEqual(own(moved.document).marks, [{ ...area, x: 50, text: "Main office" }]);
});
