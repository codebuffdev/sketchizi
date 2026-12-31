/**
 * A page, a board or a network in a shared room. The room carries drawings: things with an id and a version, of which the
 * highest version wins. So what is on a page goes through it as such things too, one for every card, line, machine or
 * cable, and the server needs to know nothing about it.
 *
 * Text is different: two people can write in one line at the same time. It is kept in a Yjs document, whose changes can be
 * put together in any order; each person's changes are things in the room of their own, so they never replace each other's.
 *
 * Loaded when a session starts, not before.
 */
import * as Y from "yjs";
import { PAGE_MARK_ID, PAGE_PART_TYPE, isPagePart } from "./pageParts.js";

export const PAGE_KINDS = ["markdown", "thinking", "network"];
const PERSONAL = new Set(["id", "viewport", "viewMode", "createdAt", "updatedAt", "schema", "schemaVersion"]); // everyone has their own
const PLACE = ["x", "y", "width", "height", "clusterId"]; // apart from the rest: one person types in a card while another moves it
const MEASURED = { cards: ["height"], texts: ["width", "height"] }; // follows from the fonts of this browser
const NODES = /^mindMaps:(.+)\/(.+)$/;
const NEW_TEXT_PART = 24_000; // characters of one person's changes, before the next ones get a part of their own
const MAX_CHANGES = 1_000; // pieces that differ, of one comparison
const IMAGE_RE = /(!\[[^\]\n]*\]\()(data:image\/[^)\s]+)/g;
const TOKEN_RE = /sketchizi-shared-image:([a-z0-9]+)/g, HAS_TOKEN_RE = /sketchizi-shared-image:/;

const isItems = (value) => Array.isArray(value) && value.every((item) => item && typeof item === "object" && typeof item.id === "string");
const stable = (value) => (Array.isArray(value) ? `[${value.map(stable).join()}]`
  : value && typeof value === "object" ? `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join()}}`
    : JSON.stringify(value) ?? "null");
const split = (item, keys) => {
  const rest = {}, part = {};
  for (const [key, value] of Object.entries(item)) (keys.includes(key) ? part : rest)[key] = value;
  return [rest, part];
};
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (byte) => (byte % 36).toString(36)).join("");
const randomNonce = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
const toBase64 = (bytes) => { let out = ""; for (let at = 0; at < bytes.length; at += 8192) out += String.fromCharCode(...bytes.subarray(at, at + 8192)); return btoa(out); };
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
function hash(value) {
  let first = 2166136261, second = 5381;
  for (let index = 0; index < value.length; index += 1) { const code = value.charCodeAt(index); first = Math.imul(first ^ code, 16777619); second = Math.imul(second, 33) ^ code; }
  return (first >>> 0).toString(36) + (second >>> 0).toString(36) + value.length.toString(36);
}

/* ------------------------------------------------------------------ text */

