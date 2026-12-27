import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  CARD_SLOT, FRAMEWORKS, FRAMEWORK_CATEGORIES, frameworkById, frameworksInCategory, layoutFramework, quickPickFrameworks, searchFrameworks,
} from "../src/features/thinking/frameworksData.js";
import { insertFramework } from "../src/features/thinking/frameworkInsert.js";
import { buildTodoGroups, tasksFromChecked, todoChecklistMarkdown, toMarkdownOutline } from "../src/features/thinking/exportModel.js";
import { addCard, addCardToCluster, addEdge, createBoard, makeRoomBelow, normalizeBoard, SEMANTIC_TYPE_IDS, unresolvedQuestions, updateCard } from "../src/features/thinking/thinkingModel.js";

const T = 1_700_000_000_000;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("frameworks have unique ids, a real category and one-line descriptions, and every category has some", () => {
  assert.equal(new Set(FRAMEWORKS.map((fw) => fw.id)).size, FRAMEWORKS.length);
  assert.equal(FRAMEWORK_CATEGORIES.reduce((n, category) => n + frameworksInCategory(category.id).length, 0), FRAMEWORKS.length);
  for (const category of FRAMEWORK_CATEGORIES) assert.ok(frameworksInCategory(category.id).length >= 3, category.label);
  assert.equal(frameworksInCategory("all").length, FRAMEWORKS.length);
  for (const fw of FRAMEWORKS) assert.ok(fw.description.length <= 50, fw.description);
  for (const zone of FRAMEWORKS.flatMap((fw) => fw.zones)) assert.ok(zone.title.length <= 20 || zone.cols > 1, `"${zone.title}" is cut off in its zone`);
});

test("starter cards are empty with a hint, so nothing has to be deleted before writing", () => {
  for (const fw of FRAMEWORKS) {
    const { board } = insertFramework(createBoard({ now: T }), fw, 0, 0, T);
    for (const card of board.cards) { assert.equal(card.title + card.body, ""); assert.ok(card.hint, fw.id); }
    assert.deepEqual(normalizeBoard(JSON.parse(JSON.stringify(board))).cards.map((c) => c.hint), board.cards.map((c) => c.hint), "hints survive saving");
    // Not filled in: no task, no open question, nothing in the outline.
    assert.deepEqual(buildTodoGroups(board), []);
    assert.deepEqual(unresolvedQuestions(board), []);
    for (const card of board.cards) assert.ok(!toMarkdownOutline(board).includes(card.hint), card.hint);
  }
  assert.ok(!("hint" in addCard(createBoard({ now: T }), { title: "x" }, T).card));
});

test("pros and cons has a place for pros and one for cons", () => {
  assert.deepEqual(frameworkById("pros-cons-unknowns").zones.map((z) => z.title), ["Pros", "Cons", "Don't know yet", "Decision"]);
});

test("adding cards to a zone: they line up under each other, the zone grows, and zones below move with their cards", () => {
  let { board } = insertFramework(createBoard({ now: T }), "pros-cons-unknowns", 0, 0, T);
  const pros = board.clusters.find((c) => c.title === "Pros");
  for (let i = 0; i < 6; i += 1) board = addCardToCluster(board, pros.id, { title: `reason ${i}` }, T + i).board;
  const inside = board.cards.filter((c) => c.clusterId === pros.id);
  assert.equal(inside.length, 8);
  assert.equal(new Set(inside.map((c) => c.x)).size, 1);
  const zoneOf = (card) => board.clusters.find((c) => c.id === card.clusterId);
  for (const card of board.cards) { const z = zoneOf(card); assert.ok(card.y >= z.y && card.y + card.height <= z.y + z.height, `${z.title} holds its card`); }
  board.clusters.forEach((a, i) => board.clusters.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${a.title} vs ${b.title}`)));
  board.cards.forEach((a, i) => board.cards.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b))));
  // A wide zone fills its columns side by side.
  let eight = insertFramework(createBoard({ now: T }), "crazy-eights", 0, 0, T).board;
  const zone = eight.clusters[0];
  for (let i = 0; i < 4; i += 1) eight = addCardToCluster(eight, zone.id, {}, T).board;
  assert.equal(new Set(eight.cards.slice(8).map((c) => c.x)).size, 4);
  assert.equal(addCardToCluster(eight, "nope").card, null);
});

test("every starter card uses a real card type and every edge points at a real card", () => {
  for (const fw of FRAMEWORKS) {
    const keys = new Set();
    for (const zone of fw.zones) for (const card of zone.cards) { assert.ok(SEMANTIC_TYPE_IDS.includes(card.type), `${fw.id}/${card.key}`); keys.add(card.key); }
    for (const [from, to] of fw.edges) assert.ok(keys.has(from) && keys.has(to), `${fw.id}: ${from}->${to}`);
  }
});

test("the spec's card types per framework", () => {
  const types = (id, zoneKey) => frameworkById(id).zones.find((z) => z.key === zoneKey).cards.map((c) => c.type);
  assert.deepEqual(types("first-principles", "solution"), ["hypothesis"]);
  assert.deepEqual(types("impact-effort", "quick"), ["hypothesis"]);
  assert.deepEqual(types("swot", "s"), ["insight"]);
  assert.deepEqual(types("swot", "t"), ["question"]);
  assert.deepEqual(types("gap-analysis", "target"), ["hypothesis"]);
});

test("quick picks cover getting ideas, finding a cause, deciding and planning", () => {
  assert.deepEqual(quickPickFrameworks().map((fw) => fw.id), ["how-might-we", "scamper", "five-whys", "pros-cons-unknowns", "impact-effort", "now-next-later"]);
});

test("search matches title, description and category, ignoring case", () => {
  assert.deepEqual(searchFrameworks("swot").map((fw) => fw.id), ["swot"]);
  assert.ok(searchFrameworks("REAL CAUSE").some((fw) => fw.id === "five-whys"));
  assert.equal(searchFrameworks("find the cause").length, 3); // by category
  assert.equal(searchFrameworks("  ").length, FRAMEWORKS.length);
  assert.equal(searchFrameworks("zzzz").length, 0);
});

test("layout: zones never overlap each other and every card sits inside its own zone", () => {
  for (const fw of FRAMEWORKS) {
    const layout = layoutFramework(fw);
    layout.zones.forEach((a, i) => layout.zones.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${fw.id}: ${a.key} vs ${b.key}`)));
    for (const card of layout.cards) {
      const zone = layout.zones.find((z) => z.key === card.zoneKey);
      assert.ok(card.x >= zone.x && card.x + 260 <= zone.x + zone.width, `${fw.id}/${card.key} x`);
      assert.ok(card.y >= zone.y && card.y + CARD_SLOT <= zone.y + zone.height, `${fw.id}/${card.key} y`);
    }
    for (const zone of layout.zones) assert.ok(zone.x + zone.width <= layout.width && zone.y + zone.height <= layout.height);
  }
});

