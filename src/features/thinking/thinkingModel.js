// Thinking Board: pure data model. No React, no DOM, so it runs in Node tests.
//
// A board is one JSON-safe object that rides on the workspace tab (`tab.thinkingBoard`), the same way
// Todo items do. Every function below is immutable: it returns a new board (or the same reference when
// nothing changed) so the undo history can keep plain snapshots with structural sharing.

/**
 * @typedef {"note"|"question"|"insight"|"hypothesis"} SemanticType
 * @typedef {{ id: string, type: SemanticType, title: string, body: string, tags: string[], x: number, y: number,
 *   width: number, height: number, color: string|null, clusterId: string|null, unlinked: boolean, createdAt: string, updatedAt: string }} ThinkingCard
 * @typedef {{ id: string, sourceId: string, targetId: string, label: string }} ThinkingEdge
 * @typedef {{ id: string, title: string, color: "slate"|"teal"|"amber"|"indigo", x: number, y: number,
 *   width: number, height: number }} ThinkingCluster
 * @typedef {{ id: string, text: string, createdAt: string }} ScratchpadItem
 * @typedef {import("./mindmap/mindMapModel.ts").MindMap} MindMap  Mind maps ride on the board as `board.mindMaps`.
 */

import { createMindMap, findMapContaining, addChild, mindMapBounds, mindMapNodeRects, normalizeMindMaps, starterMapFrame, thoughtToNodeInput } from "./mindmap/mindMapModel.ts";
import { mindMapsToMarkdown } from "./mindmap/mindMapMarkdown.ts";
import { normalizeStrokes, normalizeTexts, sketchRects } from "./sketchLayer.js";

export const SCHEMA_VERSION = 1;

// `height` on a card is the last measured DOM height (the view reports it), so connector anchors and
// collision checks follow auto-sized cards. This is the fallback before the first measurement.
export const DEFAULT_CARD_WIDTH = 260;
export const DEFAULT_CARD_HEIGHT = 112;
export const MIN_CARD_WIDTH = 240;
export const MAX_CARD_WIDTH = 280;
export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2;
export const CARD_GAP = 28;
export const MIN_CLUSTER_WIDTH = 200;
export const MIN_CLUSTER_HEIGHT = 140;
export const HISTORY_LIMIT = 100;

// Hypothesis is violet, not sky: sky/emerald/teal sit in the same band on a dark canvas and the mode accent
// (teal) is chrome only.
export const SEMANTIC_TYPES = Object.freeze({
  note: { id: "note", label: "Note", color: "#64748B", hint: "Raw context and observations" },
  question: { id: "question", label: "Question", color: "#F59E0B", hint: "Open unknowns and blockers" },
  insight: { id: "insight", label: "Insight", color: "#10B981", hint: "Validated truths and conclusions" },
  hypothesis: { id: "hypothesis", label: "Hypothesis", color: "#A78BFA", hint: "Proposed solutions and experiments" },
});
export const SEMANTIC_TYPE_IDS = Object.freeze(Object.keys(SEMANTIC_TYPES));

export const CLUSTER_COLORS = Object.freeze({
  slate: "#94A3B8",
  teal: "#2DD4BF",
  amber: "#F59E0B",
  indigo: "#818CF8",
});
export const CLUSTER_COLOR_IDS = Object.freeze(Object.keys(CLUSTER_COLORS));

export const EDGE_LABEL_PRESETS = Object.freeze(["leads to", "solves", "contradicts", "depends on", "supports"]);

export const TEMPLATES = Object.freeze([
  { id: "first-principles", label: "First-Principles", description: "Core problem, hidden assumptions, fundamental truths, new solution" },
  { id: "blank", label: "Blank canvas", description: "Start with nothing" },
]);

// ---------------------------------------------------------------------------------------------------------
// ids, time, small helpers

let idCounter = 0;
export function makeId(prefix = "tb", now = Date.now(), random = Math.random) {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}_${now.toString(36)}${idCounter.toString(36)}${Math.floor(random() * 36 ** 3).toString(36).padStart(3, "0")}`;
}

const isoNow = (now) => new Date(now).toISOString();
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");

/** "#abc", "ABCDEF" or "#AABBCC" become "#aabbcc"; anything else is null. Used for per-card custom colours. */
export function normalizeHexColor(value) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? "").trim());
  if (!match) return null;
  const hex = match[1].length === 3 ? [...match[1]].map((ch) => ch + ch).join("") : match[1];
  return `#${hex.toLowerCase()}`;
}

export function normalizeTag(raw) {
  return String(raw ?? "").trim().replace(/^#+/, "").toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 32);
}

// ---------------------------------------------------------------------------------------------------------
// board construction and defensive normalization (the manifest can hold anything an older build wrote)

export function createBoard({ title = "Untitled board", now = Date.now() } = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: makeId("board", now),
    title,
    cards: [],
    edges: [],
    clusters: [],
    scratchpad: [],
    mindMaps: [],
    strokes: [],
    texts: [],
    viewport: { panX: 0, panY: 0, zoom: 1 },
    createdAt: isoNow(now),
    updatedAt: isoNow(now),
  };
}

function normalizeCard(raw, now) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    type: SEMANTIC_TYPE_IDS.includes(raw.type) ? raw.type : "note",
    title: text(raw.title, 200),
    body: text(raw.body, 8000),
    ...(typeof raw.hint === "string" && raw.hint ? { hint: text(raw.hint, 200) } : {}),
    tags: Array.isArray(raw.tags) ? [...new Set(raw.tags.map(normalizeTag).filter(Boolean))].slice(0, 12) : [],
    x: finite(raw.x, 0),
    y: finite(raw.y, 0),
    width: clamp(finite(raw.width, DEFAULT_CARD_WIDTH), MIN_CARD_WIDTH, MAX_CARD_WIDTH),
    height: Math.max(48, finite(raw.height, DEFAULT_CARD_HEIGHT)),
    color: normalizeHexColor(raw.color),
    clusterId: typeof raw.clusterId === "string" ? raw.clusterId : null,
    unlinked: raw.unlinked === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : isoNow(now),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : isoNow(now),
  };
}

