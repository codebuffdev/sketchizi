import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  hitsThumb, minimapLayout, minimapScaleX, minimapScaleY, scrollTopForPoint, scrollTopForThumbTop, wordBars,
} from "../src/features/markdown/minimapModel.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("the text column is squeezed into the strip at one fixed scale; bad widths give 0", () => {
  assert.equal(minimapScaleX(1000, 100), 0.1);
  assert.equal(minimapScaleX(0), 0);
  assert.equal(minimapScaleX(NaN), 0);
});

test("the vertical scale matches the horizontal one; only a gigantic page is squeezed", () => {
  assert.equal(minimapScaleY({ docHeight: 5000, scaleX: 0.15 }), 0.15);
  assert.equal(minimapScaleY({ docHeight: 100000, scaleX: 0.15, maxHeight: 8000 }), 0.08);
  assert.equal(minimapScaleY({ docHeight: 0, scaleX: 0.15 }), 0.15);
});

test("short page: the miniature fits the strip, so it stays at the top and the slider tracks the scroll 1:1", () => {
  const base = { clientHeight: 600, docHeight: 1500, trackHeight: 800, scaleY: 0.1 };
  const top = minimapLayout({ ...base, scrollTop: 0 });
  assert.equal(top.offset, 0);
  assert.equal(top.thumbTop, 0);
  assert.equal(top.thumbHeight, 60);
  assert.equal(minimapLayout({ ...base, scrollTop: 900 }).thumbTop, 90);
  assert.equal(minimapLayout({ ...base, scrollTop: 99999 }).thumbTop, 90); // clamped to the last screenful
});

test("long page: the miniature scrolls with the editor so the slider always has room", () => {
  const base = { clientHeight: 600, docHeight: 10000, trackHeight: 500, scaleY: 0.1 }; // miniature is 1000px tall in a 500px strip
  const start = minimapLayout({ ...base, scrollTop: 0 });
  assert.equal(start.offset, 0);
  const end = minimapLayout({ ...base, scrollTop: 9400 });
  assert.equal(end.offset, 500); // miniature slid up by its overflow
  assert.equal(end.thumbTop + end.thumbHeight, 500); // slider rests on the bottom of the strip
  const mid = minimapLayout({ ...base, scrollTop: 4700 });
  assert.ok(mid.thumbTop >= 0 && mid.thumbTop + mid.thumbHeight <= 500);
});

test("page shorter than the window: no travel, slider covers the page", () => {
  const l = minimapLayout({ clientHeight: 600, docHeight: 300, trackHeight: 800, scaleY: 0.1, scrollTop: 0 });
  assert.equal(l.thumbHeight, 30);
  assert.equal(l.travel, 0);
  assert.equal(scrollTopForThumbTop(20, l), 0);
});

test("dragging the slider is the exact inverse of the layout, short and long pages", () => {
  for (const trackHeight of [800, 500]) {
    const base = { clientHeight: 600, docHeight: 10000, trackHeight, scaleY: 0.1 };
    for (const scrollTop of [0, 1234, 4700, 9400]) {
      const l = minimapLayout({ ...base, scrollTop });
      assert.ok(Math.abs(scrollTopForThumbTop(l.thumbTop, l) - scrollTop) < 1e-6, `${trackHeight}/${scrollTop}`);
    }
  }
});

test("clicking centres the view on the spot under the pointer", () => {
  const l = minimapLayout({ clientHeight: 600, docHeight: 3000, trackHeight: 800, scaleY: 0.1, scrollTop: 0 });
  assert.equal(scrollTopForPoint(150, l), 1200); // 1500 - 300
  assert.equal(scrollTopForPoint(0, l), 0);
  assert.equal(scrollTopForPoint(290, l), 2400); // clamped to the end
  assert.equal(scrollTopForPoint(10, { ...l, scaleY: 0 }), 0);
});

test("pressing on the slider drags it, pressing elsewhere jumps", () => {
  const l = { thumbTop: 100, thumbHeight: 60 };
  assert.equal(hitsThumb(100, l), true);
  assert.equal(hitsThumb(160, l), true);
  assert.equal(hitsThumb(99, l), false);
  assert.equal(hitsThumb(161, l), false);
});

