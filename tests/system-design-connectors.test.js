import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BLUEPRINTS } from "../src/features/system-design/blueprints.js";
import { collectSceneRepairs, createEdgeSkeleton, createNodeSkeleton, readGraph } from "../src/features/system-design/sceneModel.js";

const scene = (blueprint) => {
  const nodes = blueprint.nodes.map((n) => createNodeSkeleton(n.kind, { x: n.at[0] * 300, y: n.at[1] * 130 }, n.overrides || {}, `id-${n.key}`));
  const byKey = new Map(nodes.map((n) => [n.id, { ...n, protocol: "HTTPS" }]));
  const edges = blueprint.edges.map((e, i) => createEdgeSkeleton(byKey.get(`id-${e.from}`), byKey.get(`id-${e.to}`), {}, `edge-${i}`));
  return [...nodes, ...edges];
};

test("every blueprint keeps its connectors when the ids are kept, and loses them when the boxes get new ids", () => {
  for (const blueprint of BLUEPRINTS) {
    const elements = scene(blueprint);
    const removed = (list) => [...collectSceneRepairs(list).values()].filter((patch) => patch.isDeleted).length;
    assert.equal(readGraph(elements).edges.length, blueprint.edges.length, blueprint.id);
    assert.equal(removed(elements), 0, blueprint.id);
    assert.equal(removed(elements.map((el, i) => ({ ...el, id: `new-${i}` }))), blueprint.edges.length, blueprint.id);
  }
});

test("System Design creates all its elements through the one helper that keeps ids", () => {
  const source = fs.readFileSync(new URL("../src/features/system-design/useSystemDesignWorkspace.js", import.meta.url), "utf8");
  assert.equal(source.match(/convertToExcalidrawElements\(/g).length, 1);
  assert.match(source, /convertToExcalidrawElements\(skeletons, \{ regenerateIds: false \}\)/);
});

test("the canvas area cannot be scrolled, which would leave a blank strip under the canvas", () => {
  const css = fs.readFileSync(new URL("../src/styles/responsive-fluid.css", import.meta.url), "utf8");
  assert.match(css, /:root \.app \.desktop-canvas-region \{ overflow: clip; \}/);
});