/** Repairs a stored board: unknown fields dropped, dangling edges/cluster links removed, ids de-duplicated. */
export function normalizeBoard(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object") return createBoard({ now });
  const seen = new Set();
  const cards = (Array.isArray(raw.cards) ? raw.cards : []).map((card) => normalizeCard(card, now))
    .filter((card) => card && !seen.has(card.id) && seen.add(card.id));
  const clusterSeen = new Set();
  const clusters = (Array.isArray(raw.clusters) ? raw.clusters : []).filter((c) => c && typeof c.id === "string" && !clusterSeen.has(c.id) && clusterSeen.add(c.id)).map((c) => ({
    id: c.id,
    title: text(c.title, 120),
    color: CLUSTER_COLOR_IDS.includes(c.color) ? c.color : "slate",
    x: finite(c.x, 0),
    y: finite(c.y, 0),
    width: Math.max(MIN_CLUSTER_WIDTH, finite(c.width, 420)),
    height: Math.max(MIN_CLUSTER_HEIGHT, finite(c.height, 300)),
  }));
  const cardIds = new Set(cards.map((card) => card.id));
  const edgeSeen = new Set();
  const edges = (Array.isArray(raw.edges) ? raw.edges : []).filter((e) => e && cardIds.has(e.sourceId) && cardIds.has(e.targetId)
    && e.sourceId !== e.targetId && typeof e.id === "string" && !edgeSeen.has(e.id) && edgeSeen.add(e.id))
    .map((e) => ({ id: e.id, sourceId: e.sourceId, targetId: e.targetId, label: text(e.label, 40) }));
  const scratchpad = (Array.isArray(raw.scratchpad) ? raw.scratchpad : []).filter((i) => i && typeof i.id === "string" && typeof i.text === "string")
    .map((i) => ({ id: i.id, text: text(i.text, 500), createdAt: typeof i.createdAt === "string" ? i.createdAt : isoNow(now), ...(SEMANTIC_TYPES[i.type] ? { type: i.type } : {}) }));
  const clusterIds = new Set(clusters.map((c) => c.id));
  const viewport = raw.viewport && typeof raw.viewport === "object" ? raw.viewport : {};
  return {
    schemaVersion: SCHEMA_VERSION,
    id: typeof raw.id === "string" ? raw.id : makeId("board", now),
    title: text(raw.title, 120) || "Untitled board",
    cards: cards.map((card) => (card.clusterId && !clusterIds.has(card.clusterId) ? { ...card, clusterId: null } : card)),
    edges,
    clusters,
    scratchpad,
    mindMaps: normalizeMindMaps(raw.mindMaps),
    strokes: normalizeStrokes(raw.strokes, now),
    texts: normalizeTexts(raw.texts, now),
    viewport: { panX: finite(viewport.panX, 0), panY: finite(viewport.panY, 0), zoom: clamp(finite(viewport.zoom, 1), MIN_ZOOM, MAX_ZOOM) },
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : isoNow(now),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : isoNow(now),
  };
}

const touch = (board, now) => ({ ...board, updatedAt: isoNow(now) });

// ---------------------------------------------------------------------------------------------------------
// viewport math (screen <-> world). The view applies `translate(panX, panY) scale(zoom)` to the world layer.

export function screenToWorld(viewport, sx, sy) {
  return { x: (sx - viewport.panX) / viewport.zoom, y: (sy - viewport.panY) / viewport.zoom };
}

export function worldToScreen(viewport, wx, wy) {
  return { x: wx * viewport.zoom + viewport.panX, y: wy * viewport.zoom + viewport.panY };
}

