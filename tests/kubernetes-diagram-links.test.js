import test from "node:test";
import assert from "node:assert/strict";
import { attachArrows } from "../src/features/devops/diagramParts.js";
import { buildMissingArrows } from "../src/features/kubernetes-studio/kubernetesDiagramScene.js";
import { findKubernetesCardId, kubernetesLinks, syncKubernetesArrows } from "../src/features/kubernetes-studio/kubernetesDiagramLinks.js";

const card = (id, kind, name, spec, y = 0) => ({
  id: `card-${id}`, type: "rectangle", x: 0, y, width: 284, height: 132, version: 1, boundElements: [],
  customData: { kubernetesManifestResource: { importedFromYaml: true, properties: { manifestResourceId: id, name, namespace: "default" }, manifest: { kind, metadata: { name }, spec } } },
});
const service = (app, name = "web") => card("svc", "Service", name, { selector: { app } });
const web = card("web", "Deployment", "web", { template: { metadata: { labels: { app: "web" } }, spec: {} } }, 300);
const api = card("api", "Deployment", "api", { template: { metadata: { labels: { app: "api" } }, spec: {} } }, 600);
const arrow = (id, from, to, label) => [
  { id, type: "arrow", version: 1, startBinding: { elementId: from }, endBinding: { elementId: to }, boundElements: [{ id: `${id}-t`, type: "text" }] },
  { id: `${id}-t`, type: "text", containerId: id, text: label },
];
const live = (elements) => elements.filter((element) => !element.isDeleted).map((element) => element.id);

test("an arrow that still holds stays exactly as it is", () => {
  const elements = [service("web"), web, api, ...arrow("k8s-link-1", "card-svc", "card-web", "routes to")];
  const result = syncKubernetesArrows(elements);
  assert.equal(result.elements, elements);
  assert.deepEqual([result.missing.length, result.removed], [0, 0]);
});

test("a Service that now selects another workload loses the old arrow and its words, and gets a new one", () => {
  const tied = { ...web, boundElements: [{ id: "k8s-link-1", type: "arrow" }, { id: "mine", type: "arrow" }] };
  const mine = { id: "mine", type: "arrow", startBinding: { elementId: "card-svc" }, endBinding: { elementId: "card-web" } };
  const { elements, missing, removed } = syncKubernetesArrows([service("api"), tied, api, mine, ...arrow("k8s-link-1", "card-svc", "card-web", "routes to")]);
  assert.equal(removed, 1);
  assert.deepEqual(live(elements), ["card-svc", "card-web", "card-api", "mine"], "arrows drawn by hand stay");
  assert.deepEqual(elements[1].boundElements, [{ id: "mine", type: "arrow" }]);
  assert.deepEqual(missing.map(({ from, to, label }) => [from.id, to.id, label]), [["svc", "api", "routes to"]]);
  const drawn = buildMissingArrows(missing);
  const done = attachArrows([...elements, ...drawn.skeleton], drawn.ties);
  const added = done.at(-1);
  assert.deepEqual([added.startBinding.elementId, added.endBinding.elementId], ["card-svc", "card-api"]);
  assert.ok(done.find((element) => element.id === "card-api").boundElements.some((bound) => bound.id === added.id));
  assert.equal(syncKubernetesArrows([...done, { id: "t", type: "text", containerId: added.id, text: "routes to" }]).missing.length, 0);
});

test("double arrows left by earlier versions are cleaned up", () => {
  const plain = { id: "k8s-link-2", type: "arrow", startBinding: { elementId: "card-svc" }, endBinding: { elementId: "card-web" } };
  const { elements, missing, removed } = syncKubernetesArrows([service("web"), web, ...arrow("k8s-link-1", "card-svc", "card-web", "routes to"), plain]);
  assert.deepEqual([removed, missing.length], [1, 0]);
  assert.ok(!live(elements).includes("k8s-link-2"), "the one without words goes");
});

test("a card is found after a rename, and when its place in the YAML changed", () => {
  const elements = [service("web", "front"), web];
  assert.equal(findKubernetesCardId(elements, "new-id", { kind: "Service", name: "front", namespace: "default" }), "svc");
  assert.equal(findKubernetesCardId(elements, "svc", { kind: "Service", name: "other" }), "svc");
  assert.equal(findKubernetesCardId(elements, "none", { kind: "Secret", name: "x" }), "");
});

test("links keep to their namespace and appear once", () => {
  const at = (id, namespace, kind, spec) => ({ id, kind, name: id, namespace, manifest: { kind, spec } });
  const links = kubernetesLinks([at("s", "a", "Service", { selector: { app: "x" } }), at("d", "a", "Deployment", { selector: { matchLabels: { app: "x" } } }), at("e", "b", "Deployment", { selector: { matchLabels: { app: "x" } } })]);
  assert.deepEqual(links.map((link) => [link.from.id, link.to.id]), [["s", "d"]]);
});