test("quadrant frameworks lay out as an even 2x2 grid", () => {
  for (const id of ["impact-effort", "swot"]) {
    const { zones } = layoutFramework(frameworkById(id));
    assert.equal(zones.length, 4);
    assert.equal(new Set(zones.map((z) => z.width)).size, 1);
    assert.equal(new Set(zones.map((z) => z.height)).size, 1);
    assert.equal(new Set(zones.map((z) => z.x)).size, 2);
    assert.equal(new Set(zones.map((z) => z.y)).size, 2);
  }
});

test("inserting a framework adds its zones, cards and edges, and each card lands in its zone", () => {
  const fp = frameworkById("first-principles");
  const { board, cardIds, clusterIds } = insertFramework(createBoard({ now: T }), "first-principles", 0, 0, T);
  assert.equal(board.clusters.length, fp.zones.length);
  assert.equal(board.cards.length, 4);
  assert.equal(cardIds.length, 4);
  assert.equal(clusterIds.length, 4);
  assert.equal(board.edges.length, 3);
  const titleOf = (id) => board.clusters.find((c) => c.id === id).title;
  assert.deepEqual(board.cards.map((c) => titleOf(c.clusterId)), ["Core Problem", "Hidden Assumptions", "Fundamental Truths", "New Solution"]);
});

test("5 Whys builds the chain Symptom -> Why 1..4 -> Root Cause", () => {
  const { board } = insertFramework(createBoard({ now: T }), "five-whys", 0, 0, T);
  assert.equal(board.cards.length, 6);
  assert.equal(board.edges.length, 5);
  const byId = new Map(board.cards.map((c) => [c.id, c]));
  const order = [];
  let current = board.edges.find((e) => !board.edges.some((o) => o.targetId === e.sourceId)).sourceId;
  order.push(byId.get(current).type);
  while (board.edges.some((e) => e.sourceId === current)) { current = board.edges.find((e) => e.sourceId === current).targetId; order.push(byId.get(current).type); }
  assert.deepEqual(order, ["note", "question", "question", "question", "question", "insight"]);
});

test("every framework inserts cleanly, and inserting all of them onto one board never overlaps existing nodes", () => {
  let board = createBoard({ now: T });
  board = addCard(board, { title: "Existing", x: 0, y: 0 }, T).board;
  const existingId = board.cards[0].id;
  const before = { ...board.cards[0] };
  for (const [i, fw] of FRAMEWORKS.entries()) {
    const result = insertFramework(board, fw, 0, 0, T + i);
    assert.equal(result.board.cards.length, board.cards.length + fw.zones.reduce((n, z) => n + z.cards.length, 0), fw.id);
    board = result.board;
  }
  assert.equal(board.clusters.length, FRAMEWORKS.reduce((n, fw) => n + fw.zones.length, 0));
  // the card that was there first did not move or change cluster
  const kept = board.cards.find((c) => c.id === existingId);
  assert.equal(kept.x, before.x); assert.equal(kept.y, before.y); assert.equal(kept.clusterId, null);
  // no two zones overlap unless one is a whole different framework's zone (they never are)
  board.clusters.forEach((a, i) => board.clusters.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${a.title} vs ${b.title}`)));
  // no card overlaps another card
  board.cards.forEach((a, i) => board.cards.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${a.title} vs ${b.title}`)));
  // every starter card is inside exactly the cluster that was created for it
  assert.ok(board.cards.filter((c) => c.id !== existingId).every((c) => c.clusterId));
});