/** Zooms by `factor` keeping the world point under (cx, cy) fixed on screen. */
export function zoomAt(viewport, factor, cx, cy) {
  const zoom = clamp(viewport.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  if (zoom === viewport.zoom) return viewport;
  const world = screenToWorld(viewport, cx, cy);
  return { zoom, panX: cx - world.x * zoom, panY: cy - world.y * zoom };
}

export function contentBounds(board) {
  const rects = [
    ...board.cards.map((card) => ({ x: card.x, y: card.y, w: card.width, h: card.height })),
    ...board.clusters.map((cluster) => ({ x: cluster.x, y: cluster.y, w: cluster.width, h: cluster.height })),
    ...(board.mindMaps || []).map((map) => { const b = mindMapBounds(map); return { x: b.x, y: b.y, w: b.width, h: b.height }; }),
    ...sketchRects(board),
  ];
  if (!rects.length) return null;
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Viewport that fits all content with padding; an empty board gets the origin centred at 100%. */
export function fitViewport(board, viewWidth, viewHeight, padding = 72) {
  const bounds = contentBounds(board);
  if (!bounds || viewWidth <= 0 || viewHeight <= 0) return { panX: viewWidth / 2, panY: viewHeight / 2, zoom: 1 };
  const zoom = clamp(Math.min((viewWidth - padding * 2) / Math.max(bounds.width, 1), (viewHeight - padding * 2) / Math.max(bounds.height, 1), 1), MIN_ZOOM, MAX_ZOOM);
  return {
    zoom,
    panX: viewWidth / 2 - (bounds.x + bounds.width / 2) * zoom,
    panY: viewHeight / 2 - (bounds.y + bounds.height / 2) * zoom,
  };
}

export function viewportCenter(viewport, viewWidth, viewHeight) {
  return screenToWorld(viewport, viewWidth / 2, viewHeight / 2);
}

// ---------------------------------------------------------------------------------------------------------
// placement: a new card never lands on top of an existing one

const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
const cardRect = (card) => ({ x: card.x, y: card.y, w: card.width, h: card.height });

/**
 * Nearest free top-left for a card of `width` x `height`, starting at (x, y). Searches outward in rings of
 * half-card steps, preferring the original spot, then the closest by distance. Mind maps are kept clear as a whole;
 * `chosen` (the person pointed at this spot) only keeps clear of a map's nodes, so an open place inside a map is fine.
 */
export function findFreeSlot(board, x, y, width = DEFAULT_CARD_WIDTH, height = DEFAULT_CARD_HEIGHT, ignoreIds = [], chosen = false) {
  const ignore = new Set(ignoreIds);
  const others = [
    ...board.cards.filter((card) => !ignore.has(card.id)).map(cardRect),
    ...(board.mindMaps || []).flatMap((map) => (chosen ? mindMapNodeRects(map) : [mindMapBounds(map)])).map(cardRect),
  ];
  const free = (px, py) => !others.some((rect) => overlaps({ x: px, y: py, w: width, h: height }, rect, CARD_GAP / 2));
  if (free(x, y)) return { x, y };
  const stepX = (width + CARD_GAP) / 2;
  const stepY = (height + CARD_GAP) / 2;
  for (let ring = 1; ring <= 24; ring += 1) {
    const candidates = [];
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        candidates.push({ x: x + dx * stepX, y: y + dy * stepY, d: dx * dx + dy * dy });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    const hit = candidates.find((c) => free(c.x, c.y));
    if (hit) return { x: hit.x, y: hit.y };
  }
  return { x, y };
}

// ---------------------------------------------------------------------------------------------------------
// clusters. One source of truth: `card.clusterId`. A card belongs to the smallest cluster that contains its
// centre; the view recomputes this when a card is dropped or a cluster is created/resized.

export function clusterAtPoint(clusters, px, py) {
  let best = null;
  for (const cluster of clusters) {
    if (px >= cluster.x && px <= cluster.x + cluster.width && py >= cluster.y && py <= cluster.y + cluster.height) {
      if (!best || cluster.width * cluster.height < best.width * best.height) best = cluster;
    }
  }
  return best;
}

export function assignClusters(board, cardIds = null) {
  const only = cardIds ? new Set(cardIds) : null;
  let changed = false;
  const cards = board.cards.map((card) => {
    if (only && !only.has(card.id)) return card;
    const hit = clusterAtPoint(board.clusters, card.x + card.width / 2, card.y + card.height / 2);
    // A card the person deliberately unlinked stays free while it still sits over a cluster; once it is carried
    // clear of every cluster the opt-out expires, so dropping it back in later links it again.
    if (card.unlinked && hit) return card.clusterId === null ? card : { ...card, clusterId: null };
    const clusterId = hit ? hit.id : null;
    const unlinked = card.unlinked && hit ? true : false;
    if (clusterId === card.clusterId && unlinked === Boolean(card.unlinked)) return card;
    changed = true;
    return { ...card, clusterId, unlinked };
  });
  return changed ? { ...board, cards } : board;
}

/** The cluster whose area holds the card's centre (the smallest one), whether or not the card is linked to it. */
export function clusterUnderCard(board, card) {
  return clusterAtPoint(board.clusters, card.x + card.width / 2, card.y + card.height / 2);
}

/** Explicitly links cards to a cluster, so the cluster carries them when it moves. Clears any earlier unlink. */
export function linkCardsToCluster(board, cardIds, clusterId, now = Date.now()) {
  if (!board.clusters.some((cluster) => cluster.id === clusterId)) return board;
  const ids = new Set(cardIds);
  let changed = false;
  const cards = board.cards.map((card) => {
    if (!ids.has(card.id) || (card.clusterId === clusterId && !card.unlinked)) return card;
    changed = true;
    return { ...card, clusterId, unlinked: false, updatedAt: isoNow(now) };
  });
  return changed ? touch({ ...board, cards }, now) : board;
}

/**
 * Releases cards from their cluster without moving them. A card still resting over a cluster is flagged `unlinked`
 * so automatic grouping does not pull it straight back in.
 */
export function unlinkCards(board, cardIds, now = Date.now()) {
  const ids = new Set(cardIds);
  let changed = false;
  const cards = board.cards.map((card) => {
    if (!ids.has(card.id) || !card.clusterId) return card;
    changed = true;
    return { ...card, clusterId: null, unlinked: true, updatedAt: isoNow(now) };
  });
  return changed ? touch({ ...board, cards }, now) : board;
}

export function clusterMemberIds(board, clusterId) {
  return board.cards.filter((card) => card.clusterId === clusterId).map((card) => card.id);
}

/**
 * Nearest free top-left for a `width` x `height` rectangle (a new cluster or a whole framework), starting at
 * (x, y). Unlike `findFreeSlot` (cards only) this treats existing clusters AND cards as obstacles, so a new zone
 * never lands on top of another zone or swallows cards that are not its own. Candidates are scanned in rings on a
 * coarse grid and ordered by distance, with a small bias towards open space below/right of the start point.
 * When nothing is free nearby it parks the rectangle to the right of all content.
 */
export function findFreeRect(board, x, y, width, height, { gap = CARD_GAP, step = 64, maxRings = 80 } = {}) {
  const obstacles = [
    ...board.clusters.map((cluster) => ({ x: cluster.x, y: cluster.y, w: cluster.width, h: cluster.height })),
    ...board.cards.map(cardRect),
    ...(board.mindMaps || []).map((map) => { const b = mindMapBounds(map); return { x: b.x, y: b.y, w: b.width, h: b.height }; }),
  ];
  const free = (px, py) => !obstacles.some((rect) => overlaps({ x: px, y: py, w: width, h: height }, rect, gap));
  if (free(x, y)) return { x, y };
  for (let ring = 1; ring <= maxRings; ring += 1) {
    const candidates = [];
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        candidates.push({ x: x + dx * step, y: y + dy * step, d: dx * dx + (dy < 0 ? 1.6 : 1) * dy * dy });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    const hit = candidates.find((c) => free(c.x, c.y));
    if (hit) return { x: hit.x, y: hit.y };
  }
  const bounds = contentBounds(board);
  return bounds ? { x: bounds.x + bounds.width + gap * 2, y } : { x, y };
}

/** `avoidOverlap` moves the new cluster to the nearest free spot instead of stacking it on existing content. */
export function addCluster(board, { x, y, title = "Group", color = "teal", width = 440, height = 320, avoidOverlap = false } = {}, now = Date.now()) {
  const w = Math.max(MIN_CLUSTER_WIDTH, width);
  const h = Math.max(MIN_CLUSTER_HEIGHT, height);
  const spot = avoidOverlap ? findFreeRect(board, finite(x, 0), finite(y, 0), w, h) : { x, y };
  const cluster = { id: makeId("cl", now), title, color: CLUSTER_COLOR_IDS.includes(color) ? color : "slate", x: spot.x, y: spot.y, width: w, height: h };
  return { board: assignClusters(touch({ ...board, clusters: [...board.clusters, cluster] }, now)), cluster };
}

export function updateCluster(board, clusterId, patch, now = Date.now()) {
  let found = false;
  const clusters = board.clusters.map((cluster) => {
    if (cluster.id !== clusterId) return cluster;
    found = true;
    const next = { ...cluster, ...patch };
    next.width = Math.max(MIN_CLUSTER_WIDTH, finite(next.width, cluster.width));
    next.height = Math.max(MIN_CLUSTER_HEIGHT, finite(next.height, cluster.height));
    if (!CLUSTER_COLOR_IDS.includes(next.color)) next.color = cluster.color;
    return next;
  });
  return found ? touch({ ...board, clusters }, now) : board;
}

/** Ids of a cluster plus every cluster fully enclosed by it (nested zones travel with their parent). */
export function clusterFamilyIds(board, clusterId) {
  const root = board.clusters.find((cluster) => cluster.id === clusterId);
  if (!root) return [];
  const inside = board.clusters.filter((c) => c.id !== root.id && c.x >= root.x && c.y >= root.y
    && c.x + c.width <= root.x + root.width && c.y + c.height <= root.y + root.height);
  return [root.id, ...inside.map((c) => c.id)];
}

/** Moves a cluster, the clusters nested inside it, and every card whose `clusterId` points at any of them. */
export function moveCluster(board, clusterId, dx, dy, now = Date.now()) {
  if (!dx && !dy) return board;
  const family = new Set(clusterFamilyIds(board, clusterId));
  if (!family.size) return board;
  const clusters = board.clusters.map((cluster) => (family.has(cluster.id) ? { ...cluster, x: cluster.x + dx, y: cluster.y + dy } : cluster));
  const cards = board.cards.map((card) => (card.clusterId && family.has(card.clusterId) ? { ...card, x: card.x + dx, y: card.y + dy } : card));
  return touch({ ...board, clusters, cards }, now);
}

/** Moves only the wrapper frames (the cluster and clusters nested inside it); the cards stay where they are. */
export function moveClusterFrame(board, clusterId, dx, dy, now = Date.now()) {
  if (!dx && !dy) return board;
  const family = new Set(clusterFamilyIds(board, clusterId));
  if (!family.size) return board;
  const clusters = board.clusters.map((cluster) => (family.has(cluster.id) ? { ...cluster, x: cluster.x + dx, y: cluster.y + dy } : cluster));
  return touch({ ...board, clusters }, now);
}

/**
 * Moves cards together with their wrappers: every cluster that holds one of `cardIds` travels too (with its nested
 * clusters and ALL of its cards), and any selected card that is not in a cluster just moves by itself. Nothing moves twice.
 */
export function moveCardsWithWrappers(board, cardIds, dx, dy, now = Date.now()) {
  if (!dx && !dy) return board;
  const ids = new Set(cardIds);
  const family = new Set();
  for (const card of board.cards) {
    if (ids.has(card.id) && card.clusterId) for (const id of clusterFamilyIds(board, card.clusterId)) family.add(id);
  }
  if (!family.size) return moveCards(board, cardIds, dx, dy, now);
  const clusters = board.clusters.map((cluster) => (family.has(cluster.id) ? { ...cluster, x: cluster.x + dx, y: cluster.y + dy } : cluster));
  const cards = board.cards.map((card) => ((ids.has(card.id) || (card.clusterId && family.has(card.clusterId))) ? { ...card, x: card.x + dx, y: card.y + dy } : card));
  return touch({ ...board, clusters, cards }, now);
}

/** Deleting a cluster releases its cards; it never deletes them. */
export function deleteCluster(board, clusterId, now = Date.now()) {
  return touch({
    ...board,
    clusters: board.clusters.filter((cluster) => cluster.id !== clusterId),
    cards: board.cards.map((card) => (card.clusterId === clusterId ? { ...card, clusterId: null } : card)),
  }, now);
}

// ---------------------------------------------------------------------------------------------------------
// cards

export function addCard(board, input = {}, now = Date.now()) {
  const width = clamp(finite(input.width, DEFAULT_CARD_WIDTH), MIN_CARD_WIDTH, MAX_CARD_WIDTH);
  const height = Math.max(48, finite(input.height, DEFAULT_CARD_HEIGHT));
  const spot = input.avoidOverlap === false
    ? { x: finite(input.x, 0), y: finite(input.y, 0) }
    : findFreeSlot(board, finite(input.x, 0), finite(input.y, 0), width, height, [], input.chosen === true);
  const card = {
    id: input.id || makeId("c", now),
    type: SEMANTIC_TYPE_IDS.includes(input.type) ? input.type : "note",
    title: text(input.title, 200),
    body: text(input.body, 8000),
    ...(input.hint ? { hint: text(input.hint, 200) } : {}), // what belongs here, shown until something is typed
    tags: Array.isArray(input.tags) ? [...new Set(input.tags.map(normalizeTag).filter(Boolean))] : [],
    x: spot.x,
    y: spot.y,
    width,
    height,
    color: normalizeHexColor(input.color),
    clusterId: null,
    unlinked: false,
    createdAt: isoNow(now),
    updatedAt: isoNow(now),
  };
  const next = assignClusters(touch({ ...board, cards: [...board.cards, card] }, now), [card.id]);
  return { board: next, card: next.cards.find((c) => c.id === card.id) };
}

/** A framework card nobody has filled in yet: only its hint shows. It is not an idea, a task or an open question. */
export const isUnfilled = (card) => Boolean(card.hint) && !card.title.trim() && !card.body.trim();

/** Makes a cluster reach down to `bottom`. Clusters below that would be covered move down, with their cards. */
function growCluster(board, clusterId, bottom, now) {
  const cluster = board.clusters.find((c) => c.id === clusterId);
  const oldBottom = cluster.y + cluster.height;
  const extra = bottom - oldBottom;
  if (extra <= 0) return board;
  const own = new Set(clusterFamilyIds(board, clusterId));
  const below = board.clusters.filter((c) => !own.has(c.id) && c.y >= oldBottom);
  let next = board;
  if (below.some((c) => c.x < cluster.x + cluster.width && cluster.x < c.x + c.width && c.y < bottom + CARD_GAP)) {
    const nested = new Set(below.flatMap((c) => clusterFamilyIds(board, c.id).filter((id) => id !== c.id)));
    for (const c of below) if (!nested.has(c.id)) next = moveCluster(next, c.id, 0, extra, now);
  }
  return updateCluster(next, clusterId, { height: cluster.height + extra }, now);
}

/** A card in a cluster got taller: the cards under it move down just enough, and the cluster grows with them. */
export function makeRoomBelow(board, cardId, now = Date.now()) {
  const card = board.cards.find((c) => c.id === cardId);
  if (!card?.clusterId || !board.clusters.some((c) => c.id === card.clusterId)) return board;
  const gap = 12;
  const under = board.cards.filter((c) => c.clusterId === card.clusterId && c.id !== card.id && c.y > card.y && c.x < card.x + card.width && card.x < c.x + c.width).sort((a, b) => a.y - b.y);
  const moved = new Map();
  let floor = card.y + card.height + gap;
  for (const c of under) {
    if (c.y >= floor) break;
    moved.set(c.id, floor);
    floor += c.height + gap;
  }
  const next = moved.size ? touch({ ...board, cards: board.cards.map((c) => (moved.has(c.id) ? { ...c, y: moved.get(c.id) } : c)) }, now) : board;
  return growCluster(next, card.clusterId, floor - gap + 16, now);
}

/**
 * Cards that turned out taller than they were saved (`heights`: card id -> height), as when the text got bigger: a card
 * that stood clear below one of them still does, and groups keep reaching around their cards.
 */
export function applyMeasuredHeights(board, heights, now = Date.now()) {
  const before = new Map(board.cards.map((card) => [card.id, card]));
  const after = new Map();
  for (const card of [...board.cards].sort((a, b) => a.y - b.y)) {
    let y = card.y;
    for (const [id, above] of after) {
      const was = before.get(id);
      const gap = card.y - (was.y + was.height);
      if (was.clusterId !== card.clusterId || gap < 0 || was.x >= card.x + card.width || card.x >= was.x + was.width) continue;
      y = Math.max(y, above.y + above.height + Math.min(gap, 12));
    }
    after.set(card.id, { ...card, y, height: heights.get(card.id) ?? card.height });
  }
  let next = { ...board, cards: board.cards.map((card) => after.get(card.id)) };
  for (const cluster of board.clusters) {
    const inside = board.cards.filter((card) => card.clusterId === cluster.id && card.y + card.height <= cluster.y + cluster.height).map((card) => next.cards.find((c) => c.id === card.id));
    if (inside.length) next = growCluster(next, cluster.id, Math.max(...inside.map((card) => card.y + card.height)) + 12, now);
  }
  return next;
}

/**
 * One more card in a cluster, under the ones that are there. The cluster grows when it is full, and clusters below it
 * move down with their cards so nothing ends up on top of anything.
 */
export function addCardToCluster(board, clusterId, input = {}, now = Date.now()) {
  const cluster = board.clusters.find((c) => c.id === clusterId);
  if (!cluster) return { board, card: null };
  const pad = 24;
  const gap = 20;
  const height = finite(input.height, 72);
  const members = board.cards.filter((card) => card.clusterId === clusterId);
  const columns = Math.max(1, Math.floor((cluster.width - pad * 2 + gap) / (DEFAULT_CARD_WIDTH + gap)));
  let spot = null;
  for (let column = 0; column < columns; column += 1) {
    const x = cluster.x + pad + column * (DEFAULT_CARD_WIDTH + gap);
    const above = members.filter((card) => card.x < x + DEFAULT_CARD_WIDTH && x < card.x + card.width);
    const y = Math.max(cluster.y + 60, ...above.map((card) => card.y + card.height + gap));
    if (!spot || y < spot.y) spot = { x: above.length ? Math.min(...above.map((card) => card.x)) : x, y };
  }
  const next = growCluster(board, clusterId, spot.y + height + pad, now);
  const last = members[members.length - 1];
  const added = addCard(next, { type: last?.type, ...input, ...spot, width: DEFAULT_CARD_WIDTH, height, avoidOverlap: false }, now);
  const linked = linkCardsToCluster(added.board, [added.card.id], clusterId, now);
  return { board: linked, card: linked.cards.find((card) => card.id === added.card.id) };
}

export function updateCard(board, cardId, patch, now = Date.now()) {
  let changed = false;
  const cards = board.cards.map((card) => {
    if (card.id !== cardId) return card;
    const next = { ...card, ...patch };
    if (patch.type !== undefined && !SEMANTIC_TYPE_IDS.includes(patch.type)) next.type = card.type;
    // A custom colour overrides the type colour; null / "" clears it, an unparseable value is ignored.
    if (patch.color !== undefined) next.color = patch.color === null || patch.color === "" ? null : (normalizeHexColor(patch.color) ?? card.color ?? null);
    if (patch.tags !== undefined) next.tags = [...new Set((patch.tags || []).map(normalizeTag).filter(Boolean))].slice(0, 12);
    if (patch.width !== undefined) next.width = clamp(finite(patch.width, card.width), MIN_CARD_WIDTH, MAX_CARD_WIDTH);
    if (patch.height !== undefined) next.height = Math.max(48, finite(patch.height, card.height));
    const same = Object.keys(next).every((key) => (Array.isArray(next[key]) ? next[key].join("\u0000") === card[key].join("\u0000") : (next[key] ?? null) === (card[key] ?? null)));
    if (same) return card;
    changed = true;
    // Measured height changes come from the view, not from the person, so they must not bump updatedAt.
    const onlyHeight = Object.keys(patch).every((key) => key === "height");
    return onlyHeight ? next : { ...next, updatedAt: isoNow(now) };
  });
  return changed ? { ...board, cards } : board;
}

export function moveCards(board, cardIds, dx, dy, now = Date.now()) {
  if (!dx && !dy) return board;
  const ids = new Set(cardIds);
  return touch({ ...board, cards: board.cards.map((card) => (ids.has(card.id) ? { ...card, x: card.x + dx, y: card.y + dy } : card)) }, now);
}

export function deleteCards(board, cardIds, now = Date.now()) {
  const ids = new Set(cardIds);
  if (!board.cards.some((card) => ids.has(card.id))) return board;
  return touch({
    ...board,
    cards: board.cards.filter((card) => !ids.has(card.id)),
    edges: board.edges.filter((edge) => !ids.has(edge.sourceId) && !ids.has(edge.targetId)),
  }, now);
}

export function duplicateCards(board, cardIds, now = Date.now()) {
  const ids = new Set(cardIds);
  let next = board;
  const created = [];
  for (const card of board.cards) {
    if (!ids.has(card.id)) continue;
    const result = addCard(next, { ...card, id: undefined, x: card.x + 32, y: card.y + 32 }, now);
    next = result.board;
    created.push(result.card);
  }
  return { board: next, cards: created };
}

export function toggleCheckbox(body, lineIndex) {
  const lines = String(body ?? "").split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return body;
  const match = line.match(/^(\s*[-*]\s*)\[( |x|X)\](.*)$/);
  if (!match) return body;
  lines[lineIndex] = `${match[1]}[${match[2] === " " ? "x" : " "}]${match[3]}`;
  return lines.join("\n");
}

/** Markdown-lite parse of a card body for display: bullets, checkboxes and paragraphs. Plain strings are stored. */
export function parseBody(body) {
  return String(body ?? "").split("\n").map((line, index) => {
    const check = line.match(/^\s*[-*]\s*\[( |x|X)\]\s?(.*)$/);
    if (check) return { index, kind: "check", checked: check[1] !== " ", text: check[2] };
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) return { index, kind: "bullet", text: bullet[1] };
    if (!line.trim()) return { index, kind: "blank", text: "" };
    return { index, kind: "text", text: line };
  });
}

export function taskProgress(body) {
  const checks = parseBody(body).filter((line) => line.kind === "check");
  return { done: checks.filter((line) => line.checked).length, total: checks.length };
}

// ---------------------------------------------------------------------------------------------------------
// edges (connectors). Unlabelled by default; the label is optional meaning, not decoration.

export function addEdge(board, sourceId, targetId, label = "", now = Date.now()) {
  if (sourceId === targetId) return { board, edge: null, reason: "self" };
  const ids = new Set(board.cards.map((card) => card.id));
  if (!ids.has(sourceId) || !ids.has(targetId)) return { board, edge: null, reason: "missing" };
  const existing = board.edges.find((edge) => edge.sourceId === sourceId && edge.targetId === targetId);
  if (existing) return { board, edge: existing, reason: "duplicate" };
  const edge = { id: makeId("e", now), sourceId, targetId, label: text(label, 40) };
  return { board: touch({ ...board, edges: [...board.edges, edge] }, now), edge, reason: null };
}

export function updateEdge(board, edgeId, patch, now = Date.now()) {
  let changed = false;
  const edges = board.edges.map((edge) => {
    if (edge.id !== edgeId) return edge;
    const label = patch.label === undefined ? edge.label : text(String(patch.label).trim(), 40);
    if (label === edge.label) return edge;
    changed = true;
    return { ...edge, label };
  });
  return changed ? touch({ ...board, edges }, now) : board;
}

export function deleteEdge(board, edgeId, now = Date.now()) {
  return board.edges.some((edge) => edge.id === edgeId) ? touch({ ...board, edges: board.edges.filter((edge) => edge.id !== edgeId) }, now) : board;
}

/** The side midpoints of a rect, in world space. */
export function anchorPoints(card) {
  return {
    left: { x: card.x, y: card.y + card.height / 2, side: "left" },
    right: { x: card.x + card.width, y: card.y + card.height / 2, side: "right" },
    top: { x: card.x + card.width / 2, y: card.y, side: "top" },
    bottom: { x: card.x + card.width / 2, y: card.y + card.height, side: "bottom" },
  };
}

/** Picks the closest pair of facing anchors between two cards (auto left/right/top/bottom). */
export function pickAnchors(source, target) {
  const a = anchorPoints(source);
  const b = anchorPoints(target);
  const sx = source.x + source.width / 2;
  const sy = source.y + source.height / 2;
  const tx = target.x + target.width / 2;
  const ty = target.y + target.height / 2;
  const horizontal = Math.abs(tx - sx) * 0.9 >= Math.abs(ty - sy);
  if (horizontal) return tx >= sx ? { from: a.right, to: b.left } : { from: a.left, to: b.right };
  return ty >= sy ? { from: a.bottom, to: b.top } : { from: a.top, to: b.bottom };
}

const SIDE_VECTOR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

/** Cubic Bezier between two anchors; control handles leave perpendicular to the card edge. */
export function bezierBetween(from, to) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const reach = clamp(distance * 0.45, 36, 180);
  const [fx, fy] = SIDE_VECTOR[from.side] || [1, 0];
  const [tx, ty] = SIDE_VECTOR[to.side] || [-1, 0];
  const c1 = { x: from.x + fx * reach, y: from.y + fy * reach };
  const c2 = { x: to.x + tx * reach, y: to.y + ty * reach };
  const d = `M ${round(from.x)} ${round(from.y)} C ${round(c1.x)} ${round(c1.y)}, ${round(c2.x)} ${round(c2.y)}, ${round(to.x)} ${round(to.y)}`;
  // Cubic Bezier at t = .5, which is where the label/handle sits.
  const mid = {
    x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x,
    y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y,
  };
  return { d, mid };
}

