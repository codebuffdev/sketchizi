// What all studios give when they compare two versions of a text.
//
// A comparison: `{ model, items, cards, links, same }`
// - model: both versions in one, as the studio's diagram takes it: everything new, and what is gone
// - items: what changed, `[{ status: "added" | "removed" | "changed", kind, name, notes: [{ sign, text }], card, line, … }]`;
//   card is the id of its card in the diagram, null for what has none
// - cards: Map card id → status, "same" for the rest. links: Map "from>to" → status
// or `{ error }` when one of the texts cannot be read.

export const STATUS_WORDS = Object.freeze({ added: "Added", removed: "Removed", changed: "Changed", same: "Unchanged" });
export const pairOf = (link) => `${link.from}>${link.to}`;

/** Pairs what is in both versions: `[{ key, before, after }]`, in the order of the new one with what is gone at the end. */
export function pairUp(before, after, keyOf) {
  const table = (list) => {
    const found = new Map();
    list.forEach((item) => { const key = keyOf(item); let own = key; for (let n = 2; found.has(own); n += 1) own = `${key} (${n})`; found.set(own, item); });
    return found;
  };
  const [old, now] = [table(before), table(after)];
  return [...[...now].map(([key, item]) => ({ key, before: old.get(key), after: item })), ...[...old].filter(([key]) => !now.has(key)).map(([key, item]) => ({ key, before: item, after: undefined }))];
}
export const statusOf = ({ before, after }, notes = []) => (!before ? "added" : !after ? "removed" : notes.length ? "changed" : "same");

/** The links of both versions, `[{ …, status }]`; those that are gone come from the old one. Links are told apart by their two ends. */
export function mergeLinks(before, after) {
  const [old, now] = [before, after].map((list) => new Set(list.map(pairOf)));
  return [...after.map((link) => ({ ...link, status: old.has(pairOf(link)) ? "same" : "added" })), ...before.filter((link) => !now.has(pairOf(link))).map((link) => ({ ...link, status: "removed" }))];
}
export const linkStatuses = (links) => new Map(links.map((link) => [pairOf(link), link.status]));

export function countChanges({ items }) {
  const count = (status) => items.filter((item) => item.status === status).length;
  return { added: count("added"), removed: count("removed"), changed: count("changed"), all: items.length };
}
/** "2 added, 1 removed and 3 changed" */
export function countWords(comparison) {
  const counts = countChanges(comparison);
  const words = ["added", "removed", "changed"].filter((status) => counts[status]).map((status) => `${counts[status]} ${status}`);
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0] || "Nothing changed";
}
