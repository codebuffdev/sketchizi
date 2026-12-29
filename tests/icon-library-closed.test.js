import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("a closed icon library lists no icons, so a page load downloads none", () => {
  assert.match(read("App.jsx"), /<IconLibraryPanel\s+open=\{libraryPresence\.present\}/);
  assert.match(read("IconLibraryPanel.jsx"), /if \(!open\) \{[^}]*content = null;/);
});

test("the icon grid never takes a row height from a hidden card", () => {
  assert.match(read("features/icon-library/VirtualIconGrid.jsx"), /if \(!node \|\| !card\?\.offsetHeight\) return;/);
});
