import test from "node:test";
import assert from "node:assert/strict";
import { resolveTabStyle, TAB_STYLES } from "../src/features/workspace/tabStyle.js";

test("a saved style wins; otherwise a browser tab gets the bar and the installed app keeps its button", () => {
  assert.deepEqual(TAB_STYLES.map(([id]) => id), ["bar", "button", "side"]);
  for (const [id] of TAB_STYLES) assert.equal(resolveTabStyle(id, true), id);
  assert.equal(resolveTabStyle(null, false), "bar");
  assert.equal(resolveTabStyle(null, true), "button");
  assert.equal(resolveTabStyle("nonsense", false), "bar");
});
