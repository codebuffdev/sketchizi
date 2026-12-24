import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { groupFindings, summarizeGroups, worstByResource } from "../src/features/studio-validation/findingGroups.js";
import { normalizeStudioDiagnostics } from "../src/features/studio-validation/diagnostics.js";
import { buildKubernetesScene } from "../src/features/kubernetes-studio/kubernetesDiagramScene.js";
import { familyOf, kubernetesFacts } from "../src/features/kubernetes-studio/kubernetesFacts.js";
import { parseKubernetesManifests } from "../src/features/kubernetes-studio/kubernetesManifestModel.js";

const yaml = await readFile(new URL("./fixtures/kubernetes-big-manifest.yaml", import.meta.url), "utf8");
const { resources, issues, unsupported, parseError } = parseKubernetesManifests(yaml);
const named = (kind, name) => resources.find((resource) => resource.kind === kind && resource.name === name);
const messages = (text) => parseKubernetesManifests(text).issues.map((issue) => issue.message).join("\n");

test("a valid manifest with 35 resources has no errors", () => {
  assert.equal(parseError, "");
  assert.equal(resources.length, 35);
  assert.deepEqual(issues.filter((issue) => issue.severity === "error"), []);
  assert.deepEqual(unsupported, [], "PodDisruptionBudget, ReplicationController and PriorityClass are well-known kinds");
});

test("checks know what Kubernetes fills in or does not need", () => {
  const pod = (extra = "", container = "") => `apiVersion: v1\nkind: Pod\nmetadata: {name: a}\nspec:\n${extra}  containers:\n    - {name: c, image: "x:1"${container}}\n`;
  assert.match(messages("apiVersion: v1\nkind: Service\nmetadata: {name: a}\nspec: {type: ClusterIP}\n"), /at least one port/);
  assert.match(messages(pod("", ", volumeMounts: [{name: gone, mountPath: /x}]")), /'gone', but that volume is not declared/);
  assert.match(messages(pod()), /no CPU or memory limits/, "without a LimitRange");
  assert.match(messages(pod()), /does not enforce runAsNonRoot/);
  assert.doesNotMatch(messages(pod("  securityContext: {runAsNonRoot: true}\n")), /runAsNonRoot/, "the pod's own setting counts");
  assert.match(messages(pod("  securityContext: {runAsNonRoot: true}\n", ", securityContext: {runAsNonRoot: false}")), /runAsNonRoot/, "and the container's wins");
  assert.doesNotMatch(messages("apiVersion: batch/v1\nkind: Job\nmetadata: {name: a}\nspec: {template: {spec: {containers: [{name: c, image: 'x:1'}]}}}\n"), /readiness probe/);
});

test("the same problem in many containers is listed once, with every place", () => {
  const findings = normalizeStudioDiagnostics("kubernetes", issues);
  const groups = groupFindings(findings);
  assert.ok(findings.length > 80 && groups.length <= 6, `${findings.length} findings in ${groups.length} groups`);
  const [probe] = groups;
  assert.equal(probe.message, "Container has no readiness probe.");
  assert.equal(probe.places.length, 13);
  assert.deepEqual(probe.places.find((place) => place.resource === "Pod/multi-container-pod").details, ["sidecar", "web"].sort());
  assert.deepEqual(summarizeGroups(groups), { count: 1, severity: "warning" }, "tips are not problems");
  assert.equal(worstByResource(findings).get("Deployment/backend"), "warning");
  assert.equal(worstByResource(findings).has("Deployment/frontend"), false);
  const single = groupFindings([{ id: "1", severity: "error", message: "Container 'a' is missing.", resource: "Pod/a", remediation: "" }]);
  assert.equal(single[0].message, "Container 'a' is missing.", "one place: the name stays");
  assert.deepEqual(summarizeGroups([]), { count: 0, severity: "ok" });
});

test("each resource knows its line, also inside a List", () => {
  const lines = yaml.split("\n");
  for (const resource of resources) assert.match(lines[resource.line], /^apiVersion:/, resource.name);
  assert.match(lines.slice(named("Deployment", "rolling-app").line).join("\n"), /name: rolling-app/);
  const list = parseKubernetesManifests("apiVersion: v1\nkind: List\nitems:\n  - apiVersion: v1\n    kind: Secret\n    metadata: {name: a}\n  - apiVersion: v1\n    kind: Secret\n    metadata: {name: b}\n").resources;
  assert.deepEqual(list.map((resource) => resource.line), [3, 6]);
});

test("the big manifest makes a diagram with every resource, not much taller than it is wide", () => {
  const { skeleton, ties } = buildKubernetesScene(resources);
  const cards = skeleton.filter((item) => item.id?.startsWith("k8s-resource-"));
  assert.equal(cards.length, 34, "all but the namespace, which is the box");
  const [box] = skeleton.filter((item) => item.id?.startsWith("k8s-box-"));
  assert.ok(box.height < box.width, `${Math.round(box.width)} × ${Math.round(box.height)}`);
  const overlap = cards.some((a, i) => cards.slice(i + 1).some((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
  assert.equal(overlap, false);
  assert.ok(skeleton.some((item) => item.text === "Not connected"));
  const idOf = (resource) => cards.find((card) => card.customData.kubernetesManifestResource.properties.manifestResourceId === resource.id).id;
  assert.ok(ties.some((tie) => tie.from === idOf(named("Pod", "priority-pod")) && tie.to === idOf(named("PriorityClass", "dev-high-priority"))));
});

test("the list says what each resource is for", () => {
  assert.equal(familyOf("ReplicationController"), "workload");
  assert.equal(familyOf("NetworkPolicy"), "network");
  assert.equal(familyOf("PriorityClass"), "cluster");
  assert.equal(familyOf("ServiceMonitor"), "network");
  assert.equal(familyOf("Certificate"), "other");
  assert.deepEqual(kubernetesFacts(named("Service", "external-database")), ["External name", "example.com"]);
  assert.equal(kubernetesFacts(named("PodDisruptionBudget", "frontend-pdb"))[0], "At least 2 up");
});
