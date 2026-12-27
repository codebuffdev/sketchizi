import test from "node:test";
import assert from "node:assert/strict";
import { createBoard, contentBounds, normalizeBoard, undo, pushHistory, createHistory } from "../src/features/thinking/thinkingModel.js";
import { TEXT_FONTS,
  addStroke, addText, deleteSketchItems, duplicateSketchItems, eraseStrokesAt, moveSketchItems, pruneEmptyText, simplifyPoints,
  sketchItemsInRect, stickyToCardInput, strokeHit, strokePath, updateText, MAX_POINTS,
} from "../src/features/thinking/sketchLayer.js";

const T = 1_700_000_000_000;
const line = (n = 50) => Array.from({ length: n }, (_, i) => [i * 2, 10 + (i % 2) * 0.1]);

test("a stroke is simplified, rounded and stored with its bounding box", () => {
  const { board, stroke } = addStroke(createBoard({ now: T }), { points: line(), kind: "pen", color: "#F87171", width: 4 }, T);
  assert.equal(board.strokes.length, 1);
  assert.ok(stroke.points.length < 50, "near-collinear jitter is dropped");
  assert.deepEqual(stroke.points[0], [0, 10]);
  assert.equal(stroke.x, 0);
  assert.equal(stroke.w, 98);
  assert.match(stroke.id, /^ink_/);
});

test("simplify keeps corners", () => {
  const corner = [[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]];
  assert.deepEqual(simplifyPoints(corner), [[0, 0], [10, 0], [10, 10]]);
});

test("strokePath draws a dot for a single tap and curves otherwise", () => {
  assert.match(strokePath([[3, 4]]), /^M3 4l0\.01 0$/);
  assert.match(strokePath([[0, 0], [5, 5], [10, 0]]), /Q/);
});

test("the eraser removes only strokes it touches, and is a no-op elsewhere", () => {
  let board = addStroke(createBoard({ now: T }), { points: [[0, 0], [100, 0]], width: 4 }, T).board;
  board = addStroke(board, { points: [[0, 200], [100, 200]], width: 4 }, T).board;
  const missed = eraseStrokesAt(board, 50, 100, 10);
  assert.equal(missed, board, "same reference when nothing is hit (keeps undo clean)");
  const erased = eraseStrokesAt(board, 50, 8, 10);
  assert.equal(erased.strokes.length, 1);
  assert.equal(erased.strokes[0].points[0][1], 200);
  assert.ok(strokeHit(board.strokes[0], 50, 11, 10), "stroke thickness counts toward the hit");
});

test("text and sticky items can be added, edited, moved, duplicated and deleted", () => {
  let { board, text } = addText(createBoard({ now: T }), { style: "sticky", x: 10, y: 20, color: "pink" }, T);
  assert.match(text.id, /^txt_/);
  assert.equal(text.color, "pink");
  board = updateText(board, text.id, { text: "Idea\nmore detail" }, T);
  assert.equal(board.texts[0].text, "Idea\nmore detail");
  assert.equal(updateText(board, text.id, { text: "Idea\nmore detail" }, T), board, "unchanged patch keeps the reference");
  board = moveSketchItems(board, [text.id], 5, -5, T);
  assert.deepEqual([board.texts[0].x, board.texts[0].y], [15, 15]);
  const copy = duplicateSketchItems(board, [text.id], 24, T);
  assert.equal(copy.board.texts.length, 2);
  assert.notEqual(copy.ids[0], text.id);
  const removed = deleteSketchItems(copy.board, [text.id], T);
  assert.equal(removed.texts.length, 1);
});

test("an empty plain text label is pruned, an empty sticky is kept", () => {
  const plain = addText(createBoard({ now: T }), { style: "text", x: 0, y: 0 }, T);
  assert.equal(pruneEmptyText(plain.board, plain.text.id, T).texts.length, 0);
  const sticky = addText(createBoard({ now: T }), { style: "sticky", x: 0, y: 0 }, T);
  assert.equal(pruneEmptyText(sticky.board, sticky.text.id, T), sticky.board);
});