const round = (n) => Math.round(n * 10) / 10;

export function edgeGeometry(board, edge) {
  const source = board.cards.find((card) => card.id === edge.sourceId);
  const target = board.cards.find((card) => card.id === edge.targetId);
  if (!source || !target) return null;
  return bezierBetween(...Object.values(pickAnchors(source, target)));
}

// ---------------------------------------------------------------------------------------------------------
// keyboard-driven growth: Tab spawns a connected child to the right, Enter a sibling below

export function spawnChild(board, parentId, now = Date.now()) {
  const parent = board.cards.find((card) => card.id === parentId);
  if (!parent) return { board, card: null };
  const created = addCard(board, { type: parent.type === "question" ? "hypothesis" : "note", x: parent.x + parent.width + 88, y: parent.y }, now);
  const linked = addEdge(created.board, parent.id, created.card.id, "", now);
  return { board: linked.board, card: created.card };
}

export function spawnSibling(board, cardId, now = Date.now()) {
  const card = board.cards.find((c) => c.id === cardId);
  if (!card) return { board, card: null };
  const created = addCard(board, { type: card.type, x: card.x, y: card.y + card.height + CARD_GAP }, now);
  // A sibling shares the parent: if this card hangs off another one, the new card hangs off it too.
  const parentEdge = board.edges.find((edge) => edge.targetId === card.id);
  const next = parentEdge ? addEdge(created.board, parentEdge.sourceId, created.card.id, parentEdge.label, now).board : created.board;
  return { board: next, card: created.card };
}