test("an unknown framework leaves the board untouched", () => {
  const board = createBoard({ now: T });
  const result = insertFramework(board, "nope", 0, 0, T);
  assert.equal(result.board, board);
  assert.deepEqual(result.cardIds, []);
});

test("todo preview groups hypotheses, insights and OPEN questions only", () => {
  let board = createBoard({ now: T });
  const add = (type, title, extra = {}) => { const r = addCard(board, { type, title, avoidOverlap: false, x: board.cards.length * 300, y: 0, ...extra }, T); board = r.board; return r.card; };
  add("note", "Just a note");
  const hyp = add("hypothesis", "Ship it", { tags: ["launch"], body: "- [ ] write copy\n- [x] done already" });
  const ins = add("insight", "Users want speed");
  const solved = add("question", "Solved question");
  add("question", "Still open");
  board = addEdge(board, solved.id, ins.id, "leads to", T).board;

  const groups = buildTodoGroups(board);
  assert.deepEqual(groups.map((g) => g.type), ["hypothesis", "insight", "question"]);
  assert.deepEqual(groups.find((g) => g.type === "question").items.map((i) => i.text), ["Still open"]);
  assert.ok(!groups.flatMap((g) => g.items).some((i) => i.text === "Just a note"));

  const all = new Set(groups.flatMap((g) => g.items.map((i) => i.id)));
  const md = todoChecklistMarkdown(groups, all);
  assert.match(md, /### Hypotheses to test\n- \[ \] Ship it #launch\n {2}- \[ \] write copy\n/);
  assert.ok(!md.includes("done already"));
  assert.match(md, /- \[ \] Still open/);

  const only = new Set([hyp.id]);
  assert.ok(!todoChecklistMarkdown(groups, only).includes("Still open"));
  assert.equal(todoChecklistMarkdown(groups, new Set()), "");
  const tasks = tasksFromChecked(groups, only);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, "Ship it");
  assert.deepEqual(tasks[0].subtasks, [{ title: "write copy" }]);
});

test("the outline groups by zone and card type", () => {
  const made = insertFramework(createBoard({ now: T }), "swot", 0, 0, T).board;
  const board = { ...made, cards: made.cards.map((c) => ({ ...c, title: `about ${c.hint}` })) };
  const md = toMarkdownOutline(board);
  for (const heading of ["## Strengths", "## Weaknesses", "## Opportunities", "## Threats"]) assert.ok(md.includes(heading), heading);
  assert.ok(md.indexOf("## Strengths") < md.indexOf("## Weaknesses"));
});

test("an idea that grows moves the cards under it down, and the zone with it", () => {
  let { board } = insertFramework(createBoard({ now: T }), "pros-cons-unknowns", 0, 0, T);
  const [first, second] = board.cards;
  assert.equal(makeRoomBelow(board, first.id), board, "nothing to do while it fits");
  board = makeRoomBelow(updateCard(board, first.id, { height: 220 }, T), first.id, T);
  const at = (id) => board.cards.find((c) => c.id === id);
  assert.equal(at(second.id).y, first.y + 220 + 12);
  board.clusters.forEach((a, i) => board.clusters.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${a.title} vs ${b.title}`)));
  for (const c of board.cards) { const z = board.clusters.find((k) => k.id === c.clusterId); assert.ok(c.y + c.height <= z.y + z.height, z.title); }
  const loose = addCard(createBoard({ now: T }), { title: "x" }, T);
  assert.equal(makeRoomBelow(loose.board, loose.card.id), loose.board);
});

test("frameworks search field shows no focus border (wrapper or input)", () => {
  const css = readFileSync(new URL("../src/features/thinking/thinking-frameworks.css", import.meta.url), "utf8");
  // The wrapper keeps its normal border while the auto-focused input is active.
  assert.match(css, /\.tb-fw-search:focus-within \{ border-color: var\(--tb-border\);/);
  assert.doesNotMatch(css, /\.tb-fw-search:focus-within \{ border-color: var\(--tb-accent\)/);
  // The input is borderless and ringless in every state, with !important to beat app-wide input focus styles.
  assert.match(css, /\.app \.tb-root \.tb-fw-search input:focus-visible/);
  assert.match(css, /border: 0 !important;[^}]*outline: none !important;[^}]*box-shadow: none !important;/);
});
