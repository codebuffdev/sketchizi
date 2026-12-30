import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMeasuredHeights, addCard, addCluster, addEdge, addScratch, assignClusters, bezierBetween, cardsToTaskInputs, createBoard, createHistory, deleteCards,
  deleteCluster, dropScratch, duplicateCards, findFreeRect, findFreeSlot, fitViewport, insertTemplate, moveCluster, normalizeBoard, normalizeTag,
  parseBody, pickAnchors, pushHistory, redo, screenToWorld, spawnChild, spawnSibling, toMarkdownOutline, toggleCheckbox, undo,
  unresolvedQuestions, updateCard, updateEdge, zoomAt, MAX_ZOOM, MIN_ZOOM,
} from "../src/features/thinking/thinkingModel.js";
import * as model from "../src/features/thinking/thinkingModel.js";

const T = 1_700_000_000_000;

test("new cards never land on top of an existing card", () => {
  let board = createBoard({ now: T });
  board = addCard(board, { x: 0, y: 0 }, T).board;
  const second = addCard(board, { x: 0, y: 0 }, T);
  assert.notDeepEqual([second.card.x, second.card.y], [0, 0]);
  const slot = findFreeSlot(board, 0, 0);
  assert.ok(slot.x !== 0 || slot.y !== 0);
});

test("Tab spawns a connected child to the right; Enter spawns a sibling under the same parent", () => {
  let board = addCard(createBoard({ now: T }), { x: 0, y: 0, title: "root" }, T).board;
  const root = board.cards[0];
  const child = spawnChild(board, root.id, T);
  assert.equal(child.board.edges.length, 1);
  assert.ok(child.card.x > root.x + root.width);
  const sibling = spawnSibling(child.board, child.card.id, T);
  assert.equal(sibling.board.edges.filter((edge) => edge.sourceId === root.id).length, 2, "sibling hangs off the same parent");
  assert.ok(sibling.card.y > child.card.y);
});

test("cluster membership follows the card centre and the smallest enclosing cluster wins", () => {
  let board = createBoard({ now: T });
  const outer = addCluster(board, { x: 0, y: 0, width: 800, height: 600 }, T);
  const inner = addCluster(outer.board, { x: 20, y: 20, width: 400, height: 300 }, T);
  const placed = addCard(inner.board, { x: 40, y: 40, avoidOverlap: false }, T);
  assert.equal(placed.card.clusterId, inner.cluster.id);
  const far = addCard(placed.board, { x: 2000, y: 2000 }, T);
  assert.equal(far.card.clusterId, null);
});

test("moving a cluster moves its members; deleting it releases them", () => {
  let board = addCluster(createBoard({ now: T }), { x: 0, y: 0, width: 500, height: 400 }, T);
  const clusterId = board.cluster.id;
  const card = addCard(board.board, { x: 50, y: 50, avoidOverlap: false }, T);
  const moved = moveCluster(card.board, clusterId, 100, 40, T);
  assert.deepEqual([moved.cards[0].x, moved.cards[0].y], [150, 90]);
  assert.deepEqual([moved.clusters[0].x, moved.clusters[0].y], [100, 40]);
  const released = deleteCluster(moved, clusterId, T);
  assert.equal(released.cards.length, 1);
  assert.equal(released.cards[0].clusterId, null);
  // dragging a card out re-derives membership
  const out = assignClusters({ ...moved, cards: moved.cards.map((c) => ({ ...c, x: 5000 })) });
  assert.equal(out.cards[0].clusterId, null);
});

test("edges reject self links and duplicates, and die with their cards", () => {
  let board = createBoard({ now: T });
  const a = addCard(board, { x: 0, y: 0 }, T); const b = addCard(a.board, { x: 400, y: 0 }, T);
  assert.equal(addEdge(b.board, a.card.id, a.card.id).reason, "self");
  const e1 = addEdge(b.board, a.card.id, b.card.id, "", T);
  assert.equal(e1.edge.label, "", "edges default to unlabelled");
  assert.equal(addEdge(e1.board, a.card.id, b.card.id).reason, "duplicate");
  assert.equal(updateEdge(e1.board, e1.edge.id, { label: "solves" }).edges[0].label, "solves");
  assert.equal(deleteCards(e1.board, [a.card.id]).edges.length, 0);
});

test("anchors face each other and the bezier midpoint lies between them", () => {
  const left = { x: 0, y: 0, width: 260, height: 100 };
  const right = { x: 500, y: 20, width: 260, height: 100 };
  const { from, to } = pickAnchors(left, right);
  assert.deepEqual([from.side, to.side], ["right", "left"]);
  const { d, mid } = bezierBetween(from, to);
  assert.match(d, /^M .* C /);
  assert.ok(mid.x > from.x && mid.x < to.x);
  const below = pickAnchors(left, { x: 10, y: 400, width: 260, height: 100 });
  assert.deepEqual([below.from.side, below.to.side], ["bottom", "top"]);
});