// ---------------------------------------------------------------------------------------------------------
// scratchpad (brain-dump)

const SLASH_TYPES = { n: "note", note: "note", q: "question", question: "question", i: "insight", insight: "insight", h: "hypothesis", hypothesis: "hypothesis" };

/** Reads a leading "/q " style tag. Returns the type it names (or null) and the text without the tag. */
export function parseScratchTag(line) {
  const match = String(line ?? "").match(/^\s*\/([a-z]+)\s+([\s\S]*)$/i);
  const type = match ? SLASH_TYPES[match[1].toLowerCase()] : null;
  return type ? { type, text: match[2] } : { type: null, text: String(line ?? "") };
}

/** Adds one thought per non-empty line. `type` pre-tags them; a leading "/q " style tag on a line wins over it. */
export function addScratch(board, raw, now = Date.now(), type = null) {
  const lines = String(raw ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const items = lines.map((line) => {
    const tagged = parseScratchTag(line);
    const chosen = tagged.type || (SEMANTIC_TYPES[type] ? type : null);
    return { id: makeId("s", now), text: text(tagged.text.trim(), 500), createdAt: isoNow(now), ...(chosen ? { type: chosen } : {}) };
  }).filter((item) => item.text);
  if (!items.length) return board;
  return touch({ ...board, scratchpad: [...board.scratchpad, ...items] }, now);
}

/**
 * Adds structured thoughts from the Brain dump composer: one item per draft (a multi-line draft stays one thought).
 * `{ text, type, tags }`. Tags are stored inline as "#tag" so dropScratch keeps turning them into card tags.
 */
export function addScratchDrafts(board, drafts, now = Date.now()) {
  const items = (Array.isArray(drafts) ? drafts : []).map((draft) => {
    const tags = [...new Set((draft?.tags ?? []).map(normalizeTag).filter(Boolean))];
    const body = String(draft?.text ?? "").trim();
    const full = text([body, ...tags.map((tag) => `#${tag}`)].filter(Boolean).join(" "), 500);
    return { id: makeId("s", now), text: full, createdAt: isoNow(now), ...(SEMANTIC_TYPES[draft?.type] ? { type: draft.type } : {}) };
  }).filter((item) => item.text);
  if (!items.length) return board;
  return touch({ ...board, scratchpad: [...board.scratchpad, ...items] }, now);
}

/** Edits a queued thought's text and/or type (null clears the type back to the automatic suggestion). */
export function updateScratch(board, itemId, patch, now = Date.now()) {
  if (!board.scratchpad.some((item) => item.id === itemId)) return board;
  return touch({
    ...board,
    scratchpad: board.scratchpad.map((item) => {
      if (item.id !== itemId) return item;
      const next = { ...item };
      if (typeof patch.text === "string" && patch.text.trim()) next.text = text(patch.text.trim(), 500);
      if ("type" in patch) { if (SEMANTIC_TYPES[patch.type]) next.type = patch.type; else delete next.type; }
      return next;
    }),
  }, now);
}

/** Inserts a copy right after the original. */
export function duplicateScratch(board, itemId, now = Date.now()) {
  const index = board.scratchpad.findIndex((item) => item.id === itemId);
  if (index < 0) return board;
  const copy = { ...board.scratchpad[index], id: makeId("s", now), createdAt: isoNow(now) };
  const scratchpad = [...board.scratchpad.slice(0, index + 1), copy, ...board.scratchpad.slice(index + 1)];
  return touch({ ...board, scratchpad }, now);
}

export function removeScratch(board, itemId, now = Date.now()) {
  return board.scratchpad.some((item) => item.id === itemId) ? touch({ ...board, scratchpad: board.scratchpad.filter((item) => item.id !== itemId) }, now) : board;
}

/** Splits a queued thought into a card title and its #hashtags. */
function scratchToCardInput(item) {
  const hashtags = [...item.text.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)].map((match) => match[2]);
  const title = item.text.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, " ").replace(/\s+/g, " ").trim() || item.text;
  return { title, tags: hashtags };
}

