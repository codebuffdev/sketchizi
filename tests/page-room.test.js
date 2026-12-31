import assert from "node:assert/strict";
import test from "node:test";
import { PageRoom, mergeTexts, splices } from "../src/features/collaboration/pageRoom.js";
import { roomKind } from "../src/features/collaboration/pageParts.js";
import { blocksForText, movedCaret } from "../src/features/markdown/roomBlocks.js";
import { blocksFromMarkdown, blocksToMarkdown } from "../src/features/markdown/markdownBlocksModel.js";

/** The server's rule (CollaborationSceneMerger): a higher version wins, between equals the lower nonce; the rest hear about it. */
function makeRoom() {
  const stored = new Map(), people = [];
  const room = {
    stored,
    join(person) { people.push(person); person.sent = new Map(); },
    /** Puts what a person has and the room lacks on its way; `deliver` brings it to the room and to the others. */
    send(person) {
      const out = person.page.scene().elements.filter((element) => person.sent.get(element.id) !== `${element.version}:${element.versionNonce}`);
      for (const element of out) person.sent.set(element.id, `${element.version}:${element.versionNonce}`);
      return JSON.parse(JSON.stringify(out));
    },
    deliver(from, elements) {
      const accepted = elements.filter((element) => {
        const known = stored.get(element.id);
        if (known && (known.version > element.version || (known.version === element.version && known.versionNonce <= element.versionNonce))) return false;
        stored.set(element.id, element);
        return true;
      });
      for (const person of people) if (person !== from) person.inbox.push(accepted);
    },
    read(person) {
      for (const elements of person.inbox.splice(0)) {
        person.page.read(person.content);
        const changes = person.page.receive(elements);
        for (const element of elements) person.sent.set(element.id, `${element.version}:${element.versionNonce}`);
        if (changes.size) { person.content = person.page.write(person.content, changes); person.page.noteShown(person.content); }
      }
    },
  };
  return room;
}
function start(kind, content, count = 2) {
  const room = makeRoom(), host = { page: new PageRoom(kind, { content }), content, inbox: [] };
  room.join(host);
  room.deliver(host, room.send(host));
  const guests = Array.from({ length: count - 1 }, () => {
    const page = new PageRoom(kind), guest = { page, inbox: [] };
    page.receive([...room.stored.values()]);
    guest.content = page.all(kind === "markdown" ? { text: "" } : {});
    page.noteShown(guest.content);
    room.join(guest);
    return guest;
  });
  return { room, people: [host, ...guests] };
}
const settle = ({ room, people }) => {
  for (let round = 0; round < 6; round += 1) {
    for (const person of people) { person.page.read(person.content); room.deliver(person, room.send(person)); }
    for (const person of people) room.read(person);
  }
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const byId = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));

test("typing in several places is a few small changes, and an emoji is never cut", () => {
  const apply = (text, changes) => changes.reduce((now, { at, remove, insert }) => now.slice(0, at) + insert + now.slice(at + remove), text);
  for (const [from, to] of [["a\nb\nc\nd\n", "a2\nb\nc\nd!\n"], ["", "x"], ["one\ntwo", ""], ["a\nb", "a\nx\nb\ny"], ["👍", "👎"], ["x👍y", "x👍👍y"], ["a\n\n\nb", "a\n\nb"], ["1\n2\n3", "3\n2\n1"]]) {
    assert.equal(apply(from, splices(from, to)), to);
    for (const { insert } of splices(from, to)) assert.ok(insert.isWellFormed?.() ?? true);
  }
  assert.deepEqual(splices("one long line here", "one! long line, here"), [{ at: 13, remove: 0, insert: "," }, { at: 3, remove: 0, insert: "!" }], "what lies between is left alone");
  assert.equal(splices("a\nb\nc\nd\n", "a2\nb\nc\nd!\n").length, 2);
});

test("a page: what two people type in one line at the same moment is all there, and the same for both", () => {
  const all = start("markdown", { text: "# Plan\n\nBuy milk\n" });
  const [host, guest] = all.people;
  assert.equal(guest.content.text, "# Plan\n\nBuy milk\n");
  host.content = { text: "# Plan\n\nBuy fresh milk\n" };
  guest.content = { text: "# Plan\n\nBuy milk and bread\n" };
  settle(all);
  assert.equal(host.content.text, "# Plan\n\nBuy fresh milk and bread\n");
  assert.equal(guest.content.text, host.content.text);
});

