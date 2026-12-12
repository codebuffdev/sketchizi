import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  MINIMAP_PREF_KEY, hitsThumb, minimapScaleX, minimapScaleY, readMinimapPref, scrollTopForPointer, textLineBars, thumbGeometry, writeMinimapPref,
} from "../src/features/markdown/minimapModel.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("horizontal scale squeezes the page into the strip; bad widths give 0", () => {
  assert.equal(minimapScaleX(880, 88), 0.1);
  assert.equal(minimapScaleX(0), 0);
  assert.equal(minimapScaleX(NaN), 0);
});

test("short pages keep the true scale, long pages are squeezed to fit the strip", () => {
  assert.equal(minimapScaleY({ docHeight: 500, trackHeight: 800, scaleX: 0.1 }), 0.1);
  assert.equal(minimapScaleY({ docHeight: 4000, trackHeight: 400, scaleX: 0.1 }), 0.1);
  assert.equal(minimapScaleY({ docHeight: 8000, trackHeight: 400, scaleX: 0.1 }), 0.05);
  assert.equal(minimapScaleY({ docHeight: 0, trackHeight: 400, scaleX: 0.1 }), 0.1);
});

test("the slider follows the scroll position and never leaves the page", () => {
  const base = { clientHeight: 600, docHeight: 3000, scaleY: 0.1 };
  assert.deepEqual(thumbGeometry({ ...base, scrollTop: 0 }), { top: 0, height: 60 });
  assert.deepEqual(thumbGeometry({ ...base, scrollTop: 1200 }), { top: 120, height: 60 });
  assert.equal(thumbGeometry({ ...base, scrollTop: 99999 }).top, 240); // clamped to the last screenful
  assert.equal(thumbGeometry({ ...base, scrollTop: -50 }).top, 0);
  // a page shorter than the window: the slider covers exactly the page
  assert.deepEqual(thumbGeometry({ clientHeight: 600, docHeight: 300, scrollTop: 0, scaleY: 0.1 }), { top: 0, height: 30 });
});

test("clicking centres the view on the pointer; dragging keeps the grab point", () => {
  const base = { scaleY: 0.1, clientHeight: 600, docHeight: 3000 };
  assert.equal(scrollTopForPointer({ ...base, y: 150 }), 1200); // 1500 - 300
  assert.equal(scrollTopForPointer({ ...base, y: 0 }), 0);
  assert.equal(scrollTopForPointer({ ...base, y: 290 }), 2400); // clamped to the end
  assert.equal(scrollTopForPointer({ ...base, y: 100, grab: 20 }), 800); // slider top at 80px
  assert.equal(scrollTopForPointer({ ...base, y: 100, scaleY: 0 }), 0);
});

test("pressing on the slider drags it, pressing elsewhere jumps", () => {
  const thumb = { top: 100, height: 60 };
  assert.equal(hitsThumb(100, thumb), true);
  assert.equal(hitsThumb(160, thumb), true);
  assert.equal(hitsThumb(99, thumb), false);
  assert.equal(hitsThumb(161, thumb), false);
});

test("text becomes full-width bars with a shorter last line; empty text draws nothing", () => {
  const spec = { boxWidth: 400, lineHeight: 30, charWidth: 8 };
  assert.deepEqual(textLineBars({ ...spec, chars: 0, boxHeight: 30 }), []);
  assert.deepEqual(textLineBars({ ...spec, chars: 10, boxHeight: 30 }), [{ line: 0, width: 80 }]);
  const wrapped = textLineBars({ ...spec, chars: 70, boxHeight: 60 }); // 560px of text in a 400px box
  assert.deepEqual(wrapped, [{ line: 0, width: 400 }, { line: 1, width: 160 }]);
  assert.equal(textLineBars({ ...spec, chars: 1, boxHeight: 30 })[0].width, 16); // never thinner than two characters
});

test("the on/off choice persists and defaults to on", () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readMinimapPref(storage), true);
  writeMinimapPref(false, storage);
  assert.equal(store.get(MINIMAP_PREF_KEY), "off");
  assert.equal(readMinimapPref(storage), false);
  writeMinimapPref(true, storage);
  assert.equal(readMinimapPref(storage), true);
  assert.equal(readMinimapPref({ getItem() { throw new Error("denied"); } }), true);
});

test("MarkdownTab mounts the minimap in edit mode and puts its toggle in the status bar", async () => {
  const tab = await read("../src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /<MarkdownMinimap /);
  assert.match(tab, /data-testid="markdown-minimap-toggle"/);
  assert.ok(tab.indexOf("markdown-minimap-toggle") > tab.indexOf('className="mdt-bar-meta"'), "toggle sits after the word count / saved status");
  assert.ok(tab.indexOf("markdown-minimap-toggle") < tab.indexOf("mdt-zen-btn"), "toggle sits before the focus button");
});