/** What was typed, as the smallest replacement: `{ at, remove, insert }`, or null. Never cuts an emoji in half. */
export function splice(from, to, offset = 0) {
  if (from === to) return null;
  const half = (text, at) => at > 0 && at < text.length && /[\uD800-\uDBFF]/.test(text[at - 1]) && /[\uDC00-\uDFFF]/.test(text[at]);
  let start = 0;
  const most = Math.min(from.length, to.length);
  while (start < most && from[start] === to[start]) start += 1;
  if (half(from, start) || half(to, start)) start -= 1;
  let end = 0;
  while (end < most - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end += 1;
  if (half(from, from.length - end) || half(to, to.length - end)) end -= 1;
  return { at: offset + start, remove: from.length - end - start, insert: to.slice(start, to.length - end) };
}

/**
 * `a` against `b`, both cut in pieces: what is different, as smallest replacements from the first place to the last. After
 * Myers: the work grows with how much changed, not with how long the text is. Null when too much changed.
 */
function compare(a, b, offset) {
  const most = Math.min(a.length + b.length, MAX_CHANGES), far = new Int32Array(2 * most + 3), steps = [];
  let found = -1;
  for (let d = 0; d <= most && found < 0; d += 1) {
    steps.push(far.slice(most + 1 - d - 1, most + 1 + d + 2)); // where each diagonal was before this step
    for (let k = -d; k <= d; k += 2) {
      const at = most + 1 + k;
      let x = k === -d || (k !== d && far[at - 1] < far[at + 1]) ? far[at + 1] : far[at - 1] + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x += 1;
      far[at] = x;
      if (x >= a.length && x - k >= b.length) { found = d; break; }
    }
  }
  if (found < 0) return null;
  const gone = new Uint8Array(a.length), added = new Uint8Array(b.length);
  for (let d = found, x = a.length, y = b.length; d > 0; d -= 1) {
    const before = (k) => steps[d][k + d + 1], k = x - y;
    const down = k === -d || (k !== d && before(k - 1) < before(k + 1)), from = before(down ? k + 1 : k - 1);
    if (down) added[from - k - 1] = 1; else gone[from] = 1;
    x = from;
    y = from - (down ? k + 1 : k - 1);
  }
  const out = [];
  for (let i = 0, j = 0, at = offset; i < a.length || j < b.length;) {
    let was = "", is = "";
    while (gone[i] || added[j]) if (gone[i]) { was += a[i]; i += 1; } else { is += b[j]; j += 1; }
    if (was || is) { out.push({ at, was, is }); at += was.length; continue; }
    at += a[i].length;
    i += 1; j += 1;
  }
  return out;
}

const LEVELS = [(text) => text.split(/(?<=\n)/), (text) => text.match(/\s+|[\p{L}\p{N}]+|[^]/gu) || [], (text) => Array.from(text)];

/**
 * The same for changes in several places, from the last place to the first: first by line, then by word, then by letter.
 * What did not change must not be taken out and put back: if two people did that at the same time it would be there twice.
 */
export function splices(from, to) {
  let changes = [{ at: 0, was: from, is: to }];
  for (const cut of LEVELS) {
    changes = changes.flatMap(({ at, was, is }) => {
      const change = splice(was, is, at);
      if (!change) return [];
      const gone = was.slice(change.at - at, change.at - at + change.remove), a = cut(gone), b = cut(change.insert);
      return (a.length && b.length && compare(a, b, change.at)) || [{ at: change.at, was: gone, is: change.insert }];
    });
  }
  return changes.map(({ at, was, is }) => splice(was, is, at)).filter(Boolean).reverse();
}

function edit(doc, to) {
  const text = doc.getText("text");
  const changes = splices(text.toString(), to);
  if (changes.length) doc.transact(() => { for (const { at, remove, insert } of changes) { if (remove) text.delete(at, remove); if (insert) text.insert(at, insert); } });
  return changes.length > 0;
}

/** Two versions of one text put together; what either side wrote is kept. */
export function mergeTexts(base, mine, theirs) {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;
  const docs = [mine, theirs].map((to, index) => {
    const doc = new Y.Doc();
    doc.clientID = 1;
    doc.getText("text").insert(0, base);
    doc.clientID = index + 2;
    edit(doc, to);
    return doc;
  });
  Y.applyUpdate(docs[0], Y.encodeStateAsUpdate(docs[1]));
  return docs[0].getText("text").toString();
}

/* ------------------------------------------------------------------ cards, lines, machines, cables */

/** Everything on a board or in a network, one entry for each thing. */
function readParts(content) {
  const parts = new Map();
  for (const [name, value] of Object.entries(content || {})) {
    if (PERSONAL.has(name) || value === undefined) continue;
    if (!isItems(value)) { if (!Array.isArray(value)) parts.set(`~${name}`, value); continue; }
    for (const item of value) {
      const key = `${name}:${item.id}`;
      if (name === "mindMaps" && isItems(item.nodes)) {
        const { nodes, ...map } = item;
        const [rest, place] = split(map, PLACE);
        parts.set(key, { ...rest, order: nodes.map((node) => node.id) });
        if (Object.keys(place).length) parts.set(`${key}@`, place);
        for (const node of nodes) parts.set(`${key}/${node.id}`, node);
        continue;
      }
      const [rest, place] = split(item, PLACE);
      parts.set(key, rest);
      if (Object.keys(place).length) parts.set(`${key}@`, place);
    }
  }
  return parts;
}

const signPart = (key, value) => {
  const { updatedAt: _time, ...rest } = value && typeof value === "object" && !Array.isArray(value) ? value : { value };
  if (key.endsWith("@")) for (const measured of MEASURED[key.slice(0, key.indexOf(":"))] || []) delete rest[measured];
  return stable(rest);
};

/** Cables and lines with an end that is gone, a second cable in one socket: the same ones go for everybody. */
function dropLoose(content) {
  const out = { ...content };
  const known = (list) => new Set((list || []).map((item) => item.id));
  const keep = (name, test) => {
    if (!Array.isArray(out[name])) return;
    const good = new Set([...out[name]].sort((a, b) => (a.id < b.id ? -1 : 1)).filter(test));
    if (good.size !== out[name].length) out[name] = out[name].filter((item) => good.has(item));
  };
  if (out.devices) {
    const devices = known(out.devices), used = new Set();
    keep("links", ({ a, b }) => {
      const ends = [a, b].map((end) => `${end?.device} ${end?.port}`);
      if (!devices.has(a?.device) || !devices.has(b?.device) || ends.some((end) => used.has(end))) return false;
      ends.forEach((end) => used.add(end));
      return true;
    });
  }
  if (out.cards) {
    const cards = known(out.cards), clusters = known(out.clusters);
    keep("edges", (edge) => cards.has(edge.sourceId) && cards.has(edge.targetId));
    if (out.cards.some((card) => card.clusterId && !clusters.has(card.clusterId))) out.cards = out.cards.map((card) => (card.clusterId && !clusters.has(card.clusterId) ? { ...card, clusterId: null } : card));
  }
  return out;
}

function placeNodes(map, nodes) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const hangs = (node, seen = new Set()) => node.parentId === null || (!seen.has(node.id) && byId.has(node.parentId) && hangs(byId.get(node.parentId), seen.add(node.id)));
  const { order = [], ...rest } = map;
  const listed = order.map((id) => byId.get(id)).filter(Boolean), inOrder = new Set(listed);
  return { ...rest, nodes: [...listed, ...nodes.filter((node) => !inOrder.has(node))].filter((node) => hangs(node)) };
}