test("open questions: resolved by a linked insight or hypothesis in either direction", () => {
  let board = createBoard({ now: T });
  const q1 = addCard(board, { type: "question", title: "q1", x: 0, y: 0 }, T);
  const q2 = addCard(q1.board, { type: "question", title: "q2", x: 0, y: 300 }, T);
  const h = addCard(q2.board, { type: "hypothesis", title: "h", x: 600, y: 0 }, T);
  const n = addCard(h.board, { type: "note", title: "n", x: 600, y: 300 }, T);
  assert.equal(unresolvedQuestions(n.board).length, 2);
  const solved = addEdge(n.board, h.card.id, q1.card.id, "solves", T).board; // hypothesis -> question
  assert.deepEqual(unresolvedQuestions(solved).map((c) => c.title), ["q2"]);
  const noteLink = addEdge(solved, q2.card.id, n.card.id, "", T).board; // a note does not resolve it
  assert.equal(unresolvedQuestions(noteLink).length, 1);
});

test("undo/redo walks snapshots and leaves the viewport alone", () => {
  let board = createBoard({ now: T });
  let history = createHistory();
  history = pushHistory(history, board);
  board = addCard(board, { title: "one" }, T).board;
  history = pushHistory(history, board);
  board = addCard(board, { title: "two", x: 500 }, T).board;
  board = { ...board, viewport: { panX: 40, panY: 40, zoom: 1.5 } };
  const u = undo(history, board);
  assert.equal(u.board.cards.length, 1);
  assert.equal(u.board.viewport.zoom, 1.5);
  const r = redo(u.history, u.board);
  assert.equal(r.board.cards.length, 2);
  assert.equal(undo(createHistory(), board).board, board, "nothing to undo is a no-op");
});

test("zoom anchors at the cursor and clamps to 0.35x-2x", () => {
  const vp = { panX: 100, panY: 50, zoom: 1 };
  const before = screenToWorld(vp, 400, 300);
  const next = zoomAt(vp, 1.5, 400, 300);
  const after = screenToWorld(next, 400, 300);
  assert.ok(Math.abs(before.x - after.x) < 1e-9 && Math.abs(before.y - after.y) < 1e-9);
  assert.equal(zoomAt(vp, 100, 0, 0).zoom, MAX_ZOOM);
  assert.equal(zoomAt(vp, 0.0001, 0, 0).zoom, MIN_ZOOM);
});

test("fit to screen frames all content", () => {
  let board = addCard(createBoard({ now: T }), { x: -400, y: -200 }, T).board;
  board = addCard(board, { x: 1600, y: 900 }, T).board;
  const vp = fitViewport(board, 1000, 600);
  assert.ok(vp.zoom < 1 && vp.zoom >= MIN_ZOOM);
  const tl = { x: -400 * vp.zoom + vp.panX, y: -200 * vp.zoom + vp.panY };
  assert.ok(tl.x >= 0 && tl.y >= 0);
});

test("scratchpad: multi-line paste queues each line; dropping makes a card and removes the item", () => {
  let board = addScratch(createBoard({ now: T }), "why is sync slow?\nuse a queue #architecture\n  \n", T);
  assert.equal(board.scratchpad.length, 2);
  const [q, tagged] = board.scratchpad;
  const first = dropScratch(board, q.id, 0, 0, T);
  assert.equal(first.card.type, "question", "trailing ? becomes a question");
  const second = dropScratch(first.board, tagged.id, 400, 0, T);
  assert.deepEqual(second.card.tags, ["architecture"]);
  assert.equal(second.card.title, "use a queue");
  assert.equal(second.board.scratchpad.length, 0);
});

test("markdown-lite checkboxes parse and toggle by line", () => {
  const body = "intro\n- [ ] ship it\n- [x] plan\n* bullet";
  assert.deepEqual(parseBody(body).map((l) => l.kind), ["text", "check", "check", "bullet"]);
  const toggled = toggleCheckbox(body, 1);
  assert.match(toggled, /- \[x\] ship it/);
  assert.equal(toggleCheckbox(toggled, 2).split("\n")[2], "- [ ] plan");
  assert.equal(toggleCheckbox(body, 0), body, "non-checkbox lines are untouched");
});