test("a page: a thousand random edits by three people, delivered late, end up the same", () => {
  let seed = 7;
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  const all = start("markdown", { text: "one\n\ntwo\n\nthree\n" }, 3), { room, people } = all, waiting = [], typed = [];
  for (let step = 0; step < 1000; step += 1) {
    const person = people[random(3)], { text } = person.content, at = random(text.length + 1);
    if (random(4) || text.length < 3) { const word = `<${step}>`; typed.push(word); person.content = { text: text.slice(0, at) + word + text.slice(at) }; }
    else if (!text.slice(at, at + 1).match(/[<>\d]/)) person.content = { text: text.slice(0, at) + text.slice(at + 1) };
    if (!random(3)) { person.page.read(person.content); waiting.push([person, room.send(person)]); }
    if (waiting.length && !random(3)) room.deliver(...waiting.shift());
    if (!random(4)) room.read(people[random(3)]);
  }
  for (const [person, elements] of waiting) room.deliver(person, elements);
  settle(all);
  assert.equal(people[1].content.text, people[0].content.text);
  assert.equal(people[2].content.text, people[0].content.text);
  const letters = people[0].content.text.replace(/[^<>\d]/g, "");
  assert.equal(letters.length, typed.join("").length, "no typed character is lost or doubled");
  const late = new PageRoom("markdown");
  late.receive([...room.stored.values()]);
  assert.equal(late.all({ text: "" }).text, people[0].content.text, "whoever joins later sees it too");
});

test("a page: pictures travel once, as files", () => {
  const url = `data:image/png;base64,${"A".repeat(5000)}`, text = `Hi\n\n![cat](${url})\n`;
  const host = new PageRoom("markdown", { content: { text } });
  const { elements, files } = host.scene();
  assert.ok(!JSON.stringify(elements).includes("AAAA"));
  assert.equal(Object.values(files)[0].dataURL, url);
  assert.ok(elements.some((element) => element.fileId === Object.keys(files)[0]));
  const guest = new PageRoom("markdown");
  guest.receive(elements);
  assert.ok(guest.all({ text: "" }).text.includes("sketchizi-shared-image:"));
  assert.equal(guest.receiveFiles(files), true);
  assert.equal(guest.all({ text: "" }).text, text);
});

const card = (id, more = {}) => ({ id, type: "note", title: id, body: "", tags: [], x: 0, y: 0, width: 260, height: 112, clusterId: null, updatedAt: "t", ...more });

test("a board: one moves a card while another writes in it, and both stay", () => {
  const all = start("thinking", { id: "b", title: "Board", viewport: { zoom: 1 }, cards: [card("a"), card("b")], edges: [{ id: "e", sourceId: "a", targetId: "b", label: "" }], clusters: [], texts: [], strokes: [], mindMaps: [] });
  const [host, guest] = all.people;
  assert.deepEqual(plain(guest.content.cards), plain(host.content.cards));
  host.content = { ...host.content, cards: host.content.cards.map((item) => (item.id === "a" ? { ...item, x: 300 } : item)) };
  guest.content = { ...guest.content, cards: guest.content.cards.map((item) => (item.id === "a" ? { ...item, body: "words" } : item)) };
  settle(all);
  for (const { content } of all.people) { const [first] = content.cards; assert.deepEqual([first.x, first.body], [300, "words"]); }
  // Heights follow from the fonts of each browser: nothing is sent, and one's own is kept.
  guest.content = { ...guest.content, cards: guest.content.cards.map((item) => ({ ...item, height: 140 })) };
  assert.equal(guest.page.read(guest.content), false);
  host.content = { ...host.content, title: "New", cards: host.content.cards.filter((item) => item.id !== "b"), edges: [] };
  settle(all);
  assert.deepEqual([guest.content.title, guest.content.cards.length, guest.content.edges.length, guest.content.cards[0].height], ["New", 1, 0, 140]);
});

test("a board: a line to a card that someone else just deleted goes away for everybody", () => {
  const all = start("thinking", { title: "B", cards: [card("a"), card("b")], edges: [], clusters: [], mindMaps: [] });
  const [host, guest] = all.people;
  host.content = { ...host.content, cards: [host.content.cards[0]] };
  guest.content = { ...guest.content, edges: [{ id: "e", sourceId: "a", targetId: "b", label: "" }] };
  settle(all);
  for (const { content } of all.people) assert.deepEqual([content.cards.length, (content.edges || []).length], [1, 0]);
});