/** `content` with every part that changed; `changes` maps a part to its value, or to undefined when it is gone. */
function writeParts(content, changes) {
  const lists = new Map(), next = { ...content };
  for (const [key, value] of changes) {
    if (key.startsWith("~")) { if (value === undefined) delete next[key.slice(1)]; else next[key.slice(1)] = value; continue; }
    const name = key.slice(0, key.indexOf(":"));
    if (!lists.has(name)) lists.set(name, new Map());
    lists.get(name).set(key.slice(name.length + 1), value);
  }
  for (const [name, parts] of lists) {
    const items = new Map((Array.isArray(content?.[name]) ? content[name] : []).map((item) => [item.id, item]));
    const touched = new Map(); // of mind maps: their nodes
    const waiting = []; // where something is, and the parts of a map, go on after the thing itself
    for (const [part, value] of parts) {
      if (part.endsWith("@") || (name === "mindMaps" && part.includes("/"))) { waiting.push([part, value]); continue; }
      if (value === undefined) { items.delete(part); continue; }
      const was = items.get(part), place = was ? split(was, PLACE)[1] : {};
      items.set(part, name === "mindMaps" ? { ...value, ...place, nodes: was?.nodes || [] } : { ...value, ...place });
      if (name === "mindMaps") touched.set(part, new Map((was?.nodes || []).map((node) => [node.id, node])));
    }
    for (const [part, value] of waiting) {
      if (part.endsWith("@")) {
        const id = part.slice(0, -1), item = items.get(id);
        if (!item || value === undefined) continue;
        const known = (Array.isArray(content?.[name]) ? content[name] : []).find((other) => other.id === id);
        const own = known ? Object.fromEntries((MEASURED[name] || []).filter((key) => known[key] !== undefined).map((key) => [key, known[key]])) : {};
        items.set(id, { ...split(item, PLACE)[0], ...value, ...own });
        continue;
      }
      const [, mapId, nodeId] = NODES.exec(`${name}:${part}`), map = items.get(mapId);
      if (!map) continue;
      if (!touched.has(mapId)) touched.set(mapId, new Map(map.nodes.map((node) => [node.id, node])));
      if (value === undefined) touched.get(mapId).delete(nodeId); else touched.get(mapId).set(nodeId, value);
    }
    for (const [mapId, nodes] of touched) {
      const map = items.get(mapId);
      if (map) items.set(mapId, placeNodes({ order: map.nodes.map((node) => node.id), ...map }, [...nodes.values()]));
    }
    next[name] = [...items.values()];
  }
  return dropLoose(next);
}

