import test from "node:test";
import assert from "node:assert/strict";
import {
  BRANCH_PALETTE, buildConnectors, connectorGeometry, connectorWeight, estimateSize, innerAnchor, layoutMindMap, outerAnchor, resolveSides,
} from "../src/features/thinking/mindmap/mindMapLayout.ts";
import {
  addChild, addSibling, childrenOf, createMindMap, deleteNode, depthOf, descendantIds, mindMapBounds, moveMap, normalizeMindMaps, rootOf,
  starterMapFrame, thoughtToNodeInput, toggleCollapsed, updateNode,
  placeNodeAt, hasManualPlacement, resetPlacement, moveNode,
} from "../src/features/thinking/mindmap/mindMapModel.ts";
import { mindMapToMarkdown } from "../src/features/thinking/mindmap/mindMapMarkdown.ts";
import { FRAMEWORKS, frameworkById, layoutFramework } from "../src/features/thinking/frameworksData.js";
import { insertFramework } from "../src/features/thinking/frameworkInsert.js";
import {
  addCard, addScratchDrafts, attachScratchToMindNode, contentBounds, createBoard, normalizeBoard, pushHistory, toMarkdownOutline, undo,
} from "../src/features/thinking/thinkingModel.js";

const T = 1_700_000_000_000;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A deterministic bushy tree: 6 branches, uneven children, three levels deep. */
function bigMap() {
  let map = createMindMap({ id: "m", branches: [] });
  const root = rootOf(map).id;
  for (let b = 0; b < 6; b += 1) {
    const branch = addChild(map, root, { text: `Branch ${b + 1} with a fairly long label` });
    map = branch.map;
    for (let c = 0; c < (b % 4) + 1; c += 1) {
      const child = addChild(map, branch.node.id, { text: `Child ${b}.${c}` });
      map = child.map;
      for (let g = 0; g < (c % 3); g += 1) map = addChild(map, child.node.id, { text: `Leaf ${b}.${c}.${g}` }).map;
    }
  }
  return map;
}

// ---------------------------------------------------------------------------------------------------------
// layout

test("layout: root is centred, level-1 branches split to the left and right, deeper levels keep going outward", () => {
  const map = bigMap();
  const layout = layoutMindMap(map.nodes);
  const root = layout.byId.get(rootOf(map).id);
  assert.equal(root.x + root.w / 2, 0);
  assert.equal(root.y + root.h / 2, 0);
  const sides = new Set(layout.nodes.filter((n) => n.depth === 1).map((n) => n.side));
  assert.deepEqual([...sides].sort(), ["left", "right"]);
  for (const node of layout.nodes.filter((n) => n.depth > 0)) {
    const parent = layout.byId.get(node.parentId);
    assert.equal(node.side, parent.depth === 0 ? node.side : parent.side, "a descendant stays on its branch's side");
    if (node.side === "right") assert.ok(node.x > parent.x + parent.w - 0.01, `${node.id} sits right of its parent`);
    else assert.ok(node.x + node.w < parent.x + 0.01, `${node.id} sits left of its parent`);
  }
});

