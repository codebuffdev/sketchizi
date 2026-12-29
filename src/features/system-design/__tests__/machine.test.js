import test from "node:test";
import assert from "node:assert/strict";
import { deriveArchitectureDiagnostic } from "../architectureDiagnostics.js";
import { hasMachine, machineText, readMachine } from "../machine.js";
import { createNodeMeta } from "../primitives.js";
import { createNodeSkeleton, deserializeSystemDesign, metaPatch, readNode } from "../sceneModel.js";
import { compileDockerCompose, compileKubernetesStack } from "../stackCompiler.js";
import { simulateTraffic } from "../trafficSimulator.js";

const element = (kind, overrides) => ({ id: kind, isDeleted: false, version: 1, ...createNodeSkeleton(kind, { x: 0, y: 0 }, overrides) });

test("a new part starts with a machine, and one that runs elsewhere has none", () => {
  assert.equal(machineText(readNode(element("sql")).machine), "4 CPU · 16 GB · 200 GB disk");
  assert.equal(machineText(readNode(element("microservice")).machine), "2 CPU · 4 GB");
  assert.equal(readNode(element("cdn")).machine, undefined);
  assert.ok(!hasMachine("client"));
});

test("a design from before keeps its cards as they were until a size is filled in", () => {
  const saved = element("sql");
  delete saved.customData[Object.keys(saved.customData)[0]].meta.machine;
  assert.equal("machine" in readNode(saved), false);
  assert.equal("machine" in deserializeSystemDesign({ version: 1, nodes: [{ id: "a", ...createNodeMeta("sql") }] }).nodes[0], false);
  const patched = { ...saved, ...metaPatch(saved, { machine: { cpu: 8 } }) };
  assert.equal(machineText(readNode(patched).machine), "8 CPU");
  assert.equal("machine" in readNode({ ...patched, ...metaPatch(patched, { machine: { cpu: 0 } }) }), false, "emptying it takes it away");
});

test("changing one size keeps the others", () => {
  const part = element("sql");
  assert.deepEqual(readNode({ ...part, ...metaPatch(part, { machine: { cpu: 8 } }) }).machine, { cpu: 8, memory: 16, disk: 200 });
});

test("CPUs scale what one copy handles, memory, disk and caches do not", () => {
  const change = (kind, partial, overrides) => { const part = element(kind, { capacityPerReplica: 6000, ...overrides }); return readNode({ ...part, ...metaPatch(part, partial) }).capacityPerReplica; };
  assert.equal(change("microservice", { machine: { cpu: 4 } }), 12000);
  assert.equal(change("microservice", { machine: { cpu: 1 } }), 3000);
  assert.equal(change("microservice", { machine: { memory: 64, disk: 100 } }), 6000);
  assert.equal(change("redis", { machine: { cpu: 16 } }), 6000);
  assert.equal(change("microservice", { machine: { cpu: 4 }, capacityPerReplica: 500 }), 500, "a number given wins");
  assert.equal(change("microservice", { machine: { cpu: 4 } }, { machine: undefined }), 6000, "nothing to compare with");
  assert.equal(change("microservice", { machine: { cpu: 0 } }), 6000, "emptied");
  assert.equal(change("microservice", { label: "x" }), 6000);
});

test("sizes read well and nonsense is dropped", () => {
  assert.equal(machineText({ cpu: 0.5, memory: 0.5, disk: 2000 }), "0.5 CPU · 512 MB · 2 TB disk");
  assert.equal(readMachine({ cpu: "x", memory: -4 }), undefined);
  assert.equal(readMachine({ cpu: 1e9 }).cpu, 1024);
});

test("the size goes into the Kubernetes and Compose files", () => {
  const node = { id: "db", ...createNodeMeta("sql"), machine: { cpu: 1.5, memory: 8, disk: 300 } };
  const k8s = compileKubernetesStack([node], []), compose = compileDockerCompose([node], []);
  assert.match(k8s, /requests:\n\s+cpu: 1500m\n\s+memory: 8Gi/);
  assert.match(k8s, /storage: 300Gi/);
  assert.match(compose, /limits:\n\s+cpus: "1.5"\n\s+memory: 8192M/);
  assert.match(compileKubernetesStack([{ ...node, machine: undefined }], []), /cpu: 100m\n\s+memory: 128Mi/);
});

test("a single CDN is no weak spot, a single service is", () => {
  const advice = (kind) => {
    const nodes = [{ id: "c", ...createNodeMeta("client"), manualRps: 100 }, { id: "x", ...createNodeMeta(kind), replicas: 1 }], edges = [{ id: "e", from: "c", to: "x" }];
    return deriveArchitectureDiagnostic(nodes, simulateTraffic({ nodes, edges, totalRps: 100 }), edges).plain;
  };
  assert.match(advice("cdn"), /Everything keeps up/);
  assert.match(advice("microservice"), /only one copy/);
});