/* ------------------------------------------------------------------ the page */

export class PageRoom {
  /** `content` starts a new room with it; `elements` goes on in a room this page was in before; neither: wait for the room. */
  constructor(kind, { content = null, elements = null, view = null } = {}) {
    this.kind = kind;
    this.isText = kind === "markdown";
    this.parts = new Map(); // key -> the element as the room has it, or will have it
    this.signs = new Map(); // key -> what it says, to see a change
    this.images = new Map(); // token -> data: address
    this.doc = new Y.Doc();
    this.shown = null; // the text the open editor has; null before it has any
    this.mine = { id: randomId(), part: 0, since: Y.encodeStateVector(this.doc) };
    this.ready = false; // whether the content is the room's
    if (content) { this.seed(content, view); } else if (elements?.length) { this.receive(elements); }
  }

  seed(content, view = null) {
    this.ready = true;
    this.put(PAGE_MARK_ID, { kind: this.kind, ...(view ? { view } : {}) });
    if (this.isText) this.shown = "";
    this.read(content);
    this.nextTextPart();
  }

  put(id, value, isDeleted = false) {
    const known = this.parts.get(id);
    this.parts.set(id, { id, type: PAGE_PART_TYPE, version: (known?.version || 0) + 1, versionNonce: randomNonce(), isDeleted, value });
  }

  nextTextPart() {
    this.mine = { ...this.mine, part: this.mine.part + 1, since: Y.encodeStateVector(this.doc) };
  }

  /** Takes over what the person changed. True when there is something to send. */
  read(content) {
    if (!this.ready || !content) return false;
    let changed = false;
    if (this.isText) {
      const now = this.withoutImages(content.text), ours = this.text();
      if (this.shown !== null && now !== this.shown) {
        const next = this.shown === ours ? now : mergeTexts(this.shown, now, ours);
        if (edit(this.doc, next)) {
          changed = true;
          const update = toBase64(Y.encodeStateAsUpdate(this.doc, this.mine.since));
          this.put(`text:${this.mine.id}:${this.mine.part}`, update);
          if (update.length > NEW_TEXT_PART) this.nextTextPart();
        }
      }
      this.shown = now;
      return changed;
    }
    const parts = readParts(content);
    for (const [key, value] of parts) {
      const sign = signPart(key, value);
      if (this.signs.get(key) === sign) continue;
      this.signs.set(key, sign);
      this.put(key, value);
      changed = true;
    }
    for (const key of [...this.signs.keys()]) if (!parts.has(key)) { this.signs.delete(key); this.put(key, null, true); changed = true; }
    return changed;
  }

