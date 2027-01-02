import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles/todo-canvas-polish.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("styles: long text wraps, completed rows are visually distinct, touch keeps actions visible", () => {
  assert.match(css, /\.sketchizi-todo-task-text\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.is-completed \.sketchizi-todo-task-text\s*\{[^}]*line-through/s);
  assert.match(css, /@media \(hover: none\), \(max-width: 760px\)\s*\{[^}]*row-actions\s*\{\s*opacity:\s*1/s);
  assert.match(css, /\.sketchizi-todo-popover\.is-dark\s*\{/);
  assert.match(css, /@media \(max-width: 520px\)/);
});

test("the polish stylesheet is imported by the app", () => {
  assert.match(app, /import "\.\/styles\/todo-canvas-polish\.css"/);
});