test("first-principles template inserts four linked cards in a cluster, blank inserts nothing", () => {
  const board = insertTemplate(createBoard({ now: T }), "first-principles", 0, 0, T);
  assert.equal(board.cards.length, 4);
  assert.equal(board.edges.length, 3);
  assert.equal(board.clusters.length, 1);
  assert.ok(board.cards.every((card) => card.clusterId === board.clusters[0].id));
  assert.equal(insertTemplate(board, "blank", 0, 0), board);
});

test("normalizeBoard repairs dangling edges, bad types and stale cluster links", () => {
  const raw = {
    cards: [{ id: "a", type: "weird", x: "no", clusterId: "gone", tags: ["#UX", "ux", " "] }, { id: "a" }],
    edges: [{ id: "e1", sourceId: "a", targetId: "zzz" }, { id: "e2", sourceId: "a", targetId: "a" }],
    viewport: { zoom: 99 },
  };
  const board = normalizeBoard(raw, T);
  assert.equal(board.cards.length, 1);
  assert.equal(board.cards[0].type, "note");
  assert.equal(board.cards[0].x, 0);
  assert.equal(board.cards[0].clusterId, null);
  assert.deepEqual(board.cards[0].tags, ["ux"]);
  assert.equal(board.edges.length, 0);
  assert.equal(board.viewport.zoom, MAX_ZOOM);
  assert.equal(board.schemaVersion, 1);
  assert.equal(normalizeBoard(null, T).cards.length, 0);
});

test("duplicate offsets the copy; measured height does not bump updatedAt", () => {
  let board = addCard(createBoard({ now: T }), { title: "x", tags: ["a"], x: 0, y: 0 }, T);
  const copy = duplicateCards(board.board, [board.card.id], T + 1000);
  assert.equal(copy.board.cards.length, 2);
  assert.notEqual(copy.cards[0].id, board.card.id);
  const measured = updateCard(board.board, board.card.id, { height: 200 }, T + 5000);
  assert.equal(measured.cards[0].height, 200);
  assert.equal(measured.cards[0].updatedAt, board.card.updatedAt);
  const edited = updateCard(measured, board.card.id, { title: "y" }, T + 6000);
  assert.notEqual(edited.cards[0].updatedAt, board.card.updatedAt);
});