/** The card type a queued thought most likely wants: a trailing "?" is a question, anything else a note. */
export function suggestScratchType(text) {
  return String(text ?? "").trim().endsWith("?") ? "question" : "note";
}

/** The type a queued thought will become: its own tag when it has one, otherwise the suggestion. */
export function scratchType(item) {
  return item && SEMANTIC_TYPES[item.type] ? item.type : suggestScratchType(item?.text);
}

/**
 * Turns a queued thought into a card at (x, y) and removes it from the queue, as one undoable step.
 * `type` overrides the suggested type (note / question / insight / hypothesis).
 */
export function dropScratch(board, itemId, x, y, now = Date.now(), type = null, onSpot = false) {
  const item = board.scratchpad.find((entry) => entry.id === itemId);
  if (!item) return { board, card: null };
  const chosen = type && SEMANTIC_TYPES[type] ? type : scratchType(item);
  const created = addCard(board, { type: chosen, ...scratchToCardInput(item), x, y, chosen: onSpot }, now);
  return { board: removeScratch(created.board, itemId, now), card: created.card };
}

/** Sorts every queued thought onto the board in a tidy grid starting at (x, y): one undoable step. */
export function dropAllScratch(board, x, y, now = Date.now(), columns = 3, onlyIds = null) {
  const colWidth = DEFAULT_CARD_WIDTH + 40;
  const rowHeight = 150;
  let next = board;
  const cards = [];
  const queue = board.scratchpad.filter((item) => !onlyIds || onlyIds.includes(item.id));
  // The grid stays together: it moves clear of a mind map as one block.
  const across = Math.min(columns, queue.length);
  const start = findFreeRect({ clusters: [], cards: [], mindMaps: board.mindMaps }, x, y, across * colWidth - 40, Math.ceil(queue.length / columns) * rowHeight);
  queue.forEach((item, index) => {
    const result = dropScratch(next, item.id, start.x + (index % columns) * colWidth, start.y + Math.floor(index / columns) * rowHeight, now);
    next = result.board;
    if (result.card) cards.push(result.card);
  });
  return { board: next, cards };
}

