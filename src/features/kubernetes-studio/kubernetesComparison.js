// What changed between two sets of manifests, and both of them as one list to draw.
import { linkStatuses, mergeLinks, pairUp, statusOf } from "../devops/compare/comparison.js";
import { changeLines } from "../devops/compare/valueChanges.js";
import { kubernetesLinks } from "./kubernetesDiagramLinks.js";
import { spaced } from "./kubernetesFacts.js";
import { parseKubernetesManifests } from "./kubernetesManifestModel.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const keyOf = (resource) => `${resource.kind}/${resource.namespace || "default"}/${resource.name}`;
/** What the cluster writes into an exported resource says nothing about the two files. */
const WRITTEN = ["managedFields", "resourceVersion", "uid", "generation", "creationTimestamp", "selfLink"];
function own(manifest) {
  const { status: _status, metadata, ...rest } = manifest;
  if (!isRecord(metadata)) return { ...rest, metadata };
  const kept = Object.fromEntries(Object.entries(metadata).filter(([key]) => !WRITTEN.includes(key)));
  if (isRecord(kept.annotations)) kept.annotations = Object.fromEntries(Object.entries(kept.annotations).filter(([key]) => key !== "kubectl.kubernetes.io/last-applied-configuration"));
  if (kept.namespace === "default") delete kept.namespace;
  return { ...rest, metadata: kept };
}
/** spec.template.spec.containers.web.image → "web image" is too short when there are several; the long beginning goes. */
const label = (path) => path.join(".").replace(/^spec\.jobTemplate\./, "").replace(/^spec\.template\.metadata\./, "pod ").replace(/^spec\.template\.spec\./, "").replace(/^(?:spec|metadata)\.(?=.)/, "").replace(/^containers\./, "");
const ordered = (path) => ["command", "args"].includes(path.at(-1));

export function compareKubernetes(oldText, newText) {
  const [old, now] = [parseKubernetesManifests(oldText), parseKubernetesManifests(newText)];
  if (old.parseError) return { error: `The old version: ${old.parseError}` };
  if (now.parseError) return { error: `The new version: ${now.parseError}` };
  if (!old.resources.length) return { error: "The old version has no Kubernetes resources." };
  const cards = new Map();
  const items = [];
  const model = [];
  const merged = new Map(); // a resource of either version → the one that is drawn
  let same = 0;
  pairUp(old.resources, now.resources, keyOf).forEach((pair) => {
    const { before, after } = pair;
    const drawn = after || { ...before, id: `gone-${before.id}` };
    [before, after].filter(Boolean).forEach((resource) => merged.set(resource, drawn));
    model.push(drawn);
    const notes = before && after ? changeLines(own(before.manifest), own(after.manifest), { ordered, label, secret: after.kind === "Secret" }) : [];
    const status = statusOf(pair, notes);
    const card = drawn.kind === "Namespace" ? null : drawn.id;
    if (card) cards.set(card, status);
    if (status !== "same") items.push({ status, kind: spaced(drawn.kind), name: drawn.name, notes, card, line: after?.line ?? null, open: after || null });
    else if (card) same += 1;
  });
  const arrows = (resources) => kubernetesLinks(resources).filter((link) => !link.implied).map((link) => ({ ...link, a: merged.get(link.from), b: merged.get(link.to) })).map((link) => ({ ...link, from: link.a.id, to: link.b.id }));
  const links = mergeLinks(arrows(old.resources), arrows(now.resources));
  return { model: { resources: model, links: links.map(({ a, b, ...link }) => ({ ...link, from: a, to: b })) }, items, cards, links: linkStatuses(links), same };
}
