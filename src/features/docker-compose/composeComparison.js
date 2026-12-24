// What changed between two Compose files, and both of them as one document to draw.
import { linkStatuses, mergeLinks, pairUp, statusOf } from "../devops/compare/comparison.js";
import { changeLines, sameValue } from "../devops/compare/valueChanges.js";
import { planComposeDiagram } from "./composeDiagramLayout.js";
import { parseComposeYaml } from "./composeYamlModel.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const LISTS = ["environment", "labels"];
const NAMES = ["depends_on", "networks"];
/** `- A=1` and `A: 1` mean the same, as do a list of names and names without settings. */
function normal(service) {
  if (!isRecord(service)) return {};
  const copy = { ...service };
  LISTS.filter((key) => Array.isArray(copy[key])).forEach((key) => { copy[key] = Object.fromEntries(copy[key].map((entry) => { const [name, ...rest] = String(entry).split("="); return [name, rest.length ? rest.join("=") : null]; })); });
  LISTS.filter((key) => isRecord(copy[key])).forEach((key) => { copy[key] = Object.fromEntries(Object.entries(copy[key]).map(([name, value]) => [name, value === null ? null : String(value)])); });
  NAMES.filter((key) => isRecord(copy[key]) && Object.values(copy[key]).every((value) => value === null || sameValue(value, { condition: "service_started" }))).forEach((key) => { copy[key] = Object.keys(copy[key]); });
  if (Array.isArray(copy.ports)) copy.ports = copy.ports.map((port) => (isRecord(port) ? port : String(port)));
  return copy;
}
const ordered = (path) => ["command", "entrypoint", "test"].includes(path.at(-1));
const notesOf = (before, after) => changeLines(normal(before), normal(after), { ordered });
const namesOf = (value) => (Array.isArray(value) ? value.filter((name) => typeof name === "string") : isRecord(value) ? Object.keys(value) : []);
const entries = (value) => (isRecord(value) ? Object.entries(value).map(([name, item]) => ({ name, item })) : []);

export function compareCompose(oldText, newText) {
  const [old, now] = [parseComposeYaml(oldText), parseComposeYaml(newText)];
  if (old.error) return { error: `The old version: ${old.error}` };
  if (now.error) return { error: `The new version: ${now.error}` };
  const [before, after] = [old.document, now.document];
  const items = [];
  const cards = new Map();
  let same = 0;
  const note = (status, item) => { if (item.card) cards.set(item.card, status); if (status === "same") same += item.card ? 1 : 0; else items.push({ status, ...item }); };

  const pairs = pairUp(entries(before.services), entries(after.services), ({ name }) => name);
  pairs.forEach((pair) => {
    const notes = pair.before && pair.after ? notesOf(pair.before.item, pair.after.item) : [];
    note(statusOf(pair, notes), { kind: "service", name: pair.key, notes, card: `service:${pair.key}`, open: pair.after ? ["services", pair.key] : null });
  });
  const [oldPlan, newPlan] = [planComposeDiagram(before), planComposeDiagram(after)];
  const used = (plan) => plan.resources.filter((resource) => resource.kind === "VOLUME").map(({ name }) => name);
  const volumes = (document, plan) => { const all = new Map(entries(document.volumes).map((entry) => [entry.name, entry])); used(plan).forEach((name) => { if (!all.has(name)) all.set(name, { name, item: null }); }); return [...all.values()]; };
  const drawn = new Set([...used(oldPlan), ...used(newPlan)]);
  pairUp(volumes(before, oldPlan), volumes(after, newPlan), ({ name }) => name).forEach((pair) => {
    const notes = pair.before && pair.after ? notesOf(pair.before.item, pair.after.item) : [];
    note(statusOf(pair, notes), { kind: "volume", name: pair.key, notes, card: drawn.has(pair.key) ? `volume:${pair.key}` : null, open: pair.after?.item ? ["volumes", pair.key] : null });
  });
  [["networks", "network"], ["secrets", "secret"], ["configs", "config"]].forEach(([key, kind]) => pairUp(entries(before[key]), entries(after[key]), ({ name }) => name).forEach((pair) => {
    const notes = pair.before && pair.after ? notesOf(pair.before.item, pair.after.item) : [];
    note(statusOf(pair, notes), { kind, name: pair.key, notes, card: null, open: pair.after ? [key, pair.key] : null });
  }));

  // One document with everything: what a service waited for or kept is still there, so that its old arrows are drawn too.
  const services = Object.fromEntries(pairs.map(({ key, before: past, after: present }) => {
    if (!past || !present) return [key, (present || past).item];
    const [a, b] = [past.item, present.item].map((service) => (isRecord(service) ? service : {}));
    return [key, { ...b, depends_on: [...new Set([...namesOf(b.depends_on), ...namesOf(a.depends_on)])], volumes: [...(Array.isArray(b.volumes) ? b.volumes : []), ...(Array.isArray(a.volumes) ? a.volumes : [])] }];
  }));
  const arrows = (plan) => [
    ...plan.edges.map(({ from, to }) => ({ from: `service:${from}`, to: `service:${to}` })),
    ...plan.resources.filter((resource) => resource.kind === "VOLUME").flatMap((volume) => volume.members.map((member) => ({ from: `service:${member}`, to: `volume:${volume.name}` }))),
  ];
  return { model: { ...after, services }, items, cards, links: linkStatuses(mergeLinks(arrows(oldPlan), arrows(newPlan))), same };
}