  /** What came from the room. Returns the parts that are new here; `write` puts them in. */
  receive(elements) {
    const changes = new Map();
    let hasText = false;
    for (const element of elements || []) {
      if (!isPagePart(element) || element.id.startsWith("shared-")) continue; // a picture: see receiveFiles
      const known = this.parts.get(element.id);
      // The same rule as the server's and the editor's: the higher version, and between equals the lower nonce.
      if (known && (known.version > element.version || (known.version === element.version && known.versionNonce <= element.versionNonce))) continue;
      this.parts.set(element.id, element);
      this.ready = true;
      if (element.id === PAGE_MARK_ID) continue;
      if (this.isText) {
        if (element.id.startsWith("text:")) { try { Y.applyUpdate(this.doc, fromBase64(element.value)); hasText = true; } catch { /* a broken part must not stop the others */ } }
        continue;
      }
      if (element.isDeleted) this.signs.delete(element.id); else this.signs.set(element.id, signPart(element.id, element.value));
      changes.set(element.id, element.isDeleted ? undefined : element.value);
    }
    if (hasText) changes.set("text", true);
    return changes;
  }

  /** `content` with the changes of `receive` in it. */
  write(content, changes) {
    if (this.isText) return { ...content, text: this.withImages(this.text()) };
    return changes?.size ? writeParts(content, changes) : content;
  }

  /** `content` as the room has it: nothing of it that the room does not know stays. */
  all(content) {
    if (content && this.isCurrent(content)) return content;
    if (this.isText) return this.write(content);
    const bare = { ...content };
    for (const [key, value] of Object.entries(bare)) if (isItems(value)) bare[key] = [];
    const changes = new Map();
    for (const [id, element] of this.parts) if (id !== PAGE_MARK_ID && !element.isDeleted) changes.set(id, element.value);
    const next = writeParts(bare, changes);
    for (const name of Object.keys(MEASURED)) {
      const own = new Map((content?.[name] || []).map((item) => [item.id, item]));
      if (own.size && next[name]) next[name] = next[name].map((item) => (own.has(item.id) ? { ...item, ...Object.fromEntries(MEASURED[name].map((key) => [key, own.get(item.id)[key]])) } : item));
    }
    return next;
  }

  /** Whether `content` says what the room says; then it can stay as it is. */
  isCurrent(content) {
    if (this.isText) return this.withoutImages(content?.text) === this.text() && !HAS_TOKEN_RE.test(String(content?.text ?? ""));
    const parts = readParts(content);
    return parts.size === this.signs.size && [...parts].every(([key, value]) => this.signs.get(key) === signPart(key, value));
  }

  /** The editor has this text now. It may write a page a little differently than it came. */
  noteShown(content) { if (this.isText) this.shown = this.withoutImages(content?.text); }

  mergeTexts(base, mine, theirs) { return mergeTexts(base, mine, theirs); }
  text() { return this.doc.getText("text").toString(); }
  get view() { return this.parts.get(PAGE_MARK_ID)?.value?.view || null; }

  /* Pictures in a page are long addresses. They go through the room once, as files. */
  withoutImages(text) {
    return String(text ?? "").replace(IMAGE_RE, (_, head, url) => {
      const token = hash(url);
      if (!this.images.has(token)) this.images.set(token, url);
      return `${head}sketchizi-shared-image:${token}`;
    });
  }
  withImages(text) { return text.replace(TOKEN_RE, (match, token) => this.images.get(token) ?? match); }
  /** True when a picture came that the page was waiting for. */
  receiveFiles(files) {
    let isNew = false;
    for (const file of Object.values(files || {})) {
      const token = String(file?.id || "").match(/^shared-(.+)$/)?.[1];
      if (token && /^data:image\//.test(file.dataURL || "") && !this.images.has(token)) { this.images.set(token, file.dataURL); isNew = true; }
    }
    return isNew;
  }

  /** The page as the room carries it. */
  scene() {
    const elements = [...this.parts.values()], files = {};
    if (this.isText) {
      const text = this.text();
      for (const [token, dataURL] of this.images) {
        if (!text.includes(token)) continue;
        const id = `shared-${token}`;
        files[id] = { id, mimeType: dataURL.slice(5, dataURL.search(/[;,]/)) || "image/png", dataURL, created: 1 };
        elements.push({ id, type: PAGE_PART_TYPE, version: 1, versionNonce: 1, isDeleted: false, value: null, fileId: id }); // so that whoever joins later gets the file
      }
    }
    return { elements, files };
  }
}
