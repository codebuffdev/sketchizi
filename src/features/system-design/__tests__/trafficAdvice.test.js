import test from "node:test";
import assert from "node:assert/strict";
import { deriveArchitectureDiagnostic } from "../architectureDiagnostics.js";
import { BLUEPRINTS } from "../blueprints.js";
import { cardCopies, cardFacts, cardLine, edgeLabelPlace, edgeText } from "../cardText.js";
import { createNodeMeta } from "../primitives.js";
import { simulateTraffic } from "../trafficSimulator.js";
import { nodeFacets } from "../yamlPreview.js";

const n = (id, kind, extra = {}) => ({ id, ...createNodeMeta(kind), ...extra });
const e = (from, to) => ({ id: `${from}-${to}`, from, to, protocol: "gRPC" });
const check = (nodes, edges, totalRps) => deriveArchitectureDiagnostic(nodes, simulateTraffic({ nodes, edges, totalRps }), edges);
const applyFix = (nodes, fix) => nodes.map((node) => ({ ...node, ...(fix.patches.find((patch) => patch.id === node.id)?.partial || {}) }));

test("pressing the offered button over and over ends in a healthy design, for every starter at every load", () => {
  for (const blueprint of BLUEPRINTS) {
    for (const rps of [1000, 10000, 25000, 100000]) {
      let nodes = blueprint.nodes.map((node) => n(node.key, node.kind, node.overrides || {}));
      const edges = blueprint.edges.map((edge) => e(edge.from, edge.to));
      let result = check(nodes, edges, rps);
      for (let i = 0; i < 20 && result.tone !== "healthy"; i += 1) {
        assert.ok(result.fix, `${blueprint.id} at ${rps}: "${result.plain}" offers nothing to press`);
        nodes = applyFix(nodes, result.fix);
        result = check(nodes, edges, rps);
      }
      assert.equal(result.tone, "healthy", `${blueprint.id} at ${rps}: ${result.plain}`);
    }
  }
});

test("a full part is described in plain words, with the number of copies that solves it", () => {
  const result = check([n("c", "client"), n("gw", "api-gateway", { label: "Gate", replicas: 2, capacityPerReplica: 8000 })], [e("c", "gw")], 25000);
  assert.equal(result.plain, "Gate is full: 25k/s arrive, 16k/s fit.");
  assert.deepEqual(result.fix, { label: "Add 3 copies", patches: [{ id: "gw", partial: { replicas: 5 } }] });
});

test("something that was switched off can be turned on again, and one that cannot be fixed offers no button", () => {
  const down = check([n("c", "client"), n("s", "microservice", { label: "Shop", health: "down" })], [e("c", "s")], 1000);
  assert.equal(down.fix.label, "Turn it on");
  const loop = check([n("a", "microservice"), n("b", "microservice")], [e("a", "b"), e("b", "a")], 500);
  const circle = loop.findings.find((item) => /circle/.test(item.plain));
  assert.ok(circle);
  assert.equal(circle.fix, null);
});

test("every finding has a plain sentence without symbols", () => {
  const nodes = [n("c", "client"), n("lb", "load-balancer"), n("a", "microservice", { label: "Api", health: "down" }), n("b", "microservice", { label: "Api", health: "degraded" }), n("q", "queue"), n("w", "worker", { health: "down" })];
  for (const finding of check(nodes, [e("c", "lb"), e("lb", "a"), e("lb", "b"), e("b", "q"), e("q", "w")], 50000).findings) {
    assert.ok(finding.plain && !/[⚠∞]|undefined|NaN/.test(finding.plain), finding.message);
  }
});

test("a card says how much it handles, and while traffic runs how much of that arrives", () => {
  const line = (node, more = {}) => cardLine({ node, facets: nodeFacets(node, more.mode || "canvas", new Map()), ...more }).text;
  const gate = n("g", "api-gateway", { replicas: 2, capacityPerReplica: 8000 });
  assert.equal(line(gate), "Handles 16k/s");
  assert.equal(line(n("c", "client")), "Browser · iOS · Android");
  assert.equal(line(gate, { simulate: true, telemetry: { incomingRps: 25000, p95Ms: 40, status: "overloaded" } }), "25k of 16k/s · full");
  assert.equal(line(gate, { simulate: true, telemetry: { incomingRps: 5000, p95Ms: 40, status: "healthy" } }), "5k of 16k/s · 40 ms");
  assert.match(line(gate, { mode: "k8s" }), /Deployment · 2\/2 pods/);
});

test("a card always says how many copies there are, and what one of them is", () => {
  const says = (node) => [cardCopies(node), cardFacts(node)];
  assert.deepEqual(says(n("g", "api-gateway", { replicas: 2, capacityPerReplica: 8000 })), ["×2", "8k/s each"]); // no machine filled in
  assert.deepEqual(says(n("g", "api-gateway", { replicas: 2, machine: { cpu: 2, memory: 4 } })), ["×2", "2 CPU · 4 GB"]);
  assert.deepEqual(says(n("o", "observability", { replicas: 1, capacityPerReplica: 600 })), ["×1", ""]);
  assert.deepEqual(says(n("r", "redis", { replicas: 3, cacheHitRate: 0.8, machine: { cpu: 2, memory: 16 } })), ["×3", "80% hit · 2 CPU · 16 GB"]);
  assert.deepEqual(says(n("d", "cdn", { replicas: 1, cacheHitRate: 0.85 })), ["", "85% hit"]);
  assert.deepEqual(says(n("c", "client")), ["", ""]);
});

test("a line's name sits beside its longest stretch, and is left out where a card would cover it", () => {
  assert.deepEqual(edgeLabelPlace([{ x: 0, y: 0 }, { x: 60, y: 0 }], "HTTPS"), { length: 60, x: 30, y: 0, side: "above" });
  assert.equal(edgeLabelPlace([{ x: 0, y: 0 }, { x: 0, y: 50 }], "SQL").side, "right");
  assert.equal(edgeLabelPlace([{ x: 0, y: 0 }, { x: 30, y: 0 }], "HTTPS"), null);
  assert.equal(edgeLabelPlace([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 65 }, { x: 60, y: 65 }], "Kafka"), null);
  const straight = [{ x: 0, y: 0 }, { x: 60, y: 0 }];
  assert.equal(edgeLabelPlace(straight, "gRPC", [straight, [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: -130 }, { x: 60, y: -130 }]]), null, "where a line splits");
  assert.ok(edgeLabelPlace(straight, "gRPC", [straight, [{ x: 0, y: 200 }, { x: 60, y: 200 }]]));
});

test("a running cache says how much it answers and how much goes on, and a line how much runs through it", () => {
  const nodes = [n("c", "client"), n("cdn", "cdn", { replicas: 1, capacityPerReplica: 100000, cacheHitRate: 0.85 }), n("lb", "load-balancer", { replicas: 2, capacityPerReplica: 30000 })];
  const edges = [e("c", "cdn"), e("cdn", "lb")];
  const running = simulateTraffic({ nodes, edges, totalRps: 100000 });
  assert.equal(cardFacts(nodes[1], running.nodes.cdn), "Answers 85k · misses 15k");
  assert.equal(cardFacts(nodes[1]), "85% hit");
  assert.deepEqual(edges.map((edge) => edgeText(edge, running)), ["100k/s", "15k/s"]);
  assert.equal(edgeText({ ...edges[1], protocol: "gRPC" }), "gRPC");
});
