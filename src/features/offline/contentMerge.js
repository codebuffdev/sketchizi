/**
 * The same three-way merge as sceneMerge.js, for tabs that are not drawings: the machines and cables of a Network, the
 * cards of a Thinking board, the text of a Markdown page. They are stored in `extensions.sketchiziWorkspace`.
 *
 * The merge base is kept as hashes next to the element signatures; its keys start with "~", which no element id does:
 *   ~devices:pc-1   the fields of one item, each with its hash, so that a move and a new address do not collide
 *   ~text           one hash per line of a Markdown page
 *   ~title          any other field
 * An AI Lab is spread out first: "chapter/answers", "chapter/settings" and so on become lists of items (see `spread`).
 */
import { versionFor } from "../ai-lab/newAiLab.js";
import { AI_LAB_TAB_MODE, CLOUD_TAB_MODE_KEY, MARKDOWN_TAB_MODE, NETWORK_TAB_MODE, THINKING_TAB_MODE } from "../workspace/cloudTabMode.js";

const FIELD = { [MARKDOWN_TAB_MODE]: "markdownDoc", [NETWORK_TAB_MODE]: "networkLab", [THINKING_TAB_MODE]: "thinkingBoard", [AI_LAB_TAB_MODE]: "aiLab" };
const PERSONAL = new Set(["viewport", "viewMode", "createdAt", "updatedAt", "schema", "schemaVersion"]); // differs per device, never a conflict
const LAYOUT = new Set(["x", "y", "width", "height", "updatedAt"]); // the last one to move something is right; no copy needed
const MAX_CELLS = 4_000_000; // of the line comparison

function hash(value) {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < value.length; index += 1) { const code = value.charCodeAt(index); first = Math.imul(first ^ code, 16777619); second = Math.imul(second, 33) ^ code; }
  return (first >>> 0).toString(36) + (second >>> 0).toString(36);
}
/** The server may return the fields in another order, so the order must not count. */
const stable = (value) => (Array.isArray(value) ? `[${value.map(stable).join()}]`
  : value && typeof value === "object" ? `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join()}}`
    : JSON.stringify(value) ?? "null");
const sign = (value) => hash(stable(value));
const isItems = (value) => Array.isArray(value) && value.every((item) => item && typeof item === "object" && typeof item.id === "string");
const fieldsOf = (item) => Object.keys(item).filter((key) => key !== "id" && item[key] !== undefined).sort();
const signItem = (item) => fieldsOf(item).map((key) => `${key}=${sign(item[key])}`).join("|");
const readItem = (signature) => new Map(signature ? signature.split("|").map((part) => part.split("=")) : []);
const linesOf = (text) => String(text ?? "").split("\n");

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isLongText = (mode, key) => (mode === MARKDOWN_TAB_MODE && key === "text") || (mode === AI_LAB_TAB_MODE && key.endsWith("/notes"));
/** The chapters of an AI Lab as single fields, so that an answer here and a note there do not collide. */
function spread(lab) {
  const { chapters, ...content } = lab;
  for (const [id, chapter] of Object.entries(isObject(chapters) ? chapters : {})) for (const [part, value] of Object.entries(isObject(chapter) ? chapter : {})) {
    content[`${id}/${part}`] = part === "settings" && isObject(value) ? Object.entries(value).filter(([, group]) => isObject(group)).map(([group, fields]) => ({ ...fields, id: group })) : value;
  }
  return content;
}
function gather(content) {
  const lab = { chapters: {} };
  for (const [key, value] of Object.entries(content)) {
    const [id, part] = key.split("/");
    if (!part) { lab[key] = value; continue; }
    (lab.chapters[id] ||= {})[part] = part === "settings" && Array.isArray(value) ? Object.fromEntries(value.map(({ id: group, ...fields }) => [group, fields])) : value;
  }
  return lab;
}