test("box select finds strokes and texts; moving a mixed selection moves the stroke points", () => {
  let board = addStroke(createBoard({ now: T }), { points: [[0, 0], [40, 40]] }, T).board;
  board = addText(board, { style: "text", x: 300, y: 300, text: "far" }, T).board;
  const ids = sketchItemsInRect(board, { left: -10, top: -10, right: 50, bottom: 50 });
  assert.deepEqual(ids, [board.strokes[0].id]);
  const moved = moveSketchItems(board, ids, 10, 10, T);
  assert.deepEqual(moved.strokes[0].points[0], [10, 10]);
  assert.equal(moved.strokes[0].x, 10);
  assert.equal(moved.texts[0].x, 300, "unselected text stays");
});

test("boards round-trip strokes and texts, and drop junk", () => {
  let board = addStroke(createBoard({ now: T }), { points: line(10), kind: "highlighter", color: "#FDE047", width: 22 }, T).board;
  board = addText(board, { style: "sticky", x: 1, y: 2, text: "hi" }, T).board;
  const raw = JSON.parse(JSON.stringify({ ...board, strokes: [...board.strokes, { id: "nope", points: [] }, { id: "ink_x", points: [["a", 1]] }],
    texts: [...board.texts, { id: "txt_bad", style: "sticky", color: "neon", x: "?" }] }));
  const loaded = normalizeBoard(raw, T);
  assert.equal(loaded.strokes.length, 1);
  assert.equal(loaded.strokes[0].kind, "highlighter");
  assert.equal(loaded.texts.length, 2);
  assert.equal(loaded.texts[1].color, "yellow", "unknown sticky colour falls back");
  assert.equal(loaded.texts[1].x, 0);
  assert.deepEqual(normalizeBoard({ cards: [] }, T).strokes, [], "older boards gain empty layers");
});

test("fit-to-content includes ink and stickies", () => {
  const board = addStroke(createBoard({ now: T }), { points: [[500, 500], [600, 520]], width: 4 }, T).board;
  const bounds = contentBounds(board);
  assert.ok(bounds && bounds.x < 500 && bounds.x + bounds.width > 600);
});

test("a promoted sticky keeps its text and maps its colour to a card type", () => {
  const input = stickyToCardInput({ style: "sticky", color: "green", text: "Users skip onboarding\nseen in 4 of 6 interviews", x: 1, y: 2 });
  assert.equal(input.title, "Users skip onboarding");
  assert.equal(input.body, "seen in 4 of 6 interviews");
  assert.equal(input.type, "insight");
});

test("very long strokes are capped so a board stays syncable", () => {
  const zigzag = Array.from({ length: MAX_POINTS * 2 }, (_, i) => [i, i % 2 ? 50 : 0]);
  const { stroke } = addStroke(createBoard({ now: T }), { points: zigzag }, T);
  assert.equal(stroke.points.length, MAX_POINTS);
});

test("an erase drag can be undone as one step", () => {
  let board = addStroke(createBoard({ now: T }), { points: [[0, 0], [100, 0]] }, T).board;
  board = addStroke(board, { points: [[0, 10], [100, 10]] }, T).board;
  const history = pushHistory(createHistory(), board); // the view records the board as it was when the drag began
  let erased = eraseStrokesAt(board, 50, 0, 3, T);
  erased = eraseStrokesAt(erased, 50, 10, 3, T);
  assert.equal(erased.strokes.length, 0);
  assert.equal(undo(history, erased).board.strokes.length, 2);
});

test("text items carry a font: Space Grotesk by default, Kalam for stickies, switchable; older Sans text is left as it was", () => {
  const plain = addText(createBoard({ now: T }), { style: "text", x: 0, y: 0, text: "a" }, T);
  assert.equal(plain.text.font, "grotesk");
  assert.deepEqual(Object.values(TEXT_FONTS), ["Space Grotesk", "Kalam"]);
  assert.equal(normalizeBoard({ texts: [{ id: "txt_a", style: "text", font: "sans" }] }, T).texts[0].font, "sans");
  assert.equal(addText(createBoard({ now: T }), { style: "sticky", x: 0, y: 0 }, T).text.font, "kalam");
  assert.equal(addText(createBoard({ now: T }), { style: "text", x: 0, y: 0, font: "kalam" }, T).text.font, "kalam");
  assert.equal(updateText(plain.board, plain.text.id, { font: "kalam" }, T).texts[0].font, "kalam");
  assert.equal(normalizeBoard({ texts: [{ id: "txt_a", style: "text", font: "comic" }] }, T).texts[0].font, "grotesk");
});
