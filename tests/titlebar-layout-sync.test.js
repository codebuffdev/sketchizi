import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyTitlebarLayout, measureTitlebarLayout } from "../src/components/app/useTitlebarLayoutSync.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const css = read("../src/styles/window-controls-overlay.css");
const header = read("../src/components/app/DesktopAppHeader.jsx");

const fakeRoot = ({ controls, group }) => ({
  querySelector: (selector) => ({
    ".desktop-app-top-controls": controls == null ? null : { offsetWidth: controls },
    ".desktop-app-canvas-tabs-topbar": group == null ? null : { offsetWidth: group },
  })[selector] ?? null,
});

test("the real widths of the right-hand controls and the active-tab group are published as CSS variables", () => {
  assert.deepEqual(measureTitlebarLayout(fakeRoot({ controls: 411.2, group: 275 })), {
    "--wco-ctl-w": "412px",
    "--wco-active-half": "138px",
  });
});

test("hidden or missing groups keep the stylesheet fallback instead of writing 0px", () => {
  assert.deepEqual(measureTitlebarLayout(fakeRoot({ controls: 0, group: null })), {});
});

test("applyTitlebarLayout only writes variables whose value changed", () => {
  const store = new Map([["--wco-ctl-w", "412px"]]);
  const writes = [];
  const root = { style: { getPropertyValue: (n) => store.get(n) ?? "", setProperty: (n, v) => { writes.push(n); store.set(n, v); } } };
  applyTitlebarLayout(root, { "--wco-ctl-w": "412px", "--wco-active-half": "138px" });
  assert.deepEqual(writes, ["--wco-active-half"]);
});

test("the header runs the sync hook against its own root", () => {
  assert.match(header, /import useTitlebarLayoutSync from "\.\/useTitlebarLayoutSync\.js"/);
  assert.match(header, /useTitlebarLayoutSync\(headerRef\)/);
});

test("the centred tab group yields to the right-hand controls instead of sliding underneath them", () => {
  // min(right bound, max(left bound, 50vw)): the right bound wins when the bar is too narrow for both.
  assert.match(css, /--wco-active-x: min\(calc\(var\(--wco-right-start\) - var\(--wco-active-half\) - 10px\), max\(/);
  assert.doesNotMatch(css, /--wco-active-x: clamp\(/);
  assert.match(css, /\.titlebar-nav \{[^}]*max-width: max\(0px, calc\(/);
});
