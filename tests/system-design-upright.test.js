import { test } from "node:test";
import assert from "node:assert/strict";
import { uprightNodes } from "../src/features/system-design/uprightNodes.js";

test("on a phone a ready design runs down the screen, at most two parts wide, and no two share a place", () => {
  const nodes = [["client", 0, 1], ["api", 1, 1], ["db", 2, 0], ["worker", 2, 1], ["mail", 2, 2], ["logs", 3, 0]].map(([key, x, y]) => ({ key, at: [x, y] }));
  const at = Object.fromEntries(uprightNodes(nodes).map((node) => [node.key, node.at]));
  assert.deepEqual(at, { client: [0.5, 0], api: [0.5, 1], db: [0, 2], worker: [1, 2], mail: [0.5, 3], logs: [0.5, 4] });
  assert.deepEqual(nodes[0].at, [0, 1], "the design itself is left alone");
});