// ---------------------------------------------------------------------------------------------------------
// mind maps

/**
 * Drops a queued thought onto a mind map node: it becomes a child branch there (inheriting that branch's colour,
 * carrying a semantic marker when it was typed or is a question) and leaves the queue. One undoable step.
 */
export function attachScratchToMindNode(board, nodeId, itemId, now = Date.now()) {
  const item = board.scratchpad.find((entry) => entry.id === itemId);
  const map = findMapContaining(board.mindMaps || [], nodeId);
  if (!item || !map) return { board, node: null };
  const added = addChild(map, nodeId, thoughtToNodeInput({ text: item.text, type: SEMANTIC_TYPES[item.type] ? item.type : null }));
  if (!added.ok) return { board, node: null };
  const next = touch({ ...board, mindMaps: board.mindMaps.map((m) => (m.id === map.id ? added.map : m)) }, now);
  return { board: removeScratch(next, itemId, now), node: added.node };
}

/** Replaces one mind map (or removes it with `null`) and returns the new board. */
export function setMindMaps(board, maps, now = Date.now()) {
  return maps === board.mindMaps ? board : touch({ ...board, mindMaps: maps }, now);
}

/**
 * Adds a starter mind map (root + three editable branches) with its top-left near (x, y), in the nearest free
 * rectangle, so nothing already on the board is replaced or covered.
 */
export function insertMindMap(board, x, y, now = Date.now()) {
  const frame = starterMapFrame();
  const free = findFreeRect(board, x, y, frame.width, frame.height);
  const map = createMindMap({ x: free.x + frame.rootOffset.x, y: free.y + frame.rootOffset.y });
  return { board: touch({ ...board, mindMaps: [...(board.mindMaps || []), map] }, now), map, rect: { x: free.x, y: free.y, width: frame.width, height: frame.height } };
}

/** A mind map around one topic, with no branches yet: what typing a topic on an empty board starts. (x, y) is its centre. */
export function startMindMap(board, topic, x, y, now = Date.now()) {
  const map = createMindMap({ x, y, rootText: topic, branches: [] });
  return { board: touch({ ...board, mindMaps: [...(board.mindMaps || []), map] }, now), map };
}

// ---------------------------------------------------------------------------------------------------------
// tidy up

const TIDY_ROWS = 6; // a type with more cards than this gets another column
const TIDY_GROUP_GAP = 64;

/**
 * Sorts loose cards into neat groups, one per type, keeping their reading order. Cards inside a cluster or joined by a
 * line stay: their place says something. With two or more loose cards selected only those move.
 * Returns the same board when there is nothing to do, and `count`, the number of cards that are now sorted.
 */
export function tidyCards(board, selectedIds = [], now = Date.now()) {
  const joined = new Set(board.edges.flatMap((edge) => [edge.sourceId, edge.targetId]));
  const loose = board.cards.filter((card) => !card.clusterId && !joined.has(card.id));
  const chosen = loose.filter((card) => selectedIds.includes(card.id));
  const cards = chosen.length > 1 ? chosen : loose;
  if (cards.length < 2) return { board, count: 0 };
  const spot = new Map();
  let left = 0;
  let height = 0;
  for (const type of SEMANTIC_TYPE_IDS) {
    const group = cards.filter((card) => card.type === type).sort((a, b) => a.y - b.y || a.x - b.x);
    if (!group.length) continue;
    const columns = Math.ceil(group.length / TIDY_ROWS);
    const columnWidth = Math.max(...group.map((card) => card.width)) + CARD_GAP;
    let top = 0;
    for (let index = 0; index < group.length; index += columns) {
      const row = group.slice(index, index + columns);
      row.forEach((card, column) => spot.set(card.id, { x: left + column * columnWidth, y: top }));
      top += Math.max(...row.map((card) => card.height)) + CARD_GAP;
    }
    left += columns * columnWidth - CARD_GAP + TIDY_GROUP_GAP;
    height = Math.max(height, top - CARD_GAP);
  }
  // Around everything that stays: other cards, clusters, mind maps, notes and drawings.
  const others = { ...board, cards: board.cards.filter((card) => !spot.has(card.id)), clusters: [...board.clusters, ...sketchRects(board).map((r) => ({ x: r.x, y: r.y, width: r.w, height: r.h }))] };
  const origin = findFreeRect(others, Math.min(...cards.map((card) => card.x)), Math.min(...cards.map((card) => card.y)), left - TIDY_GROUP_GAP, height);
  const rect = { x: origin.x, y: origin.y, width: left - TIDY_GROUP_GAP, height };
  const moved = board.cards.map((card) => {
    const to = spot.get(card.id);
    if (!to || (card.x === origin.x + to.x && card.y === origin.y + to.y)) return card;
    return { ...card, x: origin.x + to.x, y: origin.y + to.y };
  });
  const same = moved.every((card, index) => card === board.cards[index]);
  return { board: same ? board : touch({ ...board, cards: moved }, now), count: cards.length, rect };
}

// ---------------------------------------------------------------------------------------------------------
// templates: inserted at a point, never destructive

