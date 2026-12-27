/**
 * Mind map data model: pure, immutable operations on `MindMap` values. No React, no DOM.
 *
 * A map is a flat list of nodes (`parentId` links, array order = sibling order) plus the world position of the
 * root's centre. Flat data keeps undo snapshots, JSON persistence and collaboration merges trivial.
 */
import {
  BRANCH_PALETTE, layoutMindMap, resolveSides,
  type LayoutOptions, type MarkerType, type MindNodeData, type Rect, type Side,
} from "./mindMapLayout.ts";

export type { MarkerType, MindNodeData, Side };

export interface MindMap {
  id: string;
  /** World position of the root node's CENTRE. */
  x: number;
  y: number;
  nodes: MindNodeData[];
}

export const MARKER_TYPES: readonly MarkerType[] = ["note", "question", "insight", "hypothesis"];
export const MAX_NODE_TEXT = 200;
export const DEFAULT_ROOT_TEXT = "Central topic";
// Four, so a new map starts balanced: two branches on each side of the centre.
export const STARTER_BRANCHES: readonly string[] = ["Branch 1", "Branch 2", "Branch 3", "Branch 4"];

let counter = 0;
export function makeNodeId(prefix = "mn"): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 36 ** 3).toString(36).padStart(3, "0")}`;
}

/** One line, trimmed, capped. Node text never contains line breaks. */
export const cleanNodeText = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NODE_TEXT);

// ---------------------------------------------------------------------------------------------------------
// reading the tree

export const rootOf = (map: MindMap): MindNodeData | undefined => map.nodes.find((n) => n.parentId === null);
export const nodeOf = (map: MindMap, id: string): MindNodeData | undefined => map.nodes.find((n) => n.id === id);
export const childrenOf = (map: MindMap, id: string): MindNodeData[] => map.nodes.filter((n) => n.parentId === id);

export function depthOf(map: MindMap, id: string): number {
  const byId = new Map(map.nodes.map((n) => [n.id, n] as const));
  let depth = 0;
  let cursor = byId.get(id);
  while (cursor && cursor.parentId !== null && depth < 1000) { depth += 1; cursor = byId.get(cursor.parentId); }
  return depth;
}

/** Ids of every descendant of `id` (not `id` itself), in tree order. */
export function descendantIds(map: MindMap, id: string): string[] {
  const out: string[] = [];
  const walk = (parent: string) => { for (const child of childrenOf(map, parent)) { if (!out.includes(child.id)) { out.push(child.id); walk(child.id); } } };
  walk(id);
  return out;
}

/** `id` and every ancestor up to the root. */
export function ancestorIds(map: MindMap, id: string): string[] {
  const byId = new Map(map.nodes.map((n) => [n.id, n] as const));
  const out: string[] = [];
  let cursor = byId.get(id);
  while (cursor && !out.includes(cursor.id)) { out.push(cursor.id); cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined; }
  return out;
}

export function findMapContaining(maps: readonly MindMap[], nodeId: string): MindMap | undefined {
  return maps.find((map) => map.nodes.some((n) => n.id === nodeId));
}

// ---------------------------------------------------------------------------------------------------------
// creation

export interface NewMapInput {
  /** World position of the root's centre. */
  x?: number;
  y?: number;
  rootText?: string;
  branches?: readonly string[];
  id?: string;
}

/** A starter map: the root plus editable level-1 branches, alternating right / left with the next free palette colour. */
export function createMindMap(input: NewMapInput = {}): MindMap {
  const rootId = makeNodeId("mn");
  let map: MindMap = {
    id: input.id ?? makeNodeId("mm"),
    x: Number.isFinite(input.x) ? (input.x as number) : 0,
    y: Number.isFinite(input.y) ? (input.y as number) : 0,
    nodes: [{ id: rootId, parentId: null, text: cleanNodeText(input.rootText ?? DEFAULT_ROOT_TEXT) || DEFAULT_ROOT_TEXT }],
  };
  for (const text of input.branches ?? STARTER_BRANCHES) map = addChild(map, rootId, { text }).map;
  return map;
}

const subtreeSize = (map: MindMap, id: string) => 1 + descendantIds(map, id).length;

/** Level-1 side for a NEW branch: the lighter side by node count (so it alternates), right on a tie. */
export function pickSide(map: MindMap): Side {
  const root = rootOf(map);
  if (!root) return "right";
  const level1 = childrenOf(map, root.id);
  const sides = resolveSides(level1);
  const weight = { left: 0, right: 0 };
  for (const node of level1) weight[sides.get(node.id) ?? "right"] += subtreeSize(map, node.id);
  return weight.left < weight.right ? "left" : "right";
}

/** Level-1 colour for a NEW branch: the first palette entry no sibling uses, else cycle by count. */
export function pickColorIndex(map: MindMap): number {
  const root = rootOf(map);
  const level1 = root ? childrenOf(map, root.id) : [];
  const used = new Set(level1.map((n) => n.colorIndex).filter((n): n is number => Number.isInteger(n)));
  for (let i = 0; i < BRANCH_PALETTE.length; i += 1) if (!used.has(i)) return i;
  return level1.length % BRANCH_PALETTE.length;
}

export interface AddResult { map: MindMap; node: MindNodeData }

export interface NodeInput { text?: string; marker?: MarkerType | null; id?: string }

/** Appends a child as the LAST child of `parentId`. A collapsed parent is expanded so the new node is visible. */
export function addChild(map: MindMap, parentId: string, input: NodeInput = {}): AddResult & { ok: boolean } {
  const parent = nodeOf(map, parentId);
  if (!parent) return { map, node: undefined as unknown as MindNodeData, ok: false };
  const isLevel1 = parent.parentId === null;
  const node: MindNodeData = {
    id: input.id ?? makeNodeId("mn"),
    parentId,
    text: cleanNodeText(input.text),
    ...(isLevel1 ? { side: pickSide(map), colorIndex: pickColorIndex(map) } : {}),
    ...(input.marker && MARKER_TYPES.includes(input.marker) ? { marker: input.marker } : {}),
  };
  // Insert after the parent's last descendant so the flat order still reads as a tree.
  const lastId = [parentId, ...descendantIds(map, parentId)].pop() as string;
  const at = map.nodes.findIndex((n) => n.id === lastId) + 1;
  const nodes = map.nodes.map((n) => {
    if (n.id !== parentId || !n.collapsed) return n;
    const { collapsed: _collapsed, ...expanded } = n; // drop the key rather than store `false`
    return expanded;
  });
  nodes.splice(at, 0, node);
  return { map: { ...map, nodes }, node, ok: true };
}

/**
 * Inserts a sibling directly BELOW `id` (after it and its descendants). A level-1 sibling stays on the same side
 * as the node it follows. The root has no siblings, so on the root this adds a new main branch instead.
 */
export function addSibling(map: MindMap, id: string, input: NodeInput = {}): AddResult & { ok: boolean } {
  const target = nodeOf(map, id);
  if (!target) return { map, node: undefined as unknown as MindNodeData, ok: false };
  if (target.parentId === null) return addChild(map, id, input);
  const isLevel1 = depthOf(map, id) === 1;
  const node: MindNodeData = {
    id: input.id ?? makeNodeId("mn"),
    parentId: target.parentId,
    text: cleanNodeText(input.text),
    ...(isLevel1 ? { side: resolveSides(childrenOf(map, target.parentId)).get(id) ?? "right", colorIndex: pickColorIndex(map) } : {}),
    ...(input.marker && MARKER_TYPES.includes(input.marker) ? { marker: input.marker } : {}),
  };
  const lastId = [id, ...descendantIds(map, id)].pop() as string;
  const nodes = [...map.nodes];
  nodes.splice(nodes.findIndex((n) => n.id === lastId) + 1, 0, node);
  return { map: { ...map, nodes }, node, ok: true };
}

// ---------------------------------------------------------------------------------------------------------
// edits

export type NodePatch = Partial<Pick<MindNodeData, "text" | "collapsed" | "marker" | "side" | "colorIndex">>;

export function updateNode(map: MindMap, id: string, patch: NodePatch): MindMap {
  let changed = false;
  const nodes = map.nodes.map((n) => {
    if (n.id !== id) return n;
    const next: MindNodeData = { ...n };
    if (patch.text !== undefined) next.text = cleanNodeText(patch.text);
    if (patch.collapsed !== undefined) { if (patch.collapsed) next.collapsed = true; else delete next.collapsed; }
    if (patch.marker !== undefined) { if (patch.marker && MARKER_TYPES.includes(patch.marker)) next.marker = patch.marker; else delete next.marker; }
    if (patch.side !== undefined && n.parentId !== null && map.nodes.find((p) => p.id === n.parentId)?.parentId === null) next.side = patch.side === "left" ? "left" : "right";
    if (patch.colorIndex !== undefined && Number.isInteger(patch.colorIndex)) next.colorIndex = patch.colorIndex;
    if (JSON.stringify(next) === JSON.stringify(n)) return n;
    changed = true;
    return next;
  });
  return changed ? { ...map, nodes } : map;
}

/** Collapses or expands `id`. A node with no children is left alone. `force` pins the result. */
export function toggleCollapsed(map: MindMap, id: string, force?: boolean): MindMap {
  const node = nodeOf(map, id);
  if (!node || node.parentId === null || !childrenOf(map, id).length) return map;
  return updateNode(map, id, { collapsed: force ?? !node.collapsed });
}

export const moveMap = (map: MindMap, dx: number, dy: number): MindMap => (dx || dy ? { ...map, x: map.x + dx, y: map.y + dy } : map);

// ---------------------------------------------------------------------------------------------------------
// free placement

/**
 * Puts a topic's top-left corner at (`x`, `y`), relative to the root's centre, by storing the difference from where
 * the tidy layout would put it. Its sub-branch follows. A level-1 branch dropped across the root switches sides.
 * Needs the same `sizes` the view lays out with, so the stored offset matches what is on screen.
 */
export function placeNodeAt(map: MindMap, id: string, x: number, y: number, options: LayoutOptions = {}): MindMap {
  const node = nodeOf(map, id);
  const root = rootOf(map);
  if (!node || !root || node.parentId === null) return map;
  const here = layoutMindMap(map.nodes, options).byId.get(id);
  if (!here) return map; // hidden inside a collapsed branch
  let next = map;
  if (node.parentId === root.id) {
    const side: Side = x + here.w / 2 < 0 ? "left" : "right";
    if (here.side !== side) next = updateNode(next, id, { side });
  }
  const without = (m: MindMap): MindMap => ({ ...m, nodes: m.nodes.map((n) => { if (n.id !== id) return n; const { dx: _dx, dy: _dy, ...rest } = n; return rest; }) });
  // where the layout would put it with no offset of its own (ancestors' offsets still count)
  const auto = layoutMindMap(without(next).nodes, options).byId.get(id);
  if (!auto) return map;
  const dx = Math.round(x - auto.x);
  const dy = Math.round(y - auto.y);
  const nodes = next.nodes.map((n) => {
    if (n.id !== id) return n;
    const { dx: _dx, dy: _dy, ...rest } = n;
    return { ...rest, ...(dx ? { dx } : {}), ...(dy ? { dy } : {}) };
  });
  return JSON.stringify(nodes) === JSON.stringify(map.nodes) ? map : { ...next, nodes };
}

/** True when `id` or anything inside its branch has been placed by hand (for the root: anywhere in the map). */
export function hasManualPlacement(map: MindMap, id: string): boolean {
  const scope = new Set(nodeOf(map, id)?.parentId === null ? map.nodes.map((n) => n.id) : [id, ...descendantIds(map, id)]);
  return map.nodes.some((n) => scope.has(n.id) && n.parentId !== null && Boolean(n.dx || n.dy));
}

/** Clears manual placement on `id` and its whole branch, so the tidy layout takes over again. The root clears the whole map. */
export function resetPlacement(map: MindMap, id: string): MindMap {
  const scope = new Set(nodeOf(map, id)?.parentId === null ? map.nodes.map((n) => n.id) : [id, ...descendantIds(map, id)]);
  let changed = false;
  const nodes = map.nodes.map((n) => {
    if (!scope.has(n.id) || (!n.dx && !n.dy)) return n;
    changed = true;
    const { dx: _dx, dy: _dy, ...rest } = n;
    return rest;
  });
  return changed ? { ...map, nodes } : map;
}

export interface DeleteResult {
  /** The map without the branch, or null when the root itself was deleted (the whole map goes). */
  map: MindMap | null;
  /** Where selection should land: next sibling, else previous sibling, else the parent. */
  nextId: string | null;
  removed: string[];
}

/** Removes a node and all its descendants. Deleting the root removes the whole map. */
export function deleteNode(map: MindMap, id: string): DeleteResult {
  const node = nodeOf(map, id);
  if (!node) return { map, nextId: null, removed: [] };
  if (node.parentId === null) return { map: null, nextId: null, removed: map.nodes.map((n) => n.id) };
  const siblings = childrenOf(map, node.parentId);
  const at = siblings.findIndex((n) => n.id === id);
  const nextId = siblings[at + 1]?.id ?? siblings[at - 1]?.id ?? node.parentId;
  const removed = new Set([id, ...descendantIds(map, id)]);
  return { map: { ...map, nodes: map.nodes.filter((n) => !removed.has(n.id)) }, nextId, removed: [...removed] };
}

// ---------------------------------------------------------------------------------------------------------
// bounds (world space), for fit-to-content and free-space search

/** Bounds of the visible tree in world coordinates. `sizes` optionally carries measured DOM sizes. */
export function mindMapBounds(map: MindMap, options: LayoutOptions = {}): Rect {
  const layout = layoutMindMap(map.nodes, options);
  return { x: map.x + layout.bounds.x, y: map.y + layout.bounds.y, width: layout.bounds.width, height: layout.bounds.height };
}

/** Every visible node's box in world coordinates. */
export function mindMapNodeRects(map: MindMap): Rect[] {
  return layoutMindMap(map.nodes).nodes.map((n) => ({ x: map.x + n.x, y: map.y + n.y, width: n.w, height: n.h }));
}

/** Size of a fresh starter map and where its root centre sits inside it (the offset used to place it in free space). */
export function starterMapFrame(): { width: number; height: number; rootOffset: { x: number; y: number } } {
  const layout = layoutMindMap(createMindMap({ id: "probe" }).nodes);
  return { width: layout.bounds.width, height: layout.bounds.height, rootOffset: { x: -layout.bounds.x, y: -layout.bounds.y } };
}

// ---------------------------------------------------------------------------------------------------------
// persistence

const finite = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Repairs stored maps: drops junk, de-duplicates ids, guarantees exactly one root, reattaches orphans, breaks cycles. */
export function normalizeMindMaps(raw: unknown): MindMap[] {
  if (!Array.isArray(raw)) return [];
  const seenMaps = new Set<string>();
  const seenNodes = new Set<string>();
  const out: MindMap[] = [];
  for (const entry of raw as Array<Record<string, unknown>>) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || seenMaps.has(entry.id) || !Array.isArray(entry.nodes)) continue;
    const cleaned: MindNodeData[] = [];
    for (const n of entry.nodes as Array<Record<string, unknown>>) {
      if (!n || typeof n !== "object" || typeof n.id !== "string" || seenNodes.has(n.id)) continue;
      seenNodes.add(n.id);
      cleaned.push({
        id: n.id,
        parentId: typeof n.parentId === "string" ? n.parentId : null,
        text: cleanNodeText(n.text),
        ...(n.collapsed === true ? { collapsed: true } : {}),
        ...(n.side === "left" || n.side === "right" ? { side: n.side as Side } : {}),
        ...(Number.isInteger(n.colorIndex) ? { colorIndex: n.colorIndex as number } : {}),
        ...(MARKER_TYPES.includes(n.marker as MarkerType) ? { marker: n.marker as MarkerType } : {}),
        ...(typeof n.dx === "number" && Number.isFinite(n.dx) && Math.round(n.dx) !== 0 ? { dx: Math.round(n.dx) } : {}),
        ...(typeof n.dy === "number" && Number.isFinite(n.dy) && Math.round(n.dy) !== 0 ? { dy: Math.round(n.dy) } : {}),
      });
    }
    if (!cleaned.length) continue;
    // exactly one root: the first parentless node; further parentless nodes hang off it
    const ids = new Set(cleaned.map((n) => n.id));
    const root = cleaned.find((n) => n.parentId === null || !ids.has(n.parentId)) ?? cleaned[0];
    const nodes = cleaned.map((n) => {
      if (n.id === root.id) return { ...n, parentId: null };
      const orphan = n.parentId === null || !ids.has(n.parentId) || n.parentId === n.id;
      return orphan ? { ...n, parentId: root.id } : n;
    });
    // break cycles: any node that cannot reach the root is reattached to it
    const byId = new Map(nodes.map((n) => [n.id, n] as const));
    const fixed = nodes.map((n) => {
      const trail = new Set<string>();
      let cursor: MindNodeData | undefined = n;
      while (cursor && cursor.parentId !== null && !trail.has(cursor.id)) { trail.add(cursor.id); cursor = byId.get(cursor.parentId); }
      return cursor && cursor.parentId === null ? n : { ...n, parentId: root.id };
    });
    seenMaps.add(entry.id);
    out.push({ id: entry.id, x: finite(entry.x, 0), y: finite(entry.y, 0), nodes: fixed });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Brain dump

/** Splits a queued thought ("Why churn? #retention") into its text and hashtags. */
export function thoughtToNodeInput(thought: { text: string; type?: MarkerType | null }): NodeInput {
  const text = thought.text.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, " ").replace(/\s+/g, " ").trim() || thought.text.trim();
  const explicit = thought.type && MARKER_TYPES.includes(thought.type) ? thought.type : null;
  // An untyped thought only earns a marker when it clearly is a question; a plain note stays unmarked.
  const marker = explicit ?? (/\?\s*$/.test(text) ? "question" : null);
  return { text, marker };
}

export type DropWhere = "child" | "before" | "after";

/** Moves a branch under, above or below `targetId`. `side` applies when it lands directly on the root. */
export function moveNode(map: MindMap, id: string, targetId: string, where: DropWhere, side?: Side): MindMap {
  const node = nodeOf(map, id);
  const target = nodeOf(map, targetId);
  if (!node || !target || node.parentId === null || id === targetId) return map;
  const below = descendantIds(map, id);
  if (below.includes(targetId)) return map; // never into its own branch
  const place: DropWhere = target.parentId === null ? "child" : where;
  const parentId = place === "child" ? target.id : (target.parentId as string);
  const moving = new Set([id, ...below]);
  const block = map.nodes.filter((n) => moving.has(n.id));
  const rest: MindMap = { ...map, nodes: map.nodes.filter((n) => !moving.has(n.id)) };
  // A re-parented topic is laid out afresh under its new parent, so any manual placement is dropped.
  const { side: oldSide, colorIndex: oldColor, dx: _dx, dy: _dy, ...bare } = node;
  let head: MindNodeData = { ...bare, parentId };
  if (parentId === rootOf(map)?.id) {
    const sides = resolveSides(childrenOf(map, parentId));
    head = { ...head, side: (place === "child" ? side : sides.get(targetId)) ?? oldSide ?? pickSide(rest), colorIndex: oldColor ?? pickColorIndex(rest) };
  }
  const nodes = rest.nodes.map((n) => {
    if (n.id !== parentId || !n.collapsed) return n;
    const { collapsed: _c, ...open } = n;
    return open;
  });
  let at = nodes.findIndex((n) => n.id === targetId);
  if (place !== "before") {
    const last = [targetId, ...descendantIds(rest, targetId)].pop();
    at = nodes.findIndex((n) => n.id === last) + 1;
  }
  nodes.splice(at, 0, head, ...block.filter((n) => n.id !== id));
  return { ...map, nodes };
}

// ---------------------------------------------------------------------------------------------------------
// clipboard: a branch travels as an indented outline

export const MAX_PASTE_NODES = 300;

export function branchToOutline(map: MindMap, id: string, depth = 0): string {
  const node = nodeOf(map, id);
  if (!node) return "";
  return [`${"  ".repeat(depth)}${node.text}`, ...childrenOf(map, id).map((c) => branchToOutline(map, c.id, depth + 1))].join("\n");
}

/** Adds an indented outline (or bullet list) under `parentId`. */
export function pasteOutline(map: MindMap, parentId: string, outline: string): { map: MindMap; firstId: string | null; count: number } {
  let next = map;
  let firstId: string | null = null;
  let count = 0;
  const stack: { indent: number; id: string }[] = [];
  for (const line of outline.split(/\r?\n/)) {
    const text = cleanNodeText(line.trim().replace(/^(?:[-*+\u2022]|\d+[.)]|#{1,6})\s+/, ""));
    if (!text || count >= MAX_PASTE_NODES) continue;
    const indent = (line.match(/^\s*/) as RegExpMatchArray)[0].replace(/\t/g, "    ").length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const added = addChild(next, stack.length ? stack[stack.length - 1].id : parentId, { text });
    if (!added.ok) break;
    next = added.map;
    firstId ??= added.node.id;
    count += 1;
    stack.push({ indent, id: added.node.id });
  }
  return { map: next, firstId, count };
}