/** `{ mode, content }` of a stored document that is no drawing, or null. */
export function ownContent(extensions) {
  const own = extensions?.[CLOUD_TAB_MODE_KEY], content = own?.[FIELD[own?.tabMode]];
  return content && typeof content === "object" ? { mode: own.tabMode, content: own.tabMode === AI_LAB_TAB_MODE ? spread(content) : content } : null;
}

export function contentSignatures(extensions) {
  const own = ownContent(extensions), out = {};
  if (!own) return out;
  for (const [key, value] of Object.entries(own.content)) {
    if (PERSONAL.has(key) || value === undefined) continue;
    if (isLongText(own.mode, key)) out[`~${key}`] = linesOf(value).map(hash).join(" ");
    else if (isItems(value)) { out[`~${key}`] = "items"; for (const item of value) out[`~${key}:${item.id}`] = signItem(item); }
    else out[`~${key}`] = sign(value);
  }
  return out;
}

export function sameContent(a, b) {
  const left = contentSignatures(a), right = contentSignatures(b), keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
}

/** Pairs of equal lines, as an array: position in `a` → position in `b`, or -1. Null when it would take too long. */
function match(a, b) {
  const pairs = new Array(a.length).fill(-1);
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) { pairs[start] = start; start += 1; }
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; pairs[endA] = endB; }
  const rows = endA - start, columns = endB - start;
  if (!rows || !columns) return pairs;
  if (rows * columns > MAX_CELLS) return null;
  const width = columns + 1, best = new Uint32Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i -= 1) for (let j = columns - 1; j >= 0; j -= 1) {
    best[i * width + j] = a[start + i] === b[start + j] ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
  }
  for (let i = 0, j = 0; i < rows && j < columns;) {
    if (a[start + i] === b[start + j]) { pairs[start + i] = start + j; i += 1; j += 1; }
    else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i += 1; else j += 1;
  }
  return pairs;
}

/** Lines that both sides changed in the same place are kept from both: nobody's words disappear. */
function mergeText(local, remote, baseSignature, stats) {
  if (local === remote) return { text: local };
  if (typeof baseSignature !== "string") return { text: local, contested: true };
  const base = baseSignature.split(" "), mine = linesOf(local), theirs = linesOf(remote), mineSigns = mine.map(hash), theirSigns = theirs.map(hash);
  const toMine = match(base, mineSigns), toTheirs = match(base, theirSigns);
  if (!toMine || !toTheirs) return { text: local, contested: true };
  const out = [], same = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);
  let b = 0, l = 0, r = 0;
  const between = (nextB, nextL, nextR) => {
    const was = base.slice(b, nextB), left = mineSigns.slice(l, nextL), right = theirSigns.slice(r, nextR);
    if (same(right, was) || same(left, right)) out.push(...mine.slice(l, nextL));
    else {
      stats.remoteEdited += 1;
      if (!same(left, was)) { stats.bothKept += 1; out.push(...mine.slice(l, nextL)); }
      out.push(...theirs.slice(r, nextR));
    }
  };
  for (let index = 0; index < base.length; index += 1) {
    if (toMine[index] < 0 || toTheirs[index] < 0) continue;
    between(index, toMine[index], toTheirs[index]);
    out.push(mine[toMine[index]]);
    b = index + 1; l = toMine[index] + 1; r = toTheirs[index] + 1;
  }
  between(base.length, mine.length, theirs.length);
  return { text: out.join("\n") };
}

function mergeItem(local, remote, baseSignature) {
  const base = readItem(baseSignature), mine = readItem(signItem(local)), theirs = readItem(signItem(remote)), item = { ...local };
  let contested = false, fromRemote = false;
  for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
    if (mine.get(key) === theirs.get(key)) continue;
    if (baseSignature !== undefined && theirs.get(key) === base.get(key)) continue; // only changed here
    if (baseSignature !== undefined && mine.get(key) === base.get(key)) { fromRemote = true; if (theirs.has(key)) item[key] = remote[key]; else delete item[key]; }
    else if (!LAYOUT.has(key)) contested = true;
  }
  return { item, contested, fromRemote };
}