function placeStages(board, stages, originX, originY, now) {
  let next = board;
  const ids = [];
  const colWidth = DEFAULT_CARD_WIDTH + 96;
  stages.forEach((stage, index) => {
    const result = addCard(next, { ...stage, x: originX + index * colWidth, y: originY, avoidOverlap: false }, now);
    next = result.board;
    ids.push(result.card.id);
  });
  for (let i = 0; i < ids.length - 1; i += 1) next = addEdge(next, ids[i], ids[i + 1], "leads to", now).board;
  return next;
}

/** Inserts a framework with its top-left at (x, y). The blank template changes nothing. */
export function insertTemplate(board, templateId, x, y, now = Date.now()) {
  if (templateId !== "first-principles") return board;
  const stages = [
    { type: "question", title: "Core problem", body: "What are we actually trying to solve?\n- [ ] State it in one sentence" },
    { type: "note", title: "Hidden assumptions", body: "- What are we taking for granted?\n- Who says it has to work this way?" },
    { type: "insight", title: "Fundamental truths", body: "What is still true after the assumptions are removed?" },
    { type: "hypothesis", title: "New solution", body: "Build up from the truths, not from how it is done today." },
  ];
  const width = stages.length * (DEFAULT_CARD_WIDTH + 96) - 96;
  const zone = { width: width + 64, height: DEFAULT_CARD_HEIGHT + 180 };
  // Inserting twice (or into a busy board) must not stack frameworks on each other: shift the whole block to free space.
  const free = findFreeRect(board, x - 32, y - 64, zone.width, zone.height);
  const originX = free.x + 32;
  const originY = free.y + 64;
  const withCluster = addCluster(board, { x: free.x, y: free.y, ...zone, title: "First-principles", color: "teal" }, now).board;
  return assignClusters(placeStages(withCluster, stages, originX, originY, now));
}

// ---------------------------------------------------------------------------------------------------------
// analysis and hand-off to the other modes

/**
 * A question is resolved once it is linked (either direction, so both "question leads to insight" and
 * "hypothesis solves question" count) to an insight or a hypothesis. Everything else is still open.
 */
export function unresolvedQuestions(board) {
  const byId = new Map(board.cards.map((card) => [card.id, card]));
  return board.cards.filter((card) => {
    if (card.type !== "question" || isUnfilled(card)) return false;
    return !board.edges.some((edge) => {
      const otherId = edge.sourceId === card.id ? edge.targetId : edge.targetId === card.id ? edge.sourceId : null;
      const other = otherId ? byId.get(otherId) : null;
      return other && (other.type === "insight" || other.type === "hypothesis");
    });
  });
}

const checkboxItems = (body) => parseBody(body).filter((line) => line.kind === "check" && !line.checked).map((line) => line.text.trim()).filter(Boolean);

/**
 * Inputs for the Todo store. Hypotheses and insights become tasks; their unchecked `- [ ]` lines become
 * subtasks. Tags carry over (Todo supports one tag, so the first wins).
 */
export function cardsToTaskInputs(cards) {
  return cards.filter((card) => !isUnfilled(card)).map((card) => ({
    title: card.title.trim() || card.body.split("\n").find((line) => line.trim())?.trim() || "Untitled task",
    notes: card.body.trim(),
    tag: card.tags[0] || "",
    subtasks: checkboxItems(card.body).map((title) => ({ title })),
  }));
}

/**
 * Pages-friendly outline. Mind maps serialize as hierarchical Markdown (`# Root`, `## Level 1`, `- Level 2`, nested
 * bullets). A board with only mind maps exports just those; a mixed board lists the mind maps first, then the card outline.
 */
export function toMarkdownOutline(board) {
  const maps = mindMapsToMarkdown(board.mindMaps || []);
  if (!maps) return toCardOutline(board);
  if (!board.cards.length && !board.clusters.length) return maps;
  return `${maps}\n${toCardOutline(board)}`;
}

/** One heading per cluster, insights promoted to sub-headings, the rest as bullets. */
function toCardOutline(source) {
  const board = { ...source, cards: source.cards.filter((card) => !isUnfilled(card)) };
  const lines = [`# ${board.title || "Brainstorm"}`, ""];
  const render = (cards) => {
    const out = [];
    for (const type of ["insight", "hypothesis", "question", "note"]) {
      for (const card of cards.filter((c) => c.type === type)) {
        const title = card.title.trim() || "Untitled";
        const tags = card.tags.length ? ` ${card.tags.map((t) => `#${t}`).join(" ")}` : "";
        if (type === "insight") {
          out.push(`### ${title}${tags}`);
          if (card.body.trim()) out.push("", card.body.trim());
          out.push("");
        } else {
          const label = type === "note" ? "" : `**${SEMANTIC_TYPES[type].label}:** `;
          out.push(`- ${label}${title}${tags}`);
          card.body.split("\n").filter((line) => line.trim()).forEach((line) => out.push(`  ${/^\s*[-*]/.test(line) ? line.trim() : `- ${line.trim()}`}`));
        }
      }
    }
    return out;
  };
  for (const cluster of board.clusters) {
    const members = board.cards.filter((card) => card.clusterId === cluster.id);
    if (!members.length) continue;
    lines.push(`## ${cluster.title.trim() || "Group"}`, "", ...render(members), "");
  }
  const loose = board.cards.filter((card) => !card.clusterId || !board.clusters.some((c) => c.id === card.clusterId));
  if (loose.length) lines.push(board.clusters.length ? "## Unsorted" : "## Ideas", "", ...render(loose), "");
  const open = unresolvedQuestions(board);
  if (open.length) lines.push("## Open questions", "", ...open.map((card) => `- ${card.title.trim() || "Untitled question"}`), "");
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

// ---------------------------------------------------------------------------------------------------------
// undo / redo: snapshots of the board without the viewport (panning is not an edit)

export function createHistory() {
  return { past: [], future: [] };
}

const withoutViewport = (board) => ({ ...board, viewport: null });

export function pushHistory(history, board) {
  const last = history.past[history.past.length - 1];
  if (last === board) return history;
  return { past: [...history.past, board].slice(-HISTORY_LIMIT), future: [] };
}

export function undo(history, current) {
  if (!history.past.length) return { history, board: current };
  const previous = history.past[history.past.length - 1];
  return {
    history: { past: history.past.slice(0, -1), future: [current, ...history.future].slice(0, HISTORY_LIMIT) },
    board: { ...previous, viewport: current.viewport },
  };
}

export function redo(history, current) {
  if (!history.future.length) return { history, board: current };
  const [next, ...rest] = history.future;
  return {
    history: { past: [...history.past, current].slice(-HISTORY_LIMIT), future: rest },
    board: { ...next, viewport: current.viewport },
  };
}

/** True when two boards differ in anything but the viewport. */
export function sameContent(a, b) {
  if (a === b) return true;
  return a.cards === b.cards && a.edges === b.edges && a.clusters === b.clusters && a.scratchpad === b.scratchpad && a.title === b.title
    ? true
    : JSON.stringify(withoutViewport(a)) === JSON.stringify(withoutViewport(b));
}
