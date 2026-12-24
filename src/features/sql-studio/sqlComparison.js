// What changed between two versions of a database, and both of them as one schema to draw.
import { linkStatuses, mergeLinks, pairUp, statusOf } from "../devops/compare/comparison.js";
import { parseSqlSchema } from "./sqlSchema.js";

const lower = (name) => name.toLowerCase();
/** public.users and users are the same table. */
const keyOf = (table) => `${/^(?:public|dbo|main)?$/i.test(table.schema || "") ? "" : `${lower(table.schema)}.`}${lower(table.name)}`;
const line = (sign, text) => ({ sign, text });
const columnWords = (column) => `${column.name} ${column.type}${column.required ? "" : ", may be empty"}`.trim();

function changesIn(before, after, oldLinks, newLinks) {
  const notes = [];
  pairUp(before.columns, after.columns, (column) => lower(column.name)).forEach(({ before: old, after: now }) => {
    if (!old) { notes.push(line("+", columnWords(now))); return; }
    if (!now) { notes.push(line("-", columnWords(old))); return; }
    if (lower(old.type).replace(/\s/g, "") !== lower(now.type).replace(/\s/g, "")) notes.push(line("~", `${now.name}: ${old.type || "no type"} → ${now.type || "no type"}`));
    if (Boolean(old.required) !== Boolean(now.required) && !(now.required ? before : after).primaryKey.some((key) => lower(key) === lower(now.name))) notes.push(line("~", now.required ? `${now.name}: must be filled now` : `${now.name}: may be empty now`));
    if ((old.fallback || "") !== (now.fallback || "")) notes.push(line("~", `${now.name} default: ${old.fallback || "none"} → ${now.fallback || "none"}`));
  });
  const keyWords = (table) => table.primaryKey.map(lower).join(", ");
  if (keyWords(before) !== keyWords(after)) notes.push(line("~", `primary key: ${keyWords(before) || "none"} → ${keyWords(after) || "none"}`));
  [["uniques", "unique"], ["indexes", "index"]].forEach(([list, word]) => {
    pairUp(before[list] || [], after[list] || [], (names) => names.map(lower).join(", ")).forEach(({ before: old, after: now }) => { if (!old || !now) notes.push(line(old ? "-" : "+", `${word} (${(now || old).join(", ")})`)); });
  });
  const linkKey = (link) => `${link.columns.map(lower).join(",")}>${lower(link.to || link.target)}`;
  pairUp(oldLinks, newLinks, linkKey).forEach(({ before: old, after: now }) => {
    const words = (link) => `link ${link.columns.join(", ")} → ${link.to || link.target}`;
    if (!old || !now) notes.push(line(old ? "-" : "+", words(now || old)));
    else if ((old.onDelete || "") !== (now.onDelete || "")) notes.push(line("~", `${words(now)}, on delete: ${lower(old.onDelete || "no action")} → ${lower(now.onDelete || "no action")}`));
  });
  return notes;
}

export function compareSql(oldText, newText) {
  const [old, now] = [parseSqlSchema(oldText), parseSqlSchema(newText)];
  if (!old.tables.length) return { error: "The old version has no CREATE TABLE statement." };
  if (!now.tables.length) return { error: "The new version has no CREATE TABLE statement." };
  const cards = new Map();
  const items = [];
  const drawnId = new Map(); // id in the old version → id in the drawing
  let same = 0;
  const pairs = pairUp(old.tables, now.tables, keyOf);
  const taken = new Set(now.tables.map((table) => table.id));
  const tables = pairs.map(({ before, after }) => {
    if (after) { if (before) drawnId.set(before.id, after.id); return after; }
    const id = taken.has(before.id) ? `${before.id} (old)` : before.id;
    drawnId.set(before.id, id);
    return { ...before, id };
  });
  const renamed = old.links.map((link) => ({ ...link, from: drawnId.get(link.from), to: link.to && drawnId.get(link.to) }));
  pairs.forEach((pair, index) => {
    const { before, after } = pair;
    const { id, name } = tables[index];
    const notes = before && after ? changesIn(before, after, renamed.filter((link) => link.from === id), now.links.filter((link) => link.from === id)) : [];
    const status = statusOf(pair, notes);
    cards.set(id, status);
    if (status === "same") same += 1; else items.push({ status, kind: "table", name, notes, card: id, line: after?.line ?? null, open: after ? id : null });
  });
  const known = (links) => links.filter((link) => link.to);
  const links = mergeLinks(known(renamed), known(now.links));
  return { model: { ...now, tables, links: [...now.links, ...links.filter((link) => link.status === "removed")] }, items, cards, links: linkStatuses(links), same };
}
