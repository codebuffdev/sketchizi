import test from "node:test";
import assert from "node:assert/strict";
import { PALETTE_PRIMITIVES, PRIMITIVES, getPrimitive, isAnnotationKind } from "../primitives.js";
import { hasIconShape, iconShapesToSvg } from "../primitiveIconShapes.js";
import {
  arrowGeometry, collectSceneRepairs, createEdgeSkeleton, createNodeSkeleton, deserializeSystemDesign, infraGraph,
  isSystemDesignNode, readGraph, readNode, serializeSystemDesign, sizeForKind,
} from "../sceneModel.js";
import { PORTS, getPortPoint } from "../orthogonalRouter.js";
import { simulateTraffic } from "../trafficSimulator.js";
import { compileDockerCompose, compileKubernetesStack } from "../stackCompiler.js";
import { buildSystemDesignSvg } from "../exportSystemDesignImage.js";

const asElement = (skeleton, id) => ({ id, isDeleted: false, version: 1, ...skeleton });
const sceneOf = (kinds) => kinds.map((kind, i) => asElement(createNodeSkeleton(kind, { x: (i % 6) * 320, y: Math.floor(i / 6) * 200 }), `n${i}`));

test("every palette component has a real icon, builds a node, reads back and survives JSON + serialize round-trips", () => {
  const kinds = PALETTE_PRIMITIVES.map((p) => p.kind);
  const elements = sceneOf(kinds);
  for (const p of PALETTE_PRIMITIVES) assert.ok(hasIconShape(p.icon), `${p.kind} icon`);
  assert.ok(elements.every(isSystemDesignNode));
  const restored = JSON.parse(JSON.stringify(elements));        // IndexedDB / .sketchizi / cloud payload shape
  const { nodes } = readGraph(restored);
  assert.deepEqual(nodes.map((n) => n.kind), kinds, "no node dropped as an unknown element");
  assert.deepEqual(deserializeSystemDesign(serializeSystemDesign(restored)).nodes.map((n) => n.kind), kinds);
  for (const node of nodes) assert.equal(node.label, getPrimitive(node.kind).label);
});

test("hidden legacy kinds still load (saved diagrams and blueprints must not hit an unknown-element fallback)", () => {
  const legacy = PRIMITIVES.filter((p) => p.hidden).map((p) => p.kind);
  assert.deepEqual(readGraph(sceneOf(legacy)).nodes.map((n) => n.kind), legacy);
});

test("Section is a large grouping frame, Note a sticky card, both keep a minimum size and never reach infrastructure consumers", () => {
  assert.ok(sizeForKind("section").width > 400 && sizeForKind("section").height > 250);
  assert.ok(sizeForKind("note").height > 88);
  assert.ok(isAnnotationKind("note") && isAnnotationKind("section") && !isAnnotationKind("sql"));
  const small = asElement({ ...createNodeSkeleton("section", { x: 0, y: 0 }), width: 10, height: 10 }, "s");
  const patch = collectSceneRepairs([small]).get("s");
  assert.ok(patch.width >= 200 && patch.height >= 140, "a squashed section is restored to its minimum, not to the 204x88 card size");
  assert.equal(collectSceneRepairs([asElement(createNodeSkeleton("section", { x: 0, y: 0 }), "ok")]).get("ok")?.width, undefined);

  const nodes = sceneOf(["client", "section", "note", "sql"]);
  const graph = readGraph([...nodes, asElement(createEdgeSkeleton(readNode(nodes[3]), readNode(nodes[2])), "e-note"), asElement(createEdgeSkeleton(readNode(nodes[0]), readNode(nodes[3])), "e-db")]);
  assert.equal(graph.edges.length, 2);
  const infra = infraGraph(graph);
  assert.deepEqual(infra.nodes.map((n) => n.kind), ["client", "sql"]);
  assert.deepEqual(infra.edges.map((e) => e.id), ["e-db"], "connectors that touch a Note are annotations");
  assert.ok(!compileDockerCompose(infra.nodes, infra.edges).includes("section"));
});

test("Smart Connect: connectors attach flush to all four cardinal ports of every component, Note included", () => {
  for (const p of PALETTE_PRIMITIVES.filter((item) => item.kind !== "section")) {
    const a = readNode(asElement(createNodeSkeleton(p.kind, { x: 0, y: 0 }), "a"));
    const b = readNode(asElement(createNodeSkeleton("microservice", { x: 700, y: 400 }), "b"));
    for (const port of PORTS) {
      const { route } = arrowGeometry(a, port, b, "left");
      const point = getPortPoint(a, port);
      assert.deepEqual([route[0].x, route[0].y], [point.x, point.y], `${p.kind} ${port} is zero-gap`);
    }
  }
});

test("every infrastructure component simulates and compiles to Compose and Kubernetes without throwing", () => {
  const infra = PALETTE_PRIMITIVES.filter((p) => !p.annotation).map((p) => p.kind);
  const nodes = readGraph(sceneOf(infra)).nodes;
  const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, from: nodes[i].id, to: n.id, fromPort: "right", toPort: "left", protocol: "HTTPS", lineStyle: "solid" }));
  const sim = simulateTraffic({ nodes, edges, totalRps: 1000 });
  assert.equal(Object.keys(sim.nodes).length, nodes.length);
  assert.ok(compileDockerCompose(nodes, edges).length > 0);
  assert.ok(compileKubernetesStack(nodes, edges).length > 0);
});

test("brokers (queue, retry queue, stream broker) all model consumer lag", () => {
  for (const kind of ["queue", "retry-queue", "stream-broker"]) {
    const nodes = readGraph(sceneOf(["client", kind, "worker"])).nodes.map((n, i) => (i === 2 ? { ...n, health: "down" } : n));
    const edges = [["0", "1"], ["1", "2"]].map(([f, t], i) => ({ id: `e${i}`, from: nodes[f].id, to: nodes[t].id, fromPort: "right", toPort: "left", protocol: "Kafka", lineStyle: "solid" }));
    assert.ok(simulateTraffic({ nodes, edges, totalRps: 1000 }).diagnostics.queueLags.length > 0, kind);
  }
});

test("SVG export draws the real glyph for every component plus Section and Note, with no placeholder letters", () => {
  const nodes = readGraph(sceneOf(PALETTE_PRIMITIVES.map((p) => p.kind))).nodes.map((n) => ({ ...n, ...(n.kind === "note" ? { text: "Shard by user id" } : {}) }));
  const svg = buildSystemDesignSvg({ nodes, edges: [], background: "light", darkMode: false });
  for (const n of nodes) assert.ok(svg.includes(`data-node-id="${n.id}"`), n.kind);
  assert.ok(svg.includes('data-kind="section"') && svg.includes('data-kind="note"') && svg.includes("Shard by user id"));
  assert.ok(!svg.includes('font-weight="800"'), "no letter fallback");
  assert.ok(svg.indexOf('data-kind="section"') < svg.indexOf("data-node-id=\"n0\""), "section is painted behind nodes");
  assert.match(iconShapesToSvg("cog", { size: 18 }), /<g transform="translate\(0 0\) scale\(0\.75\)"/);
});