test("text becomes word-shaped bars that wrap where the page wraps", () => {
  const spec = { boxWidth: 100, boxHeight: 60, lineHeight: 30, charWidth: 10 };
  assert.deepEqual(wordBars({ ...spec, text: "" }), []);
  assert.deepEqual(wordBars({ ...spec, text: "  \n " }), []);
  assert.deepEqual(wordBars({ ...spec, text: "ab cd" }), [{ line: 0, x: 0, width: 20 }, { line: 0, x: 30, width: 20 }]);
  const wrapped = wordBars({ ...spec, text: "aaaaa bbbbb cc" }); // 50 + gap 10 + 50 = 110 > 100, so the second word drops down
  assert.deepEqual(wrapped.map((b) => [b.line, b.x, b.width]), [[0, 0, 50], [1, 0, 50], [1, 60, 20]]);
  assert.deepEqual(wordBars({ ...spec, text: "a b c d e f g h i j k l m n o p" }).filter((b) => b.line > 1), []); // past the box's real lines
  assert.equal(wordBars({ ...spec, text: "x".repeat(50) })[0].width, 100); // never wider than the box
  assert.equal(wordBars({ ...spec, text: "aaaaa bbbbb", wrap: false }).every((b) => b.line === 0), true);
});

test("the minimap is on by default for every new tab and no saved choice can turn it off", async () => {
  const tab = await read("../src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /\[minimapOpen, setMinimapOpen\] = useState\(true\)/);
  assert.doesNotMatch(tab, /localStorage|MinimapPref/);
});

test("MarkdownTab mounts the minimap inside the editor area and puts its toggle in the status bar", async () => {
  const tab = await read("../src/features/markdown/MarkdownTab.jsx");
  const css = await read("../src/features/markdown/markdown-tab.css");
  assert.ok(tab.indexOf('className="mdt-editor-wrap"') < tab.indexOf("<MarkdownMinimap "), "minimap sits inside the editor wrapper");
  assert.match(tab, /data-testid="markdown-minimap-toggle"/);
  assert.ok(tab.indexOf("markdown-minimap-toggle") > tab.indexOf("mdt-outline-btn"), "toggle sits right after the outline toggle, in the View cluster");
  assert.ok(tab.indexOf("markdown-minimap-toggle") < tab.indexOf("mdt-zen-btn"), "toggle sits before the focus button");
  assert.match(css, /\.mdt-root\.has-minimap \.mdt-editor \{ scrollbar-width: none; \}/, "the minimap replaces the native scrollbar");
  assert.doesNotMatch(css, /\.mdt-minimap \{[^}]*border-left/, "no divider: it belongs to the editor");
  assert.match(css, /\.mdt-editor::-webkit-scrollbar-button \{ display: none;/, "the page scrollbar has no arrow buttons");
  assert.match(css, /\.mdt-editor::-webkit-scrollbar-thumb \{[^}]*border-radius: 0/, "square, VS Code style thumb");
});

test("an empty page shows a starting guide that never becomes part of the document", async () => {
  const tab = await read("../src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /isEmptyPage\(blocks\) && <EmptyGuide/, "shown only while the page is a single empty paragraph");
  assert.match(tab, /<section className="mdt-guide" contentEditable=\{false\}/, "not editable, so it is never read back as text");
  assert.match(tab, /blocksFromMarkdown\(STARTER_MARKDOWN\)/, "the sample page is one click away");
});

test("the page is a readable column beside its outline; Wide page gives it the window, and the minimap keeps its room", async () => {
  const css = await read("../src/features/markdown/markdown-tab.css");
  assert.match(css, /--mdt-page-width: calc\(700px \+ 2 \* var\(--mdt-page-pad\)\);\s*max-width: var\(--mdt-page-width\)/);
  assert.match(css, /\.mdt-root\.is-wide \.mdt-paper \{ --mdt-page-width: 1800px; \}/);
  // No empty strip between the outline and the text; focus mode keeps the page in the middle.
  assert.match(css, /\.mdt-outline ~ \.mdt-editor-wrap \.mdt-paper \{ margin-left: 0; \}/);
  assert.match(css, /\.app\.is-zen-mode \.mdt-paper \{ margin-left: auto; \}/);
  assert.match(css, /\.mdt-root\.has-minimap \.mdt-paper \{ margin-right: max\(134px, calc\(\(100% - var\(--mdt-page-width\)\) \/ 2\)\); \}/);
});
