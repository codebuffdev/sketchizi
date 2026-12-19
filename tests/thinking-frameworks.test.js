import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  FRAMEWORKS, FRAMEWORK_CATEGORIES, frameworkById, frameworksInCategory, layoutFramework, quickPickFrameworks, searchFrameworks,
} from "../src/features/thinking/frameworksData.js";
import { insertFramework } from "../src/features/thinking/frameworkInsert.js";
import { buildTodoGroups, tasksFromChecked, todoChecklistMarkdown, toMarkdownOutline } from "../src/features/thinking/exportModel.js";
import { addCard, addEdge, createBoard, SEMANTIC_TYPE_IDS } from "../src/features/thinking/thinkingModel.js";

const T = 1_700_000_000_000;
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("there are ten frameworks (three per category, plus the Mind Map under Plan & Structure), with unique ids", () => {
  assert.equal(FRAMEWORKS.length, 10);
  assert.equal(new Set(FRAMEWORKS.map((fw) => fw.id)).size, 10);
  for (const category of FRAMEWORK_CATEGORIES) assert.equal(frameworksInCategory(category.id).length, category.id === "plan" ? 4 : 3, category.label);
  assert.equal(frameworksInCategory("all").length, 10);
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
  assert.deepEqual(types("five-whys", "symptom"), ["note"]);
  assert.deepEqual(types("five-whys", "whys"), ["question", "question", "question", "question"]);
  assert.deepEqual(types("five-whys", "root"), ["insight"]);
  assert.deepEqual(types("pre-mortem", "modes"), ["hypothesis", "hypothesis"]);
  assert.deepEqual(types("impact-effort", "quick"), ["hypothesis"]);
  assert.deepEqual(types("impact-effort", "park"), ["question"]);
  assert.deepEqual(types("swot", "s"), ["insight"]);
  assert.deepEqual(types("swot", "t"), ["question"]);
  assert.deepEqual(types("gap-analysis", "target"), ["hypothesis"]);
});

test("quick picks are the four core frameworks plus Mind Map, in order, and First-Principles is the recommended one", () => {
  assert.deepEqual(quickPickFrameworks().map((fw) => fw.id), ["first-principles", "five-whys", "pre-mortem", "pros-cons-unknowns", "mind-map"]);
  assert.deepEqual(FRAMEWORKS.filter((fw) => fw.recommended).map((fw) => fw.id), ["first-principles"]);
});

test("search matches title, description and category, ignoring case", () => {
  assert.deepEqual(searchFrameworks("swot").map((fw) => fw.id), ["swot"]);
  assert.ok(searchFrameworks("ROOT CAUSE").some((fw) => fw.id === "five-whys"));
  assert.equal(searchFrameworks("debug").length, 3); // category label "Debug & Root Cause"
  assert.equal(searchFrameworks("  ").length, 10);
  assert.equal(searchFrameworks("zzzz").length, 0);
});

test("layout: zones never overlap each other and every card sits inside its own zone", () => {
  for (const fw of FRAMEWORKS) {
    const layout = layoutFramework(fw);
    layout.zones.forEach((a, i) => layout.zones.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), `${fw.id}: ${a.key} vs ${b.key}`)));
    for (const card of layout.cards) {
      const zone = layout.zones.find((z) => z.key === card.zoneKey);
      assert.ok(card.x >= zone.x && card.x + 260 <= zone.x + zone.width, `${fw.id}/${card.key} x`);
      assert.ok(card.y >= zone.y && card.y + 112 <= zone.y + zone.height, `${fw.id}/${card.key} y`);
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

test("every framework inserts cleanly, and inserting all ten onto one board never overlaps existing nodes", () => {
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
  board.cards.forEach((a, i) => board.cards.slice(i + 1).forEach((b) => assert.ok(!overlaps({ ...a, height: 112 }, { ...b, height: 112 }), `${a.title} vs ${b.title}`)));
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
  const { board } = insertFramework(createBoard({ now: T }), "swot", 0, 0, T);
  const md = toMarkdownOutline(board);
  for (const heading of ["## Strengths", "## Weaknesses", "## Opportunities", "## Threats"]) assert.ok(md.includes(heading), heading);
  assert.ok(md.indexOf("## Strengths") < md.indexOf("## Weaknesses"));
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