function mergeItems(name, local, remote, base, stats, contestedIds) {
  const mine = new Map(local.map((item) => [item.id, item])), theirs = new Map(remote.map((item) => [item.id, item])), out = [];
  for (const id of new Set([...mine.keys(), ...theirs.keys()])) {
    const l = mine.get(id), r = theirs.get(id), was = base?.[`~${name}:${id}`];
    if (l && r) {
      const { item, contested, fromRemote } = mergeItem(l, r, was);
      out.push(item);
      if (fromRemote) stats.remoteEdited += 1;
      if (contested) { stats.contested += 1; contestedIds.push(id); }
    } else if (was === undefined) { stats[l ? "localAdded" : "remoteAdded"] += 1; out.push(l || r); }
    else if (signItem(l || r) === was) stats[l ? "remoteDeleted" : "localDeleted"] += 1;
    else { stats.contested += 1; contestedIds.push(id); out.push(l || r); } // an edit beats a deletion
  }
  return out;
}

/** Cables and lines whose ends are gone, and a second cable in one socket. */
function dropLoose(content) {
  const known = (list) => new Set((list || []).map((item) => item.id));
  if (Array.isArray(content.links) && Array.isArray(content.devices)) {
    const devices = known(content.devices), used = new Set();
    content.links = content.links.filter(({ a, b }) => {
      const ends = [a, b].map((end) => `${end?.device} ${end?.port}`);
      if (!devices.has(a?.device) || !devices.has(b?.device) || ends.some((end) => used.has(end))) return false;
      ends.forEach((end) => used.add(end));
      return true;
    });
  }
  if (Array.isArray(content.edges) && Array.isArray(content.cards)) { const cards = known(content.cards); content.edges = content.edges.filter((edge) => cards.has(edge.sourceId) && cards.has(edge.targetId)); }
  return content;
}

/**
 * Merges the content of two versions of one document. Null when one of them has none, or it is another kind of tab.
 * Returns the merged `extensions` entry; `stats` and `contestedIds` are added to.
 */
export function mergeOwnContent({ local, remote, baseSigs, stats, contestedIds }) {
  const mine = ownContent(local), theirs = ownContent(remote);
  if (!mine || !theirs || mine.mode !== theirs.mode) return null;
  const base = baseSigs && Object.keys(baseSigs).some((key) => key.startsWith("~")) ? baseSigs : null;
  const content = { ...theirs.content, ...mine.content };
  for (const key of new Set([...Object.keys(mine.content), ...Object.keys(theirs.content)])) {
    const l = mine.content[key], r = theirs.content[key], was = base?.[`~${key}`];
    if (PERSONAL.has(key)) continue;
    if (isLongText(mine.mode, key)) {
      // Not in the base at all: it was empty there, and what one side wrote since then is new.
      const { text, contested } = mergeText(String(l ?? ""), String(r ?? ""), base && was === undefined ? hash("") : was, stats);
      content[key] = text;
      if (contested) { stats.contested += 1; contestedIds.push(key); }
    } else if ((isItems(l) || l === undefined) && (isItems(r) || r === undefined)) content[key] = mergeItems(key, l || [], r || [], base, stats, contestedIds);
    else if (sign(l) !== sign(r) && was !== undefined && sign(l) === was) { stats.remoteEdited += 1; content[key] = r; }
  }
  // The merged lab may hold chapters that only one side knew; its version has to say so.
  if (mine.mode === AI_LAB_TAB_MODE) content.schemaVersion = Math.max(...[mine, theirs].map((side) => Number(side.content.schemaVersion) || 1), versionFor(gather(content).chapters));
  return { ...remote[CLOUD_TAB_MODE_KEY], ...local[CLOUD_TAB_MODE_KEY], [FIELD[mine.mode]]: mine.mode === AI_LAB_TAB_MODE ? gather(content) : dropLoose(content) };
}