test("hand-off: outline groups by cluster with insights as headings; tasks carry unchecked items", () => {
  let board = addCluster(createBoard({ title: "Sync design", now: T }), { x: 0, y: 0, title: "Storage" }, T).board;
  board = addCard(board, { type: "insight", title: "Writes are the bottleneck", body: "Measured at 40ms", x: 20, y: 40, tags: ["perf"], avoidOverlap: false }, T).board;
  board = addCard(board, { type: "hypothesis", title: "Batch writes", body: "- [ ] prototype\n- [x] read paper", x: 20, y: 200, avoidOverlap: false }, T).board;
  board = addCard(board, { type: "question", title: "What about conflicts?", x: 3000, y: 0 }, T).board;
  const md = toMarkdownOutline(board);
  assert.match(md, /^# Sync design/);
  assert.match(md, /## Storage/);
  assert.match(md, /### Writes are the bottleneck #perf/);
  assert.match(md, /\*\*Hypothesis:\*\* Batch writes/);
  assert.match(md, /## Open questions\n\n- What about conflicts\?/);
  const tasks = cardsToTaskInputs(board.cards.filter((c) => c.type === "hypothesis"));
  assert.deepEqual(tasks[0].subtasks, [{ title: "prototype" }]);
  assert.equal(normalizeTag("#Hello World!"), "hello-world");
});

test("moving an outer cluster carries nested clusters and their cards", () => {
  let b = addCluster(createBoard({ now: T }), { x: 0, y: 0, width: 800, height: 600, title: "outer" }, T);
  const outer = b.cluster;
  const inner = addCluster(b.board, { x: 40, y: 40, width: 300, height: 200, title: "inner" }, T);
  const card = addCard(inner.board, { x: 60, y: 60, avoidOverlap: false }, T);
  assert.equal(card.card.clusterId, inner.cluster.id);
  const moved = moveCluster(card.board, outer.id, 100, 0, T);
  assert.equal(moved.clusters.find((c) => c.id === inner.cluster.id).x, 140);
  assert.equal(moved.cards[0].x, 160);
  // moving the inner one alone leaves the outer where it was
  const innerOnly = moveCluster(card.board, inner.cluster.id, 10, 0, T);
  assert.equal(innerOnly.clusters.find((c) => c.id === outer.id).x, 0);
});

import { readFileSync } from "node:fs";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("thinking tab wiring: mode resolution, tab creation, persistence hook, board mount", () => {
  const icon = read("src/features/workspace/WorkspaceModeIcon.jsx");
  assert.match(read("src/features/workspace/kindIcons.js"), /thinking: "M/);
  assert.match(icon, /tab\?\.type === "thinking" \|\| tab\?\.mode === "thinking"\) return "thinking"/);
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /const isThinkingTab = requestedMode === "thinking"/);
  assert.match(tabs, /thinkingBoard: createThinkingBoard\(/);
  assert.match(tabs, /updateThinkingBoard,\n/);
  const app = read("src/App.jsx");
  assert.match(app, /isThinkingTabActive(?: \|\| isMarkdownTabActive)?(?: \|\| isNetworkTabActive)? \? "desktop-canvas-view-hidden"/);
  assert.match(app, /<ThinkingBoard\s+key=\{activeThinkingTab\.id\}/);
  assert.match(app, /updateThinkingBoard\(activeThinkingTab\.id, board\)/);
});

const rectOf = (c) => ({ x: c.x, y: c.y, w: c.width, h: c.height });
const intersect = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test("a new cluster added with avoidOverlap never lands on an existing cluster or card", () => {
  let board = addCluster(createBoard({ now: T }), { x: 0, y: 0, width: 440, height: 320 }, T).board;
  board = addCard(board, { x: 600, y: 40 }, T).board;
  for (let i = 0; i < 6; i += 1) board = addCluster(board, { x: 0, y: 0, avoidOverlap: true }, T + i + 1).board;
  assert.equal(board.clusters.length, 7);
  for (let i = 0; i < board.clusters.length; i += 1) {
    for (let j = i + 1; j < board.clusters.length; j += 1) assert.equal(intersect(rectOf(board.clusters[i]), rectOf(board.clusters[j])), false, `clusters ${i} and ${j} overlap`);
    board.cards.forEach((card) => assert.equal(intersect(rectOf(board.clusters[i]), { x: card.x, y: card.y, w: card.width, h: card.height }) && card.clusterId !== board.clusters[i].id, false));
  }
  // The default (no flag) keeps the exact coordinates, so existing callers and saved layouts are unaffected.
  const exact = addCluster(createBoard({ now: T }), { x: 12, y: 34 }, T).cluster;
  assert.deepEqual([exact.x, exact.y], [12, 34]);
});

test("findFreeRect returns the start point when it is free and a clear spot when it is not", () => {
  const board = addCluster(createBoard({ now: T }), { x: 0, y: 0, width: 500, height: 400 }, T).board;
  assert.deepEqual(findFreeRect(board, 2000, 2000, 300, 200), { x: 2000, y: 2000 });
  const spot = findFreeRect(board, 100, 100, 300, 200);
  assert.equal(intersect({ x: spot.x, y: spot.y, w: 300, h: 200 }, rectOf(board.clusters[0])), false);
});

test("inserting the same framework repeatedly stacks nothing: clusters and cards stay apart", () => {
  let board = createBoard({ now: T });
  for (let i = 0; i < 3; i += 1) board = insertTemplate(board, "first-principles", 0, 0, T + i);
  assert.equal(board.clusters.length, 3);
  assert.equal(board.cards.length, 12);
  for (let i = 0; i < board.clusters.length; i += 1) {
    for (let j = i + 1; j < board.clusters.length; j += 1) assert.equal(intersect(rectOf(board.clusters[i]), rectOf(board.clusters[j])), false);
  }
  for (let i = 0; i < board.cards.length; i += 1) {
    for (let j = i + 1; j < board.cards.length; j += 1) assert.equal(intersect(rectOf(board.cards[i]), rectOf(board.cards[j])), false, `cards ${i} and ${j} overlap`);
  }
  // each card belongs to the cluster it was built in, not a neighbour
  const perCluster = new Map();
  board.cards.forEach((card) => perCluster.set(card.clusterId, (perCluster.get(card.clusterId) || 0) + 1));
  assert.deepEqual([...perCluster.values()].sort(), [4, 4, 4]);
});

test("thinking board stays mounted under the Start-with chooser, and the board clears the app's header rail", () => {
  const app = read("src/App.jsx");
  assert.match(app, /isThinkingTabActive && !designStudioOpen && \(\s*<ThinkingBoard/);
  assert.doesNotMatch(app, /isThinkingTabActive && !isWelcomeOrDashboardOpen && \(\s*<ThinkingBoard/);
  assert.match(app, /active=\{!startupChooserOpen\}/);
  const css = read("src/features/thinking/thinking.css");
  assert.match(css, /--tb-right: calc\(var\(--header-rail-right, 12px\) \+ var\(--header-rail-width, 36px\)/);
  assert.match(css, /\.tb-topbar \{[^}]*right: var\(--tb-right\)/);
  assert.match(css, /\.tb-drawer \{[^}]*right: var\(--tb-right\)/);
});

test("the header's canvas zoom pill is hidden on Thinking Board tabs (the board has its own zoom control)", () => {
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /const activeIsThinkingTab = activeWorkspaceTab\?\.type === "thinking"/);
  assert.match(header, /!activeIsTodoTab && !activeIsThinkingTab && canvasApi && \(\s*<CanvasZoomControl/);
});

test("thinking board top bar keeps only the tools; status cluster lives at the bottom-right", () => {
  const jsx = read("src/features/thinking/ThinkingBoard.jsx");
  assert.doesNotMatch(jsx, /tb-crumbs|tb-board-title|New canvas|onOpenLauncher/);
  const header = jsx.slice(jsx.indexOf('<header className="tb-topbar">'), jsx.indexOf("</header>"));
  assert.doesNotMatch(header, /tb-open-chip|tb-sync|Brain dump/);
  assert.match(jsx, /<div className="tb-status"[^>]*>[\s\S]*tb-open-chip/);
  // The Brain dump toggle lives in the bottom tool dock, after the status cluster.
  assert.match(jsx, /<div ref=\{dockRef\} className="tb-dock[\s\S]*name="Brain dump"/);
  assert.match(jsx, /label: "Brain dump"/); // on a phone it is under Board tools
  const css = read("src/features/thinking/thinking.css");
  assert.match(css, /\.tb-status \{[^}]*bottom: 16px; right: var\(--tb-right\)/);
  assert.match(css, /\.tb-drawer \{[^}]*top: calc\(var\(--tb-top\) \+ 48px\)[^}]*max-height: calc\(100% - var\(--tb-top\) - 48px - 72px\)/);
});

test("card type is changeable: pill cycles it, 1-4 set it, and the picker stays up while editing", () => {
  const jsx = read("src/features/thinking/ThinkingBoard.jsx");
  assert.match(jsx, /<button type="button" className="tb-pill"[\s\S]*actions\.cycleType\(card\.id\)/);
  assert.match(jsx, /cycleType\(id\)/);
  assert.match(jsx, /\/\^\[1-4\]\$\/\.test\(event\.key\)/);
  assert.match(jsx, /const single = selected\.length === 1 && !dragging \?/);
  let b = addCard(createBoard({ now: T }), { x: 0, y: 0 }, T);
  assert.equal(b.card.type, "note");
  for (const type of ["question", "insight", "hypothesis", "note"]) {
    b = { board: updateCard(b.board, b.card.id, { type }, T + 1) };
    b.card = b.board.cards[0];
    assert.equal(b.card.type, type);
  }
});

test("custom card colour: normalised, overrides the type colour, clearable, survives duplicate and reload", () => {
  const { normalizeHexColor } = model;
  assert.equal(normalizeHexColor("#ABC"), "#aabbcc");
  assert.equal(normalizeHexColor("12ab9f"), "#12ab9f");
  assert.equal(normalizeHexColor("red"), null);
  let b = addCard(createBoard({ now: T }), { x: 0, y: 0 }, T);
  assert.equal(b.card.color, null);
  let board = updateCard(b.board, b.card.id, { color: "#FF8800" }, T + 1);
  assert.equal(board.cards[0].color, "#ff8800");
  assert.equal(updateCard(board, b.card.id, { color: "not-a-colour" }, T + 2).cards[0].color, "#ff8800", "bad input is ignored");
  assert.equal(updateCard(board, b.card.id, { type: "insight" }, T + 2).cards[0].color, "#ff8800", "type change keeps a custom colour");
  assert.equal(duplicateCards(board, [b.card.id], T + 3).cards[0].color, "#ff8800");
  assert.equal(normalizeBoard(JSON.parse(JSON.stringify(board))).cards[0].color, "#ff8800");
  assert.equal(updateCard(board, b.card.id, { color: null }, T + 4).cards[0].color, null);
  const jsx = read("src/features/thinking/ThinkingBoard.jsx");
  assert.match(jsx, /"--accent": card\.color \|\| type\.color/);
  assert.match(jsx, /type="color"[\s\S]*pickColor\(single\.id/);
});

test("native Excalidraw zoom row stays hidden on Thinking tabs (no duplicate 100% over the board's zoom)", () => {
  const app = read("src/App.jsx");
  assert.match(app, /isThinkingTabActive \? "is-thinking-active" : ""/);
  const css = read("src/features/thinking/thinking.css");
  assert.match(css, /\.app\.is-thinking-active \.excalidraw \.zoom-actions\.zoom-actions,[\s\S]*display: none !important/);
});

test("one click on a connector label opens its relationship menu (double-click and keyboard still work)", () => {
  const jsx = read("src/features/thinking/ThinkingBoard.jsx");
  assert.match(jsx, /onClick=\{\(\) => actions\.edgeToggleMenu\(edge\.id\)\}/);
  assert.match(jsx, /edgeToggleMenu\(id\) \{[^}]*setEdgeMenu\(\(open\) => \(open === id \? null : id\)\)/);
  assert.match(jsx, /onDoubleClick=\{\(\) => actions\.edgeOpenMenu\(edge\.id\)\}/);
  assert.doesNotMatch(jsx, /event\.key === "Enter"\) actions\.edgeOpenMenu/);
});

test("zoom pill has no fit button (Shift+1 still fits)", () => {
  const jsx = read("src/features/thinking/ThinkingBoard.jsx");
  const zoom = jsx.slice(jsx.indexOf('className="tb-zoom"'), jsx.indexOf("{/* tool dock"));
  assert.doesNotMatch(zoom, /Fit to screen|ICONS\.fit/);
  assert.match(jsx, /event\.shiftKey && event\.key === "!"\) return own\(fit\)/);
});

test("the Focus (Zen) pill is available on Thinking Board tabs, without the Map / Todo pills", () => {
  const app = read("src/App.jsx");
  // ZenHud must not be gated off for Thinking tabs
  assert.match(app, /!isWelcomeOrDashboardOpen && !isTodoTabActive && \(\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?<ZenHud/);
  assert.doesNotMatch(app, /!isTodoTabActive && !isThinkingTabActive && \(\s*<ZenHud/);
  // the board has no Excalidraw viewport, so no Map or Todo pill there
  assert.match(app, /const mapProps = isThinkingTabActive \|\| activeMarkdownTab \|\| isNetworkTabActive \|\| isTodoTabActive \? null : \{/);
  // and the board's status cluster stays clear of the fixed Focus pill
  const css = read("src/features/thinking/thinking.css");
  assert.match(css, /\.app\.is-thinking-active \.tb-status \{ right: calc\(var\(--tb-right\) \+ 48px\); \}/);
});

test("addScratchDrafts keeps a multi-line draft as one thought and carries tags through placement", async () => {
  const model = await import("../src/features/thinking/thinkingModel.js");
  let board = model.createBoard({ now: 1 });
  board = model.addScratchDrafts(board, [
    { text: "first line\nsecond line", type: "hypothesis", tags: ["Perf", "perf", "api"] },
    { text: "plain?", type: null, tags: [] },
    { text: "   ", type: "note", tags: [] },
  ], 2);
  assert.equal(board.scratchpad.length, 2);
  assert.equal(board.scratchpad[0].type, "hypothesis");
  assert.equal(board.scratchpad[1].type, undefined);
  assert.match(board.scratchpad[0].text, /first line\nsecond line #perf #api$/);
  const dropped = model.dropScratch(board, board.scratchpad[0].id, 0, 0, 3);
  assert.equal(dropped.card.type, "hypothesis");
  assert.deepEqual(dropped.card.tags, ["perf", "api"]);
  assert.equal(model.addScratchDrafts(board, [], 4), board);
});

test("dragging a card moves its wrapper and the wrapper's cards with it; loose cards just move", () => {
  let board = createBoard({ now: T });
  const cluster = addCluster(board, { x: 0, y: 0, width: 600, height: 400 }, T);
  board = cluster.board;
  const inside = addCard(board, { x: 40, y: 80, avoidOverlap: false }, T); board = inside.board;
  const sibling = addCard(board, { x: 320, y: 80, avoidOverlap: false }, T); board = sibling.board;
  const loose = addCard(board, { x: 1200, y: 1200, avoidOverlap: false }, T); board = loose.board;
  assert.equal(board.cards.find((c) => c.id === inside.card.id).clusterId, cluster.cluster.id);
  const moved = model.moveCardsWithWrappers(board, [inside.card.id], 100, 50, T);
  const at = (b, id) => b.cards.find((c) => c.id === id);
  assert.equal(moved.clusters[0].x, 100);
  assert.equal(moved.clusters[0].y, 50);
  assert.equal(at(moved, inside.card.id).x, 140);
  assert.equal(at(moved, sibling.card.id).x, 420, "the wrapper's other cards travel too");
  assert.equal(at(moved, loose.card.id).x, 1200, "unrelated cards stay put");
  const alone = model.moveCardsWithWrappers(board, [loose.card.id], 10, 10, T);
  assert.equal(alone.clusters[0].x, 0);
  assert.equal(at(alone, loose.card.id).x, 1210);
});

test("moving only the wrapper frame leaves its cards behind", () => {
  let board = createBoard({ now: T });
  const cluster = addCluster(board, { x: 0, y: 0, width: 600, height: 400 }, T);
  board = cluster.board;
  const inside = addCard(board, { x: 40, y: 80, avoidOverlap: false }, T); board = inside.board;
  const moved = model.moveClusterFrame(board, cluster.cluster.id, 700, 0, T);
  assert.equal(moved.clusters[0].x, 700);
  assert.equal(moved.cards.find((c) => c.id === inside.card.id).x, 40);
  assert.equal(assignClusters(moved).cards.find((c) => c.id === inside.card.id).clusterId, null, "the card is released once the frame is gone");
});

test("a card dropped into a cluster links on drop, travels with the cluster, and is released when dragged out", () => {
  let board = createBoard({ now: T });
  const loose = addCard(board, { x: 900, y: 900, avoidOverlap: false }, T); board = loose.board;
  const cluster = addCluster(board, { x: 0, y: 0, width: 600, height: 400 }, T); board = cluster.board;
  const id = loose.card.id;
  const at = (b) => b.cards.find((c) => c.id === id);
  assert.equal(at(board).clusterId, null);
  // drag the card into the cluster (cards move alone), then the drop re-checks membership
  board = assignClusters(model.moveCards(board, [id], -800, -700, T), [id]);
  assert.equal(at(board).clusterId, cluster.cluster.id, "dropped inside: linked");
  const carried = model.moveCluster(board, cluster.cluster.id, 50, 20, T);
  assert.equal(at(carried).x, at(board).x + 50, "the cluster carries its linked card");
  // drag it back out
  const out = assignClusters(model.moveCards(board, [id], 1200, 0, T), [id]);
  assert.equal(at(out).clusterId, null, "dropped outside: released");
});

test("unlink keeps a card in place without letting auto-grouping pull it back; link and moving clear re-link it", () => {
  let board = createBoard({ now: T });
  const cluster = addCluster(board, { x: 0, y: 0, width: 600, height: 400 }, T); board = cluster.board;
  const inside = addCard(board, { x: 40, y: 80, avoidOverlap: false }, T); board = inside.board;
  const id = inside.card.id;
  const at = (b) => b.cards.find((c) => c.id === id);
  const home = cluster.cluster.id;
  assert.equal(at(board).clusterId, home);

  board = model.unlinkCards(board, [id], T);
  assert.equal(at(board).clusterId, null);
  assert.equal(at(board).unlinked, true);
  assert.equal(at(board).x, 40, "unlinking never moves the card");
  assert.equal(at(assignClusters(board)).clusterId, null, "a resize or re-assign does not re-link an unlinked card");
  const frameMoved = model.moveCluster(board, home, 100, 0, T);
  assert.equal(at(frameMoved).x, 40, "the cluster no longer carries it");

  assert.equal(model.clusterUnderCard(board, at(board)).id, home, "it still rests over the cluster");
  board = model.linkCardsToCluster(board, [id], home, T);
  assert.equal(at(board).clusterId, home);
  assert.equal(at(board).unlinked, false);

  // unlink, carry it clear of every cluster, then drop it back in: the opt-out has expired, so it links again
  board = model.unlinkCards(board, [id], T);
  board = assignClusters(model.moveCards(board, [id], 2000, 0, T), [id]);
  assert.equal(at(board).unlinked, false, "the opt-out expires once the card leaves all clusters");
  board = assignClusters(model.moveCards(board, [id], -2000, 0, T), [id]);
  assert.equal(at(board).clusterId, home);
});

test("link and unlink are no-ops for unknown clusters, loose cards and already-correct state", () => {
  let board = createBoard({ now: T });
  const cluster = addCluster(board, { x: 0, y: 0, width: 600, height: 400 }, T); board = cluster.board;
  const inside = addCard(board, { x: 40, y: 80, avoidOverlap: false }, T); board = inside.board;
  assert.equal(model.linkCardsToCluster(board, [inside.card.id], "nope", T), board);
  assert.equal(model.linkCardsToCluster(board, [inside.card.id], cluster.cluster.id, T), board, "already linked");
  const loose = addCard(board, { x: 3000, y: 3000, avoidOverlap: false }, T);
  assert.equal(model.unlinkCards(loose.board, [loose.card.id], T), loose.board, "nothing to unlink");
  const stored = normalizeBoard(JSON.parse(JSON.stringify(model.unlinkCards(board, [inside.card.id], T))), T);
  assert.equal(stored.cards[0].unlinked, true, "the flag survives a save/load round trip");
});

test("tidy up: loose cards in groups by type; clustered and joined cards, clusters and notes stay", () => {
  const { tidyCards } = model;
  let board = createBoard({ now: T });
  const put = (input) => { const made = addCard(board, { avoidOverlap: false, ...input }, T); board = made.board; return made.card.id; };
  const loose = Array.from({ length: 9 }, (_, i) => put({ x: (i * 97) % 300, y: i * 31, title: `n${i}` }));
  const asked = put({ x: 40, y: 10, type: "question", title: "why?" });
  const a = put({ x: 900, y: 900 }); const b = put({ x: 1300, y: 900 });
  board = model.addEdge(board, a, b, "", T).board;
  const at = (from, id) => { const c = from.cards.find((card) => card.id === id); return [c.x, c.y]; };
  const done = tidyCards(board, [], T + 1);
  assert.equal(done.count, 10);
  assert.deepEqual([at(done.board, a), at(done.board, b)], [at(board, a), at(board, b)], "joined cards stay");
  const boxes = done.board.cards;
  for (const p of boxes) for (const q of boxes) if (p !== q) assert.ok(p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y, "nothing overlaps");
  assert.ok(at(done.board, asked)[0] > Math.max(...loose.map((id) => at(done.board, id)[0])), "questions beside the notes");
  assert.equal(tidyCards(done.board, [], T + 2).board, done.board, "a tidy board is left alone");
  // Only the chosen ones, when more than one is chosen.
  const some = tidyCards(board, loose.slice(0, 3), T + 1);
  assert.equal(some.count, 3);
  assert.deepEqual(at(some.board, asked), at(board, asked));
  assert.equal(tidyCards(createBoard({ now: T })).count, 0);
});

test("typing a topic starts a mind map with that topic and no made-up branches", () => {
  const started = model.startMindMap(createBoard({ now: T }), "  Better onboarding ", 100, 50, T);
  assert.deepEqual(started.map.nodes.map((n) => n.text), ["Better onboarding"]);
  assert.equal(started.board.mindMaps.length, 1);
  assert.deepEqual([started.map.x, started.map.y], [100, 50]);
});

test("the board is called Brainstorming; boards named by the old default still count as unnamed", async () => {
  assert.match(read("src/components/app/CanvasTabs.jsx"), /mode: "thinking"[^}]*title: "Brainstorming"/);
  const visible = ["src/App.jsx", "src/components/app/CanvasTabs.jsx", "src/features/workspace/filePreview.js", "src/features/links/linkPickerModel.js"].map(read).join("\n").replace(/^\s*(\/\/|\*|\{?\/\*).*$/gm, "");
  assert.doesNotMatch(visible, /["`>]Thinking [Bb]oard/);
  const source = read("src/features/workspace/tabClose.js").match(/DEFAULT_UNTITLED_NAMES = \/(.+)\/i;/)[1];
  for (const name of ["Thinking Board 2", "Brainstorm 1"]) assert.match(name, new RegExp(source, "i"));
});

test("a board opened with taller cards keeps them clear of each other, and leaves everything else alone", () => {
  const base = createBoard({ now: T });
  const card = (id, y, extra = {}) => ({ ...addCard(base, { title: id }, T).card, id, x: 0, y, width: 260, height: 60, clusterId: null, ...extra });
  const inner = addCluster(base, { x: 1000, y: 0, width: 400, height: 220 }, T).board;
  const under = addCluster(inner, { x: 1000, y: 260, width: 400, height: 200 }, T).board;
  const [first, second] = under.clusters.map((c) => c.id);
  const board = { ...under, cards: [
    card("a", 0), card("b", 80), card("c", 400), card("side", 70, { x: 400 }), card("on-a", 30, { x: 100 }),
    card("g1", 60, { x: 1024, clusterId: first }), card("g2", 140, { x: 1024, clusterId: first }), card("g3", 320, { x: 1024, clusterId: second }),
  ] };
  const next = applyMeasuredHeights(board, new Map([["a", 100], ["b", 60], ["g1", 100], ["g2", 90]]), T);
  const y = Object.fromEntries(next.cards.map((c) => [c.id, c.y]));
  assert.deepEqual([y.a, y.b, y.c, y.side, y["on-a"]], [0, 112, 400, 70, 30]); // b moved just enough; a pile stays a pile
  assert.deepEqual([y.g1, y.g2], [60, 172]);
  const [one, two] = [first, second].map((id) => next.clusters.find((c) => c.id === id));
  assert.ok(one.y + one.height >= 172 + 90, "the group reaches around its cards");
  assert.ok(two.y >= one.y + one.height, "the group below moved down");
  assert.equal(y.g3 - two.y, 60, "with its card");
  assert.deepEqual(applyMeasuredHeights(board, new Map(), T), board);
});