test("a mind map: two people add a branch each, in the order they were put", () => {
  const map = { id: "m", x: 5, y: 6, nodes: [{ id: "r", parentId: null, text: "Root" }, { id: "1", parentId: "r", text: "One" }, { id: "2", parentId: "r", text: "Two" }] };
  const all = start("thinking", { title: "B", cards: [], edges: [], clusters: [], mindMaps: [map] });
  const [host, guest] = all.people;
  assert.deepEqual(plain(guest.content.mindMaps), [map]);
  const add = (person, at, node) => { const [was] = person.content.mindMaps, nodes = [...was.nodes]; nodes.splice(at, 0, node); person.content = { ...person.content, mindMaps: [{ ...was, nodes }] }; };
  add(host, 2, { id: "1b", parentId: "r", text: "After one" });
  settle(all);
  assert.deepEqual(guest.content.mindMaps[0].nodes.map((node) => node.id), ["r", "1", "1b", "2"]);
  add(host, 1, { id: "h", parentId: "r", text: "H" });
  add(guest, 5 - 1, { id: "g", parentId: "2", text: "G" });
  settle(all);
  const ids = all.people.map(({ content }) => content.mindMaps[0].nodes.map((node) => node.id).sort().join());
  assert.equal(ids[0], "1,1b,2,g,h,r");
  assert.equal(ids[1], ids[0]);
});

test("a network: two cables into one socket leave one, the same for both", () => {
  const device = (id) => ({ id, kind: "pc", name: id, x: 0, y: 0, config: {} }), link = (id, a, b) => ({ id, a: { device: a, port: "1" }, b: { device: b, port: "1" }, media: "copper" });
  const all = start("network", { title: "N", devices: [device("a"), device("b"), device("c")], links: [] });
  const [host, guest] = all.people;
  host.content = { ...host.content, links: [link("l2", "a", "b")] };
  guest.content = { ...guest.content, links: [link("l1", "a", "c")] };
  settle(all);
  assert.deepEqual(host.content.links.map(({ id }) => id), ["l1"]);
  assert.deepEqual(guest.content.links.map(({ id }) => id), ["l1"]);
  assert.deepEqual(byId(host.content.devices), byId(guest.content.devices));
});

test("a refresh goes on with the versions it had, also when the server lost the room", () => {
  const all = start("markdown", { text: "Hello\n" }), [host, guest] = all.people;
  host.content = { text: "Hello you\n" };
  host.page.read(host.content);
  const again = new PageRoom("markdown", { elements: [...host.page.parts.values()] });
  assert.equal(again.all({ text: "old" }).text, "Hello you\n");
  again.receive([...all.room.stored.values()]);
  assert.equal(again.text(), "Hello you\n", "not doubled");
  guest.page.receive(again.scene().elements);
  assert.equal(guest.page.text(), "Hello you\n");
  assert.equal(roomKind(again.scene().elements), "markdown");
  assert.equal(new PageRoom("markdown").scene().elements.length, 0, "without them it waits for the room");
});

test("undo in a shared page takes back one's own words only", () => {
  assert.equal(mergeTexts("mine\n\nold\n", "mine\n\nold and theirs\n", "\n\nold\n"), "\n\nold and theirs\n");
});

test("blocks that did not change keep their id, the one being written in too, and the caret stays with its letters", () => {
  const blocks = blocksFromMarkdown("# A\n\nfirst\n\nsecond\n\n- x\n- y\n").map((block) => (block.md === "second" ? { ...block, md: "second " } : block));
  const next = blocksForText(blocks, "# A\n\nnew\n\nfirst!\n\nsecond \n\n- x\n- y\n");
  assert.equal(blocksToMarkdown(next), blocksToMarkdown(blocksFromMarkdown("# A\n\nnew\n\nfirst!\n\nsecond \n\n- x\n- y\n")));
  assert.equal(next[3], blocks[2], "the very same block, with the space at its end");
  assert.deepEqual(next.slice(-2).map(({ id }) => id), blocks.slice(-2).map(({ id }) => id));
  assert.equal(new Set(next.map(({ id }) => id)).size, next.length);
  assert.deepEqual([movedCaret(2, "hello", "hello you"), movedCaret(5, "hello", "oh hello"), movedCaret(3, "abcdef", "abXef")], [2, 8, 3]);
});
