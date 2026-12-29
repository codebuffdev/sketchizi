import test from "node:test";
import assert from "node:assert/strict";
import { STUDIO_MODES, modeBadge, serviceNames, slugify } from "../yamlPreview.js";
import { createNodeMeta } from "../primitives.js";

const n = (id, kind, extra = {}) => ({ id, ...createNodeMeta(kind), ...extra });

test("three studio modes in order", () => {
  assert.deepEqual(STUDIO_MODES.map((m) => m.id), ["canvas", "k8s", "compose"]);
  assert.deepEqual(STUDIO_MODES.map((m) => m.label), ["Canvas", "K8s Studio", "Compose"]);
});

test("badges switch per mode: subtitle, pods, port", () => {
  const svc = n("a", "microservice");
  assert.equal(modeBadge(svc, "canvas"), "Business logic");
  assert.equal(modeBadge(svc, "k8s"), "3/3 pods");
  assert.equal(modeBadge(svc, "compose"), ":8080");
  assert.equal(modeBadge({ ...svc, health: "degraded" }, "k8s"), "2/3 pods");
  assert.equal(modeBadge({ ...svc, health: "down" }, "k8s"), "0/3 pods");
  assert.equal(modeBadge(n("c", "client"), "compose"), "external");
});

test("duplicate labels get unique service names; a name without letters falls back", () => {
  const names = serviceNames([n("1", "microservice", { label: "API" }), n("2", "microservice", { label: "API" })]);
  assert.deepEqual([...names.values()], ["api", "api-2"]);
  assert.equal(slugify("  !!  "), "service");
});
