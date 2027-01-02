// Dividing a big canvas into small pictures for a Notion page. Pure geometry, no browser parts: runs in Node tests.
//
// A "cut" is a rectangle of the canvas: { id, x, y, w, h }. Their order in the list is the order of the pictures.

const PAGE_WIDTH = 708; // how wide Notion shows a picture on a page
const READABLE = 12; // the words of a small picture should come out at least this tall there
const TOO_SMALL = 8; // below this, one picture of the whole canvas is not readable any more
const MARGIN = 30;
const HEAD = 75; // above the drawing, so a number has a place of its own
const MIN_GAP = 12;
export const MIN_CUT = 60;
export const MAX_CUTS = 40; // the server takes up to 60 pictures a page; the map and other things need room too

const live = (elements) => (elements || []).filter((e) => e && !e.isDeleted && Number.isFinite(e.x) && Number.isFinite(e.y));
const isLine = (e) => e.type === "arrow" || e.type === "line";
const isFrame = (e) => e.type === "frame" || e.type === "magicframe";
const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** The box around one element, turned or not. */
export function elementBox(e) {
  let [x1, y1, x2, y2] = [e.x, e.y, e.x + (e.width || 0), e.y + (e.height || 0)];
  if (Array.isArray(e.points) && e.points.length) {
    const xs = e.points.map((p) => e.x + p[0]), ys = e.points.map((p) => e.y + p[1]);
    [x1, y1, x2, y2] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  [x1, x2] = [Math.min(x1, x2), Math.max(x1, x2)];
  [y1, y2] = [Math.min(y1, y2), Math.max(y1, y2)];
  if (e.angle) {
    const [cx, cy, hw, hh] = [(x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2];
    const [cos, sin] = [Math.abs(Math.cos(e.angle)), Math.abs(Math.sin(e.angle))];
    const [w, h] = [hw * cos + hh * sin, hw * sin + hh * cos];
    return { x1: cx - w, y1: cy - h, x2: cx + w, y2: cy + h };
  }
  return { x1, y1, x2, y2 };
}

const union = (boxes) => {
  const all = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (const b of boxes) { all.x1 = Math.min(all.x1, b.x1); all.y1 = Math.min(all.y1, b.y1); all.x2 = Math.max(all.x2, b.x2); all.y2 = Math.max(all.y2, b.y2); }
  return all;
};
const overlap = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
const toBox = (cut) => ({ x1: cut.x, y1: cut.y, x2: cut.x + cut.w, y2: cut.y + cut.h });

/** The things that should stay in one piece: shapes with their words, groups, frames with what is in them. No arrows. */
function pieces(elements) {
  const all = live(elements);
  const byId = new Map(all.map((e) => [e.id, e]));
  const kept = new Map();
  for (const e of all) {
    if (isLine(e)) continue;
    const holder = e.containerId ? byId.get(e.containerId) : null;
    if (holder && isLine(holder)) continue; // the words of an arrow go with the arrow
    const frame = e.frameId && byId.has(e.frameId) ? e.frameId : null;
    const key = frame || e.groupIds?.[e.groupIds.length - 1] || holder?.id || e.id;
    const box = frame && !isFrame(e) ? null : elementBox(e); // a frame hides what sticks out of it
    if (box) kept.set(key, kept.has(key) ? union([kept.get(key), box]) : box);
  }
  // A box drawn around others (an area) may be divided when it is big: what is in it decides where.
  return [...kept.values()];
}

/** The box around the whole drawing, arrows included. Null for an empty canvas. */
export function drawingBox(elements) {
  const all = live(elements);
  return all.length ? union(all.map(elementBox)) : null;
}

/** The usual size of the words, which says how close one has to look. */
function wordSize(elements) {
  const sizes = live(elements).filter((e) => e.type === "text" && e.fontSize > 0).map((e) => e.fontSize).sort((a, b) => a - b);
  return sizes.length ? sizes[Math.floor((sizes.length - 1) / 2)] : 20;
}

/** True when the words of one picture of everything would be too small to read in Notion. */
export function isBigCanvas(elements) {
  const box = drawingBox(elements);
  if (!box) return false;
  const words = wordSize(elements);
  return words * PAGE_WIDTH / (box.x2 - box.x1) < TOO_SMALL || (box.y2 - box.y1) > words * 250;
}

/** Empty strips between `boxes` along one axis, inside `region`: [{ at, size }]. */
function gaps(boxes, from, to) {
  const spans = boxes.map((b) => [b[from], b[to]]).sort((a, b) => a[0] - b[0]);
  const found = [];
  let end = spans[0][1];
  for (const [start, stop] of spans.slice(1)) {
    if (start - end >= MIN_GAP) found.push({ at: (start + end) / 2, size: start - end });
    end = Math.max(end, stop);
  }
  return found;
}

/**
 * The best place to divide `region` in two: { axis, at } or null when it holds a single thing. A wide strip near the middle
 * is best, but not one that many arrows run through: things joined by arrows belong together.
 */
function divideAt(region, boxes, lines, target) {
  if (boxes.length < 2) return null;
  const width = region.x2 - region.x1, height = region.y2 - region.y1;
  const options = [];
  const crossing = (from, to, at) => lines.filter((b) => b[from] < at && b[to] > at && overlap(b, region)).length;
  for (const [axis, from, to, size, limit] of [["y", "y1", "y2", height, target.h], ["x", "x1", "x2", width, target.w]]) {
    const need = size / limit;
    for (const gap of gaps(boxes, from, to)) {
      const side = Math.min(gap.at - region[from], region[to] - gap.at) / size; // 0 at the edge, 0.5 in the middle
      options.push({ axis, at: gap.at, score: gap.size * (0.3 + side) * Math.max(0.2, need) * (axis === "y" ? 1.15 : 1) / (1 + crossing(from, to, gap.at) / 2) });
    }
  }
  if (options.length) return options.reduce((best, one) => (one.score > best.score ? one : best));
  // No clear strip: go through as few things as possible, near the middle of the longer side.
  const axis = width / target.w >= height / target.h ? "x" : "y";
  const [from, to] = [`${axis}1`, `${axis}2`];
  const size = region[to] - region[from];
  let best = null;
  for (let step = 0; step <= 40; step += 1) {
    const at = region[from] + size * (0.25 + step / 80);
    const hit = boxes.filter((b) => b[from] < at && b[to] > at).length;
    const score = hit + Math.abs(0.5 - (0.25 + step / 80)) * 2;
    const both = boxes.some((b) => (b[from] + b[to]) / 2 < at) && boxes.some((b) => (b[from] + b[to]) / 2 >= at);
    if (both && (!best || score < best.score)) best = { axis, at, score };
  }
  return best;
}

/** Row by row, each from left to right. A part is in the row of the one before when it lies beside it for more than half its height. */
function readingOrder(regions) {
  const left = [...regions].sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1);
  const ordered = [];
  while (left.length) {
    const top = left[0];
    const row = left.filter((r) => Math.min(r.y2, top.y2) - Math.max(r.y1, top.y1) > Math.min(r.y2 - r.y1, top.y2 - top.y1) / 2);
    ordered.push(...row.sort((a, b) => a.x1 - b.x1));
    for (const one of row) left.splice(left.indexOf(one), 1);
  }
  return ordered;
}

/**
 * Divides the drawing by itself: through the empty strips between things, until each part is small enough to read, or into
 * `count` parts. Parts come in reading order: a row from left to right, then the next row.
 */
export function autoCuts(elements, { count = 0 } = {}) {
  const all = live(elements);
  const whole = drawingBox(all);
  if (!whole) return [];
  const boxes = pieces(all);
  const every = all.map(elementBox);
  const lines = all.filter(isLine).map(elementBox).map((b) => ({ x1: b.x1, y1: b.y1, x2: Math.max(b.x2, b.x1 + 1), y2: Math.max(b.y2, b.y1 + 1) }));
  const width = wordSize(all) * PAGE_WIDTH / READABLE;
  const target = { w: width, h: width * 0.9 };
  const region = { x1: whole.x1 - MARGIN, y1: whole.y1 - HEAD, x2: whole.x2 + MARGIN, y2: whole.y2 + MARGIN };
  const inside = (r, list) => list.filter((b) => (b.x1 + b.x2) / 2 >= r.x1 && (b.x1 + b.x2) / 2 < r.x2 && (b.y1 + b.y2) / 2 >= r.y1 && (b.y1 + b.y2) / 2 < r.y2);
  const excess = (r) => Math.max((r.x2 - r.x1) / target.w, (r.y2 - r.y1) / target.h);
  const limit = count ? clamp(Math.round(count), 1, MAX_CUTS) : MAX_CUTS;
  let parts = [{ region, boxes, done: false }];
  while (parts.length < limit) {
    const next = parts.filter((p) => !p.done && (count || excess(p.region) > 1.15)).sort((a, b) => excess(b.region) - excess(a.region))[0];
    if (!next) break;
    const cut = divideAt(next.region, next.boxes, lines, target);
    if (!cut) { next.done = true; continue; }
    const first = { ...next.region, [`${cut.axis}2`]: cut.at }, second = { ...next.region, [`${cut.axis}1`]: cut.at };
    parts = parts.flatMap((p) => (p === next ? [first, second].map((r) => ({ region: r, boxes: inside(r, next.boxes), done: false })) : [p]));
  }
  return readingOrder(parts.map((p) => p.region)).map((r, index) => {
    // Without the empty margin, but with every arrow that runs through.
    const seen = every.filter((b) => b.x1 <= r.x2 && r.x1 <= b.x2 && b.y1 <= r.y2 && r.y1 <= b.y2);
    const tight = seen.length ? union(seen) : r;
    const x1 = Math.max(r.x1, tight.x1 - MARGIN), y1 = Math.max(r.y1, tight.y1 - HEAD);
    const x2 = Math.min(r.x2, tight.x2 + MARGIN), y2 = Math.min(r.y2, tight.y2 + MARGIN);
    return { id: `auto-${index + 1}`, x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
  });
}

/** A name for every cut: the title of a frame in it, else its heading (the biggest words, the highest first), else "Part 2". */
export function cutNames(cuts, elements) {
  const all = live(elements);
  const usual = wordSize(all);
  const inside = (cut, e) => { const b = elementBox(e); const x = (b.x1 + b.x2) / 2, y = (b.y1 + b.y2) / 2; return x >= cut.x && x <= cut.x + cut.w && y >= cut.y && y <= cut.y + cut.h; };
  const names = cuts.map((cut, index) => {
    const frame = all.find((e) => isFrame(e) && oneLine(e.name) && inside(cut, e));
    if (frame) return oneLine(frame.name).slice(0, 60);
    const words = all.filter((e) => e.type === "text" && oneLine(e.text) && !(e.containerId && all.some((o) => o.id === e.containerId && isLine(o))) && inside(cut, e));
    const heading = words.filter((e) => e.fontSize > usual * 1.15).sort((a, b) => b.fontSize - a.fontSize || a.y - b.y)[0]
      || words.filter((e) => !e.containerId).sort((a, b) => a.y - b.y)[0];
    return heading ? oneLine(heading.text).slice(0, 60) : `Part ${index + 1}`;
  });
  return names;
}

/** How many things of the drawing are in no cut at all, so in no picture. */
export function outsideCuts(cuts, elements) {
  const boxes = cuts.map(toBox);
  return pieces(elements).filter((b) => !boxes.some((c) => overlap(c, { x1: b.x1, y1: b.y1, x2: Math.max(b.x2, b.x1 + 1), y2: Math.max(b.y2, b.y1 + 1) }))).length;
}

/** The part of the canvas the map shows: everything drawn and every cut. */
export function mapArea(cuts, elements) {
  const box = union([...cuts.map(toBox), ...live(elements).map(elementBox)]);
  return { x: box.x1 - 10, y: box.y1 - 10, w: box.x2 - box.x1 + 20, h: box.y2 - box.y1 + 20 };
}

/** The list with the cut at `from` moved to place `to`; the others keep their order. */
export function moveCut(cuts, from, to) {
  const next = [...cuts];
  const [moved] = next.splice(from, 1);
  next.splice(clamp(to, 0, next.length), 0, moved);
  return next;
}

const holds = (a, b) => a.x1 <= b.x1 + 1 && a.y1 <= b.y1 + 1 && a.x2 >= b.x2 - 1 && a.y2 >= b.y2 - 1;

/** `cut` without the side that `over` lies on, when everything still wanted in it is on the other side; else as it is. */
function giveWay(cut, over, wanted) {
  const c = toBox(cut);
  if (!overlap(c, over)) return cut;
  const sides = [
    wanted.every((b) => b.y1 >= over.y2) && { ...c, y1: over.y2 }, wanted.every((b) => b.y2 <= over.y1) && { ...c, y2: over.y1 },
    wanted.every((b) => b.x1 >= over.x2) && { ...c, x1: over.x2 }, wanted.every((b) => b.x2 <= over.x1) && { ...c, x2: over.x1 },
  ].filter((b) => b && b.x2 - b.x1 >= MIN_CUT && b.y2 - b.y1 >= MIN_CUT);
  if (!sides.length) return cut;
  const size = (b) => (b.x2 - b.x1) * (b.y2 - b.y1);
  const best = sides.reduce((a, b) => (size(b) > size(a) ? b : a));
  return { ...cut, x: best.x1, y: best.y1, w: best.x2 - best.x1, h: best.y2 - best.y1 };
}

/**
 * The cuts that count, after some were changed by hand (`at`: the higher, the later). What a later one covers belongs to it: a cut
 * with nothing left of its own goes, one with something left gives way. Nothing is lost: pull the later one back and they return.
 */
export function settleCuts(cuts, elements) {
  const things = pieces(elements);
  const at = (cut) => cut.at || 0;
  const settled = new Map();
  for (const cut of [...cuts].sort((a, b) => at(b) - at(a))) {
    const later = [...settled.values()].filter((other) => at(other) > at(cut)).map(toBox);
    const own = toBox(cut);
    if (later.some((over) => holds(over, own))) continue;
    const seen = things.filter((b) => overlap(b, own)).map((b) => ({ x1: Math.max(b.x1, own.x1), y1: Math.max(b.y1, own.y1), x2: Math.min(b.x2, own.x2), y2: Math.min(b.y2, own.y2) }));
    const wanted = seen.filter((b) => !later.some((over) => holds(over, b)));
    if (seen.length && !wanted.length) continue;
    settled.set(cut.id, wanted.length ? later.reduce((rest, over) => giveWay(rest, over, wanted), cut) : cut);
  }
  return cuts.filter((cut) => settled.has(cut.id)).map((cut) => settled.get(cut.id));
}

/** `cut` in the list as the one changed last. */
export function touchCut(cuts, cut) {
  const touched = { ...cut, at: Math.max(0, ...cuts.map((c) => c.at || 0)) + 1 };
  return cuts.some((c) => c.id === cut.id) ? cuts.map((c) => (c.id === cut.id ? touched : c)) : [...cuts, touched];
}

/** The whole list in the order of `shown`; the covered ones stay behind the one they came after. */
export function orderCuts(cuts, shown) {
  const next = shown.map((one) => cuts.find((c) => c.id === one.id));
  cuts.forEach((cut, i) => { if (!next.includes(cut)) next.splice(i ? next.indexOf(cuts[i - 1]) + 1 : 0, 0, cut); });
  return next;
}

/** A cut with one or two sides pulled: `handle` is made of n, s, e, w; "" moves the whole. Never thinner than MIN_CUT. */
export function dragCut(cut, handle, dx, dy) {
  if (!handle) return { ...cut, x: cut.x + dx, y: cut.y + dy };
  let { x, y, w, h } = cut;
  if (handle.includes("w")) { const d = Math.min(dx, w - MIN_CUT); x += d; w -= d; }
  if (handle.includes("e")) w = Math.max(MIN_CUT, w + dx);
  if (handle.includes("n")) { const d = Math.min(dy, h - MIN_CUT); y += d; h -= d; }
  if (handle.includes("s")) h = Math.max(MIN_CUT, h + dy);
  return { ...cut, x, y, w, h };
}

/* ------------------------------------------------------------------ remembered for the next save (this browser) */

const KEY = "sketchizi.notion.cuts";
const storage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const readAll = () => { try { const list = JSON.parse(storage()?.getItem(KEY) || "[]"); return Array.isArray(list) ? list.filter((one) => one && typeof one.id === "string") : []; } catch { return []; } };
const validCut = (c) => c && [c.x, c.y, c.w, c.h].every(Number.isFinite) && c.w > 0 && c.h > 0;

/** `{ small, cuts }` of the last save of this document: whether it went out in small pictures, and the cuts when a person set them. */
export function loadCuts(documentId) {
  const found = readAll().find((one) => one.id === documentId);
  if (!found) return null;
  const cuts = Array.isArray(found.cuts) ? found.cuts.filter(validCut).slice(0, MAX_CUTS).map((c, i) => ({ id: `kept-${i + 1}`, x: c.x, y: c.y, w: c.w, h: c.h })) : [];
  return { small: Boolean(found.small), cuts: cuts.length ? cuts : null };
}

export function saveCuts(documentId, { small, cuts = null }) {
  if (!documentId) return;
  const kept = cuts ? cuts.map(({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })) : null;
  try { storage()?.setItem(KEY, JSON.stringify([{ id: documentId, small, cuts: kept }, ...readAll().filter((one) => one.id !== documentId)].slice(0, 100))); } catch { /* full or blocked: it divides by itself again */ }
}
