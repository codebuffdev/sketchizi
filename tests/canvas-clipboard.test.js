import test from "node:test";
import assert from "node:assert/strict";
import { isTypingIn, spotsIn } from "../src/features/canvas/canvasClipboard.js";

const node = (tagName, extra = {}) => ({ tagName, closest: () => null, ...extra });

test("text fields keep the clipboard, buttons and tick boxes do not", () => {
  for (const one of [node("TEXTAREA"), node("SELECT"), node("INPUT", { type: "text" }), node("INPUT", { type: "search" }), node("INPUT"), node("DIV", { isContentEditable: true }), node("SPAN", { closest: () => ({}) })]) assert.equal(isTypingIn(one), true);
  for (const one of [null, node("BODY"), node("BUTTON"), node("INPUT", { type: "checkbox" }), node("INPUT", { type: "range" })]) assert.equal(isTypingIn(one), false);
});

test("a place to paste is looked for from the middle outwards, always inside the canvas", () => {
  const spots = spotsIn({ left: 100, top: 50, width: 1000, height: 600 });
  assert.deepEqual(spots[0], { x: 600, y: 350 });
  assert.ok(spots.every(({ x, y }) => x > 100 && x < 1100 && y > 50 && y < 650));
});