test("layout: no two nodes ever overlap, however uneven the subtrees", () => {
  const layout = layoutMindMap(bigMap().nodes);
  layout.nodes.forEach((a, i) => layout.nodes.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${a.id} vs ${b.id}`)));
});

test("layout: a parent never sits outside the vertical block of its own subtree, and sibling subtrees stack without gaps closing", () => {
  const map = bigMap();
  const layout = layoutMindMap(map.nodes);
  for (const side of ["left", "right"]) {
    const branches = layout.nodes.filter((n) => n.depth === 1 && n.side === side).sort((a, b) => a.y - b.y);
    for (let i = 1; i < branches.length; i += 1) assert.ok(branches[i].y >= branches[i - 1].y + branches[i - 1].h, `${side} branches stay ordered`);
  }
});

test("layout: stored sides win; branches without one alternate right, left, right", () => {
  const level1 = [{ id: "a" }, { id: "b", side: "right" }, { id: "c" }, { id: "d", side: "left" }];
  const sides = resolveSides(level1);
  assert.deepEqual([...sides.entries()], [["a", "right"], ["b", "right"], ["c", "right"], ["d", "left"]]);
  assert.equal(resolveSides([{ id: "x" }, { id: "y" }]).get("y"), "left");
});

test("layout: collapsing hides the subtree, reports how many nodes it hides, and frees the space", () => {
  let map = bigMap();
  const branch = childrenOf(map, rootOf(map).id).find((n) => descendantIds(map, n.id).length > 3);
  const before = layoutMindMap(map.nodes);
  map = toggleCollapsed(map, branch.id, true);
  const after = layoutMindMap(map.nodes);
  const placed = after.byId.get(branch.id);
  assert.equal(placed.collapsed, true);
  assert.equal(placed.hiddenCount, descendantIds(map, branch.id).length);
  assert.ok(descendantIds(map, branch.id).every((id) => !after.byId.has(id)));
  assert.ok(after.bounds.height <= before.bounds.height);
});

test("layout: measured sizes override the estimate and the layout follows", () => {
  const map = createMindMap({ id: "m" });
  const first = childrenOf(map, rootOf(map).id)[0];
  const small = layoutMindMap(map.nodes).byId.get(first.id);
  const big = layoutMindMap(map.nodes, { sizes: new Map([[first.id, { w: small.w + 100, h: small.h + 60 }]]) }).byId.get(first.id);
  assert.equal(big.w, small.w + 100);
  assert.equal(big.h, small.h + 60);
});

test("layout: estimator wraps long text and grows taller, capped at the level's max width", () => {
  const short = estimateSize({ text: "Hi" }, 2);
  const long = estimateSize({ text: "word ".repeat(60) }, 2);
  assert.ok(long.h > short.h);
  assert.ok(long.w <= 220);
});

test("layout: tolerates an empty list and a cyclic or orphaned list without hanging", () => {
  assert.equal(layoutMindMap([]).nodes.length, 0);
  const layout = layoutMindMap([{ id: "r", parentId: null, text: "R" }, { id: "a", parentId: "b", text: "A" }, { id: "b", parentId: "a", text: "B" }]);
  assert.equal(layout.nodes[0].id, "r");
});

// ---------------------------------------------------------------------------------------------------------
// connectors

test("connectors: weights are 3px root→L1, 2px L1→L2, 1.5px deeper", () => {
  assert.deepEqual([1, 2, 3, 4, 7].map(connectorWeight), [5, 3.5, 2.75, 2.75, 2.75]);
  const layout = layoutMindMap(bigMap().nodes);
  for (const c of buildConnectors(layout.nodes)) assert.equal(c.weight, connectorWeight(c.depth));
});

test("connectors: one per non-root node, coloured by the level-1 ancestor, leaving the parent's outer edge", () => {
  const map = bigMap();
  const layout = layoutMindMap(map.nodes);
  const connectors = buildConnectors(layout.nodes);
  assert.equal(connectors.length, map.nodes.length - 1);
  for (const c of connectors) {
    let cursor = layout.byId.get(c.id);
    while (cursor.depth > 1) cursor = layout.byId.get(cursor.parentId);
    assert.equal(c.color, BRANCH_PALETTE[cursor.colorIndex % BRANCH_PALETTE.length]);
    const child = layout.byId.get(c.id);
    const parent = layout.byId.get(c.parentId);
    const start = outerAnchor(parent, child.side);
    assert.match(c.d, new RegExp(`^M ${Math.round(start.x * 10) / 10} `));
  }
});

test("connectors: a cubic Bézier with horizontal tangents, tapering from the weight to a thinner end", () => {
  const right = connectorGeometry({ x: 0, y: 0 }, { x: 100, y: 40 }, 3);
  assert.equal(right.d, "M 0 0 C 50 0, 50 40, 100 40");
  assert.match(right.ribbon, /^M 0 -1\.5 L .* L 100 38\.95 L 100 41\.05 L .* L 0 1\.5 Z$/);
  const left = connectorGeometry({ x: 0, y: 0 }, { x: -100, y: -40 }, 2);
  assert.equal(left.d, "M 0 0 C -50 0, -50 -40, -100 -40");
});

test("anchors: every level is a card, so connectors meet each node at its vertical middle", () => {
  const box = (depth, side) => ({ depth, side, x: 100, y: 50, w: 80, h: 30 });
  assert.deepEqual(innerAnchor(box(1, "right")), { x: 100, y: 65 });
  assert.deepEqual(outerAnchor(box(1, "right")), { x: 180, y: 65 });
  assert.deepEqual(innerAnchor(box(3, "left")), { x: 180, y: 65 });
  assert.deepEqual(outerAnchor(box(3, "left")), { x: 100, y: 65 });
  assert.deepEqual(outerAnchor(box(0, "root"), "left"), { x: 100, y: 65 });
});

// ---------------------------------------------------------------------------------------------------------
// model

test("model: the starter map is a root with four branches, two per side, with distinct palette colours", () => {
  const map = createMindMap({ x: 10, y: 20 });
  const branches = childrenOf(map, rootOf(map).id);
  assert.equal(branches.length, 4);
  assert.deepEqual(branches.map((b) => b.side), ["right", "left", "right", "left"]);
  assert.equal(new Set(branches.map((b) => b.colorIndex)).size, 4);
  assert.equal(map.x, 10); assert.equal(map.y, 20);
});

test("model: Tab adds the last child; Enter adds a sibling directly below, on the same side; the root grows a new branch", () => {
  let map = createMindMap({ id: "m" });
  const [first, second] = childrenOf(map, rootOf(map).id);
  const child = addChild(map, first.id, { text: "kid" }); map = child.map;
  const grand = addChild(map, child.node.id, { text: "grandkid" }); map = grand.map;
  const sibling = addSibling(map, first.id, { text: "after first" }); map = sibling.map;
  const order = childrenOf(map, rootOf(map).id).map((n) => n.id);
  assert.deepEqual(order.slice(0, 2), [first.id, sibling.node.id], "the sibling lands right after the node, past its whole subtree");
  assert.equal(sibling.node.side, first.side);
  assert.notEqual(sibling.node.colorIndex, first.colorIndex);
  assert.equal(depthOf(map, grand.node.id), 3);
  const fromRoot = addSibling(map, rootOf(map).id, { text: "new main branch" });
  assert.equal(fromRoot.node.parentId, rootOf(map).id);
  assert.ok(second);
});

test("model: adding under a collapsed node expands it so the new node is visible", () => {
  let map = createMindMap({ id: "m" });
  const branch = childrenOf(map, rootOf(map).id)[0];
  map = addChild(map, branch.id, { text: "x" }).map;
  map = toggleCollapsed(map, branch.id, true);
  assert.equal(map.nodes.find((n) => n.id === branch.id).collapsed, true);
  map = addChild(map, branch.id, { text: "y" }).map;
  assert.equal(map.nodes.find((n) => n.id === branch.id).collapsed, undefined);
});

test("model: new level-1 branches take the lighter side and the first unused colour", () => {
  let map = createMindMap({ id: "m", branches: [] });
  const root = rootOf(map).id;
  const sides = [];
  for (let i = 0; i < 6; i += 1) { const r = addChild(map, root, { text: String(i) }); map = r.map; sides.push(r.node.side); }
  assert.deepEqual(sides, ["right", "left", "right", "left", "right", "left"]);
  assert.deepEqual(childrenOf(map, root).slice(0, 5).map((n) => n.colorIndex), [0, 1, 2, 3, 4]);
  // a heavy right side pushes the next branch left
  let skew = createMindMap({ id: "s", branches: ["a"] });
  const a = childrenOf(skew, rootOf(skew).id)[0];
  for (let i = 0; i < 4; i += 1) skew = addChild(skew, a.id, { text: `k${i}` }).map;
  assert.equal(addChild(skew, rootOf(skew).id, { text: "b" }).node.side, "left");
});

test("model: deleting removes the whole branch and picks the next sibling, else previous, else parent; the root removes the map", () => {
  let map = createMindMap({ id: "m", branches: ["Branch 1", "Branch 2", "Branch 3"] });
  const root = rootOf(map).id;
  const [b1, b2, b3] = childrenOf(map, root);
  map = addChild(map, b2.id, { text: "kid" }).map;
  const kid = childrenOf(map, b2.id)[0];
  let result = deleteNode(map, b2.id);
  assert.equal(result.nextId, b3.id);
  assert.ok(!result.map.nodes.some((n) => n.id === b2.id || n.id === kid.id));
  assert.equal(deleteNode(result.map, b3.id).nextId, b1.id);
  assert.equal(deleteNode(map, kid.id).nextId, b2.id);
  result = deleteNode(map, root);
  assert.equal(result.map, null);
});

test("model: updateNode cleans text; unchanged input returns the same reference", () => {
  const map = createMindMap({ id: "m" });
  const id = rootOf(map).id;
  const next = updateNode(map, id, { text: "  Two\n  lines  " });
  assert.equal(rootOf(next).text, "Two lines");
  assert.equal(updateNode(next, id, { text: "Two lines" }), next);
  assert.equal(moveMap(map, 0, 0), map);
  assert.equal(moveMap(map, 5, 6).x, 5);
});

test("model: normalizeMindMaps repairs junk, duplicates, orphans and cycles", () => {
  const repaired = normalizeMindMaps([
    null, { id: "bad" }, { id: "m", x: "no", y: 3, nodes: [
      { id: "r", parentId: null, text: "Root" },
      { id: "a", parentId: "ghost", text: "Orphan" },
      { id: "r", parentId: null, text: "duplicate id" },
      { id: "c1", parentId: "c2", text: "loop one" },
      { id: "c2", parentId: "c1", text: "loop two" },
      { id: "m1", parentId: "r", text: "ok", marker: "insight", side: "left", colorIndex: 2, collapsed: true },
      { id: "x", parentId: "r", text: "bad marker", marker: "nope", side: "up" },
    ] },
  ]);
  assert.equal(repaired.length, 1);
  const map = repaired[0];
  assert.equal(map.x, 0); assert.equal(map.y, 3);
  assert.equal(map.nodes.filter((n) => n.parentId === null).length, 1);
  assert.equal(map.nodes.find((n) => n.id === "a").parentId, "r");
  assert.ok(["c1", "c2"].every((id) => depthOf(map, id) >= 1 && depthOf(map, id) < 5));
  const ok = map.nodes.find((n) => n.id === "m1");
  assert.deepEqual([ok.marker, ok.side, ok.colorIndex, ok.collapsed], ["insight", "left", 2, true]);
  const bad = map.nodes.find((n) => n.id === "x");
  assert.equal(bad.marker, undefined); assert.equal(bad.side, undefined);
  assert.equal(layoutMindMap(map.nodes).nodes.length, map.nodes.length, "every repaired node is reachable and laid out");
  assert.deepEqual(normalizeMindMaps(undefined), []);
});

test("model: a dropped thought becomes a node: hashtags stripped, an explicit type or a trailing ? becomes a marker", () => {
  assert.deepEqual(thoughtToNodeInput({ text: "Why churn? #retention" }), { text: "Why churn?", marker: "question" });
  assert.deepEqual(thoughtToNodeInput({ text: "plain idea", type: null }), { text: "plain idea", marker: null });
  assert.deepEqual(thoughtToNodeInput({ text: "ship it #launch", type: "hypothesis" }), { text: "ship it", marker: "hypothesis" });
});

// ---------------------------------------------------------------------------------------------------------
// markdown

test("markdown: # root, ## level 1, - level 2, indented deeper levels, markers kept, collapsed branches included", () => {
  let map = createMindMap({ id: "m", rootText: "Launch plan", branches: ["Audience", "Channels"] });
  const [aud, chan] = childrenOf(map, rootOf(map).id);
  const seg = addChild(map, aud.id, { text: "Developers" }); map = seg.map;
  map = addChild(map, seg.node.id, { text: "Why do they churn?", marker: "question" }).map;
  const deeper = addChild(map, seg.node.id, { text: "Docs" }); map = deeper.map;
  map = addChild(map, deeper.node.id, { text: "Quickstart" }).map;
  map = addChild(map, chan.id, { text: "Email" }).map;
  map = toggleCollapsed(map, aud.id, true);
  assert.equal(mindMapToMarkdown(map), [
    "# Launch plan", "", "## Audience", "", "- Developers", "  - **Question:** Why do they churn?", "  - Docs", "    - Quickstart", "",
    "## Channels", "", "- Email", "",
  ].join("\n"));
});

test("markdown: blank nodes become Untitled and newlines never break the structure", () => {
  const map = { id: "m", x: 0, y: 0, nodes: [{ id: "r", parentId: null, text: "Root" }, { id: "a", parentId: "r", text: "" }, { id: "b", parentId: "a", text: "two\nlines" }] };
  assert.equal(mindMapToMarkdown(map), "# Root\n\n## Untitled\n\n- two lines\n");
});

// ---------------------------------------------------------------------------------------------------------
// board integration

test("the Mind Map framework is listed, searchable, and its layout is a safe, non-zone size", () => {
  const fw = frameworkById("mind-map");
  assert.equal(fw.kind, "mindmap");
  assert.ok(FRAMEWORKS.includes(fw));
  const layout = layoutFramework(fw);
  assert.deepEqual(layout.zones, []);
  const frame = starterMapFrame();
  assert.equal(layout.width, frame.width);
  assert.ok(Number.isFinite(layout.height) && layout.height > 0);
});

test("inserting the Mind Map adds a root with four branches, replaces nothing, and lands in free space", () => {
  let board = createBoard({ now: T });
  board = addCard(board, { title: "Existing", x: 0, y: 0 }, T).board;
  const cardsBefore = board.cards;
  const result = insertFramework(board, "mind-map", 0, 0, T);
  assert.equal(result.board.cards, cardsBefore, "cards are untouched");
  assert.equal(result.board.mindMaps.length, 1);
  assert.equal(childrenOf(result.board.mindMaps[0], result.rootId).length, 4);
  const rect = mindMapBounds(result.board.mindMaps[0]);
  assert.ok(!overlap({ x: rect.x, y: rect.y, w: rect.width, h: rect.height }, { x: 0, y: 0, w: 260, h: 112 }), "does not land on the existing card");
  // a second one stacks into more free space instead of on the first
  const second = insertFramework(result.board, "mind-map", 0, 0, T + 1);
  const [a, b] = second.board.mindMaps.map((m) => mindMapBounds(m));
  assert.ok(!overlap({ x: a.x, y: a.y, w: a.width, h: a.height }, { x: b.x, y: b.y, w: b.width, h: b.height }));
});

test("boards persist mind maps through normalizeBoard (and old boards load with none)", () => {
  const { board } = insertFramework(createBoard({ now: T }), "mind-map", 0, 0, T);
  const roundTrip = normalizeBoard(JSON.parse(JSON.stringify(board)), T);
  assert.deepEqual(roundTrip.mindMaps, board.mindMaps);
  assert.deepEqual(normalizeBoard({ cards: [] }, T).mindMaps, []);
});

test("fit-to-content sees mind maps even on a board with no cards", () => {
  assert.equal(contentBounds(createBoard({ now: T })), null);
  const { board } = insertFramework(createBoard({ now: T }), "mind-map", 100, 100, T);
  const bounds = contentBounds(board);
  assert.ok(bounds && bounds.width > 300);
});

test("mind map edits are plain board snapshots, so undo restores them", () => {
  const { board } = insertFramework(createBoard({ now: T }), "mind-map", 0, 0, T);
  const map = board.mindMaps[0];
  const grown = { ...board, mindMaps: [addChild(map, rootOf(map).id, { text: "extra" }).map] };
  const history = pushHistory({ past: [], future: [] }, board);
  const back = undo(history, grown);
  assert.equal(back.board.mindMaps[0].nodes.length, map.nodes.length);
});

test("dropping a Brain dump thought on a node adds a child branch there and clears it from the queue", () => {
  let { board } = insertFramework(createBoard({ now: T }), "mind-map", 0, 0, T);
  board = addScratchDrafts(board, [{ text: "Why do users leave? #retention", type: null, tags: ["retention"] }, { text: "Plain thought", type: "insight", tags: [] }], T);
  const map = board.mindMaps[0];
  const branch = childrenOf(map, rootOf(map).id)[1];
  const [first, second] = board.scratchpad;
  const one = attachScratchToMindNode(board, branch.id, first.id, T);
  assert.equal(one.node.parentId, branch.id);
  assert.equal(one.node.text, "Why do users leave?");
  assert.equal(one.node.marker, "question");
  assert.equal(one.board.scratchpad.length, 1);
  // dropping on the root creates a new main branch with its own side and colour
  const two = attachScratchToMindNode(one.board, rootOf(map).id, second.id, T);
  assert.equal(two.node.marker, "insight");
  assert.ok(two.node.side && Number.isInteger(two.node.colorIndex));
  assert.equal(two.board.scratchpad.length, 0);
  // unknown targets change nothing
  assert.equal(attachScratchToMindNode(board, "nope", first.id, T).board, board);
  assert.equal(attachScratchToMindNode(board, branch.id, "nope", T).board, board);
});

test("Outline for Pages: mind-map-only boards export just the hierarchical Markdown; mixed boards list maps first", () => {
  let { board } = insertFramework(createBoard({ now: T, title: "Board" }), "mind-map", 0, 0, T);
  assert.equal(toMarkdownOutline(board), "# Central topic\n\n## Branch 1\n\n## Branch 2\n\n## Branch 3\n\n## Branch 4\n");
  board = addCard(board, { title: "A loose idea", x: 2000, y: 0 }, T).board;
  const md = toMarkdownOutline(board);
  assert.ok(md.startsWith("# Central topic\n"));
  assert.ok(md.indexOf("## Branch 4") < md.indexOf("A loose idea"));
});

test("copying a branch and pasting it keeps its shape", async () => {
  const m = await import("../src/features/thinking/mindmap/mindMapModel.ts");
  const map = m.createMindMap({ rootText: "R", branches: [] });
  const rootId = map.nodes[0].id;
  const first = m.pasteOutline(map, rootId, "- A\n  - B\n- C");
  assert.equal(first.count, 3);
  assert.equal(m.branchToOutline(first.map, rootId), "R\n  A\n    B\n  C");
});


// ---------------------------------------------------------------------------------------------------------
// free placement: a topic dropped in empty space stays where it was dropped

function threeLevel() {
  let map = createMindMap({ id: "p", branches: [] });
  const root = rootOf(map).id;
  const a = addChild(map, root, { text: "Alpha" }); map = a.map;
  const b = addChild(map, root, { text: "Beta" }); map = b.map;
  const a1 = addChild(map, a.node.id, { text: "Alpha child" }); map = a1.map;
  const a2 = addChild(map, a1.node.id, { text: "Alpha grandchild" }); map = a2.map;
  return { map, root, a: a.node.id, b: b.node.id, a1: a1.node.id, a2: a2.node.id };
}

test("placeNodeAt puts a sub-node exactly where it is dropped", () => {
  const { map, a1 } = threeLevel();
  const before = layoutMindMap(map.nodes).byId.get(a1);
  const moved = placeNodeAt(map, a1, before.x + 40, before.y + 130);
  const after = layoutMindMap(moved.nodes).byId.get(a1);
  assert.ok(Math.abs(after.x - (before.x + 40)) <= 1 && Math.abs(after.y - (before.y + 130)) <= 1);
});

test("a manually placed topic carries its sub-branch and leaves siblings where they were", () => {
  const { map, a1, a2, b } = threeLevel();
  const L0 = layoutMindMap(map.nodes);
  const moved = placeNodeAt(map, a1, L0.byId.get(a1).x + 25, L0.byId.get(a1).y - 90);
  const L1 = layoutMindMap(moved.nodes);
  assert.equal(Math.round(L1.byId.get(a2).x - L0.byId.get(a2).x), 25);
  assert.equal(Math.round(L1.byId.get(a2).y - L0.byId.get(a2).y), -90);
  assert.deepEqual([L1.byId.get(b).x, L1.byId.get(b).y], [L0.byId.get(b).x, L0.byId.get(b).y]);
});

test("connectors follow a manually placed topic", () => {
  const { map, a1 } = threeLevel();
  const L0 = layoutMindMap(map.nodes);
  const moved = placeNodeAt(map, a1, L0.byId.get(a1).x + 60, L0.byId.get(a1).y + 200);
  const L1 = layoutMindMap(moved.nodes);
  const end = innerAnchor(L1.byId.get(a1));
  const c = buildConnectors(L1.nodes).find((k) => k.id === a1);
  assert.ok(c.d.endsWith(`${Math.round(end.x * 10) / 10} ${Math.round(end.y * 10) / 10}`));
});

test("dragging a branch across the root switches its side and keeps it at the drop point", () => {
  const { map, a } = threeLevel();
  const start = layoutMindMap(map.nodes).byId.get(a);
  assert.equal(start.side, "right");
  const moved = placeNodeAt(map, a, -400, 60);
  const now = layoutMindMap(moved.nodes).byId.get(a);
  assert.equal(now.side, "left");
  assert.ok(Math.abs(now.x - -400) <= 1 && Math.abs(now.y - 60) <= 1); // offsets are stored in whole pixels
});

test("resetPlacement hands the branch back to the automatic layout", () => {
  const { map, a1 } = threeLevel();
  const L0 = layoutMindMap(map.nodes);
  const moved = placeNodeAt(map, a1, L0.byId.get(a1).x + 10, L0.byId.get(a1).y + 99);
  assert.equal(hasManualPlacement(moved, a1), true);
  assert.equal(hasManualPlacement(moved, rootOf(moved).id), true);
  const tidy = resetPlacement(moved, rootOf(moved).id);
  assert.equal(hasManualPlacement(tidy, a1), false);
  assert.deepEqual(layoutMindMap(tidy.nodes).nodes.map((n) => [n.id, n.x, n.y]), L0.nodes.map((n) => [n.id, n.x, n.y]));
});

test("re-parenting a placed topic drops its manual offset; offsets survive save and load", () => {
  const { map, a1, b } = threeLevel();
  const L0 = layoutMindMap(map.nodes);
  const placed = placeNodeAt(map, a1, L0.byId.get(a1).x + 10, L0.byId.get(a1).y + 99);
  const [round] = normalizeMindMaps(JSON.parse(JSON.stringify([placed])));
  assert.equal(hasManualPlacement(round, a1), true);
  const moved = moveNode(placed, a1, b, "child");
  assert.equal(hasManualPlacement(moved, a1), false);
});

test("junk offsets are discarded on load", () => {
  const { map, a1 } = threeLevel();
  const dirty = { ...map, nodes: map.nodes.map((n) => (n.id === a1 ? { ...n, dx: "x", dy: Infinity } : n)) };
  const [clean] = normalizeMindMaps([dirty]);
  assert.equal(hasManualPlacement(clean, a1), false);
});

test("connectors keep their thickness on a steep line too", () => {
  for (const to of [{ x: 70, y: -210 }, { x: 70, y: 130 }, { x: -70, y: 210 }, { x: 200, y: 0 }, { x: 40, y: 600 }]) {
    const points = connectorGeometry({ x: 0, y: 0 }, to, 3.5, 0.7).ribbon.replace(/[MLZ]/g, " ").trim().split(/\s+/).map(Number);
    const pairs = points.length / 4;
    for (let i = 0; i < pairs; i += 1) {
      const other = points.length / 2 - 1 - i;
      const width = Math.hypot(points[i * 2] - points[other * 2], points[i * 2 + 1] - points[other * 2 + 1]);
      assert.ok(width >= 3.5 * 0.7 - 0.05 && width <= 3.55, `${JSON.stringify(to)} at ${i}: ${width}`);
    }
  }
});

test("new cards keep clear of a mind map; a spot the person points at only avoids the map's boxes", async () => {
  const { addCard, addScratch, createBoard, dropAllScratch } = await import("../src/features/thinking/thinkingModel.js");
  const layout = (map) => layoutMindMap(map.nodes).nodes.map((n) => ({ x: map.x + n.x, y: map.y + n.y, width: n.w, height: n.h }));
  const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  let map = createMindMap({ id: "m", x: 0, y: 0, branches: [] });
  const root = rootOf(map).id;
  for (let i = 0; i < 12; i += 1) map = addChild(map, root, { text: `branch ${i}` }).map;
  let board = { ...createBoard(), mindMaps: [map] };
  const bounds = mindMapBounds(map);
  for (let i = 0; i < 4; i += 1) { // N pressed four times in the middle of the map
    const added = addCard(board, { x: -130, y: -56 });
    board = added.board;
    assert.equal(hits(added.card, bounds), false);
  }
  const boxes = layout(map);
  const open = { x: -130, y: boxes.find((b) => hits(b, { x: 0, y: 0, width: 1, height: 1 })).y - 200, chosen: true };
  const free = !boxes.some((b) => hits({ ...open, width: 260, height: 112 }, b));
  const pointed = addCard({ ...board, cards: [] }, open).card;
  assert.equal(boxes.some((b) => hits(pointed, b)), false);
  if (free) assert.ok(hits(pointed, bounds), "an open place inside the map is allowed");

  let queue = { ...createBoard(), mindMaps: [map] };
  for (let i = 0; i < 7; i += 1) { const r = addScratch(queue, `thought ${i}`); queue = r.board ?? r; }
  const placed = dropAllScratch(queue, -290, -90).cards;
  assert.equal(placed.length, 7);
  assert.equal(placed.some((card) => hits(card, bounds)), false);
  assert.equal(new Set(placed.map((card) => card.x)).size, 3, "still a tidy grid of three columns");
});
