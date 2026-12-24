// What changed between two versions of a Terraform project, and both of them as one project to draw.
import { linkStatuses, mergeLinks, pairUp, statusOf } from "../devops/compare/comparison.js";
import { changeLines } from "../devops/compare/valueChanges.js";
import { parseHcl } from "./hcl.js";
import { parseTerraform } from "./terraformProject.js";

const words = (text) => { const plain = String(text).replace(/\s+/g, " ").trim(); return /^"[^"$]*"$/.test(plain) ? plain.slice(1, -1) : plain; };
/** A block as a value: its attributes as they are written, and a list for each kind of block in it. */
function valueOfBlock(block) {
  const value = Object.fromEntries(block.attributes.map((attribute) => [attribute.name, words(attribute.text)]));
  block.blocks.forEach((inner) => { const name = [inner.type, ...inner.labels].join(" "); (value[name] ||= []).push(valueOfBlock(inner)); });
  return value;
}
const KINDS = { resource: "resource", data: "lookup", module: "module", variable: "variable", output: "output", provider: "provider", locals: "local values", terraform: "settings", moved: "move", import: "import" };
const addressOf = (block) => (block.type === "resource" ? block.labels.join(".") : [block.type, ...block.labels].join("."));

export function compareTerraform(oldText, newText) {
  const [old, now] = [parseTerraform(oldText), parseTerraform(newText)];
  const [oldBlocks, newBlocks] = [parseHcl(oldText).blocks, parseHcl(newText).blocks];
  if (!oldBlocks.length) return { error: "The old version has no Terraform blocks." };
  if (!newBlocks.length) return { error: "The new version has no Terraform blocks." };
  const ids = new Set(now.cards.map((card) => card.id));
  const gone = old.cards.filter((card) => !ids.has(card.id));
  const allCards = [...now.cards, ...gone];
  const drawn = new Set(allCards.map((card) => card.id));
  const cards = new Map([...drawn].map((id) => [id, "same"]));
  const items = [];
  pairUp(oldBlocks, newBlocks, addressOf).forEach((pair) => {
    const { before, after, key } = pair;
    const notes = before && after ? changeLines(valueOfBlock(before), valueOfBlock(after)) : [];
    const card = drawn.has(key) ? key : null;
    // A value that comes from a variable changes the resource without a change in its own text.
    const [past, present] = card && before && after ? [old, now].map((project) => project.cards.find((item) => item.id === key)) : [];
    if (past && present && !notes.length) {
      const [facts, newFacts] = [past.facts, present.facts].map((list) => list.join(", "));
      if (facts !== newFacts) notes.push({ sign: "~", text: `${facts || "nothing"} → ${newFacts || "nothing"}` });
    }
    const status = statusOf(pair, notes);
    if (card) cards.set(card, status);
    if (status === "same") return;
    const block = after || before;
    const node = (after ? now : old).nodes.get(key);
    items.push({ status, kind: node?.label && node.label !== "Module" ? node.label : KINDS[block.type] || block.type, name: (card && allCards.find((item) => item.id === key).title) || block.labels.at(-1) || "", notes, card, line: after?.line ?? null, open: after ? key : null });
  });
  const networks = [...now.networks, ...old.networks.filter((network) => !now.networks.some((other) => other.id === network.id))];
  const between = (links) => links.filter((link) => drawn.has(link.from) && drawn.has(link.to));
  const links = mergeLinks(between(old.links), between(now.links));
  const model = { ...now, nodes: new Map([...old.nodes, ...now.nodes]), cards: allCards, networks, links, rules: [...now.rules, ...old.rules.filter((rule) => !now.nodes.has(rule.group))] };
  return { model, items, cards, links: linkStatuses(links), same: [...cards.values()].filter((status) => status === "same").length };
}
