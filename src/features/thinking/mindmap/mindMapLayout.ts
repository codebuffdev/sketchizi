/**
 * Mind map layout: pure TypeScript, no React, no DOM. Runs in the browser and in Node tests.
 *
 *  - `layoutMindMap`      recursive subtree measurement + bilateral (left / right) tidy-tree layout
 *  - `buildConnectors`    organic, tapered cubic Bézier connectors for any set of placed nodes
 *  - anchor helpers       where a connector leaves a parent and enters a child
 *
 * Coordinates are relative to the CENTRE of the root node (0, 0). The view adds the map's world position.
 * Everything here is erasable TypeScript (no enums / parameter properties) so Node can strip types directly.
 */

export type Side = "left" | "right";
export type MarkerType = "note" | "question" | "insight" | "hypothesis";

/** One node of the persisted tree. Children are ordered by their position in the flat array. */
export interface MindNodeData {
  id: string;
  parentId: string | null;
  text: string;
  collapsed?: boolean;
  /** Level-1 only: which side of the root the branch lives on. Descendants always follow their branch. */
  side?: Side;
  /** Level-1 only: index into the branch palette. Descendants inherit it. */
  colorIndex?: number;
  /** Optional semantic marker, set when a thought is promoted from the Brain dump. */
  marker?: MarkerType | null;
  /**
   * Manual placement: how far the person has dragged this node away from where the tidy layout puts it (world px).
   * The offset is inherited, so a node's whole sub-branch travels with it. Absent / 0 = fully automatic.
   */
  dx?: number;
  dy?: number;
}

export interface Size { w: number; h: number }
export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }

export interface LevelMetrics {
  font: number;
  lineHeight: number;
  padX: number;
  padY: number;
  /** Border width on every side (root and level-1 cards). */
  border: number;
  /** Extra height for the underline bar (level 2+). */
  bar: number;
  minWidth: number;
  maxWidth: number;
}

export interface LayoutMetrics {
  root: LevelMetrics;
  branch: LevelMetrics;
  leaf: LevelMetrics;
  /** Horizontal distance between a parent's outer edge and its child's inner edge, by child depth (1, 2, 3+). */
  gapX: [number, number, number];
  /** Vertical distance between siblings, by child depth (1, 2+). */
  gapY: [number, number];
}

export const DEFAULT_METRICS: LayoutMetrics = {
  root: { font: 18, lineHeight: 24, padX: 22, padY: 14, border: 2, bar: 0, minWidth: 120, maxWidth: 280 },
  branch: { font: 14.5, lineHeight: 20, padX: 14, padY: 7, border: 1.5, bar: 0, minWidth: 72, maxWidth: 240 },
  leaf: { font: 13.5, lineHeight: 18, padX: 11, padY: 5, border: 1, bar: 0, minWidth: 44, maxWidth: 220 },
  gapX: [72, 56, 48],
  gapY: [22, 12],
};

/** Branch palette: violet, blue, teal, amber, rose. Mid-tones, so they read on the light and the dark board. */
export const BRANCH_PALETTE: readonly string[] = ["#7c6cf0", "#3b82f6", "#14a39a", "#e0952b", "#e0607e"];
export const ROOT_COLOR = "#334155";

/** Connector stroke weight by the depth of the CHILD end: root→L1 5px, L1→L2 3.5px, L3+ 2.75px. */
export const connectorWeight = (childDepth: number): number => (childDepth <= 1 ? 5 : childDepth === 2 ? 3.5 : 2.75);

/** How far the connector tapers: its far end is this fraction of the weight (organic, not a uniform stroke). */
export const DEFAULT_TAPER = 0.7;
const RIBBON_STEPS = 28;

/** Space the collapse badge sits outside a parent's outer edge. */
export const BADGE_OFFSET = 13;

export interface LayoutOptions {
  /** Real DOM sizes by node id. Any node without one falls back to the text estimator. */
  sizes?: ReadonlyMap<string, Size>;
  metrics?: LayoutMetrics;
}

export interface PlacedNode {
  id: string;
  parentId: string | null;
  depth: number;
  /** `root` for the centre node; otherwise the side its branch lives on. */
  side: Side | "root";
  /** Top-left corner and size, relative to the root's centre. */
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  colorIndex: number;
  hasChildren: boolean;
  collapsed: boolean;
  /** Descendants hidden by a collapse (all levels): what the "+N" pill shows. */
  hiddenCount: number;
}

export interface MindMapLayout {
  rootId: string | null;
  /** Visible nodes in tree order. */
  nodes: PlacedNode[];
  byId: Map<string, PlacedNode>;
  /** Tight bounds of every visible node, relative to the root's centre. */
  bounds: Rect;
}

// ---------------------------------------------------------------------------------------------------------
// tree helpers

export function indexChildren(nodes: readonly MindNodeData[]): Map<string | null, MindNodeData[]> {
  const known = new Set(nodes.map((node) => node.id));
  const map = new Map<string | null, MindNodeData[]>();
  for (const node of nodes) {
    const key = node.parentId !== null && known.has(node.parentId) ? node.parentId : null;
    const list = map.get(key);
    if (list) list.push(node); else map.set(key, [node]);
  }
  return map;
}

export const levelOf = (depth: number): "root" | "branch" | "leaf" => (depth === 0 ? "root" : depth === 1 ? "branch" : "leaf");

/**
 * The side of every level-1 branch. A stored `side` wins; branches without one alternate right, left, right...
 * (the model stores a side at creation, so collapsing or deleting a branch never makes its neighbours jump).
 */
export function resolveSides(level1: readonly MindNodeData[]): Map<string, Side> {
  const out = new Map<string, Side>();
  level1.forEach((node, index) => out.set(node.id, node.side === "left" || node.side === "right" ? node.side : index % 2 === 0 ? "right" : "left"));
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// measurement

const CHAR_WIDTH = 0.57; // average glyph width / font size for the UI sans at 500-600 weight
const MARKER_CHIP = 66; // compact semantic marker chip + gap, when a node has one

/** Text-only size estimate, used until the DOM reports a real one (and in tests). */
export function estimateSize(node: Pick<MindNodeData, "text" | "marker">, depth: number, metrics: LayoutMetrics = DEFAULT_METRICS): Size {
  const m = metrics[levelOf(depth)];
  const chrome = m.padX * 2 + m.border * 2 + (node.marker ? MARKER_CHIP : 0);
  const room = Math.max(24, m.maxWidth - chrome);
  const charW = m.font * CHAR_WIDTH;
  const words = (node.text || "New idea").split(/\s+/).filter(Boolean);
  let lines = 1;
  let line = 0;
  let widest = 0;
  for (const word of words) {
    const wordW = word.length * charW;
    const joined = line === 0 ? wordW : line + charW + wordW;
    if (joined <= room) { line = joined; } else {
      if (line > 0) lines += 1;
      // a word longer than a whole line breaks across lines
      const extra = Math.floor(Math.max(0, wordW - 1) / room);
      lines += extra;
      line = wordW - extra * room;
    }
    widest = Math.max(widest, Math.min(line, room));
  }
  return {
    w: Math.round(Math.min(m.maxWidth, Math.max(m.minWidth, widest + chrome))),
    h: Math.round(lines * m.lineHeight + m.padY * 2 + m.border * 2 + m.bar),
  };
}

// ---------------------------------------------------------------------------------------------------------
// layout

const gapX = (childDepth: number, metrics: LayoutMetrics) => metrics.gapX[Math.min(childDepth, 3) - 1];
const gapY = (childDepth: number, metrics: LayoutMetrics) => metrics.gapY[childDepth <= 1 ? 0 : 1];

/**
 * Bilateral tidy-tree layout.
 *
 * 1. Measure: a subtree's height is max(own height, sum of visible child subtree heights + sibling gaps), so
 *    siblings can never overlap whatever their descendants look like.
 * 2. Place: level-1 branches stack on the left and right of the root, each side centred on the root's vertical
 *    centre. Every deeper level continues outward in its branch's direction, and a parent sits at the midpoint of
 *    its first and last visible child (clamped inside its own block).
 * Collapsed nodes lay out as leaves and report how many descendants they hide.
 */
export function layoutMindMap(nodes: readonly MindNodeData[], options: LayoutOptions = {}): MindMapLayout {
  const metrics = options.metrics ?? DEFAULT_METRICS;
  const index = indexChildren(nodes);
  const root = (index.get(null) ?? [])[0];
  const empty: MindMapLayout = { rootId: null, nodes: [], byId: new Map(), bounds: { x: 0, y: 0, width: 0, height: 0 } };
  if (!root) return empty;

  const sizeOf = (node: MindNodeData, depth: number): Size => options.sizes?.get(node.id) ?? estimateSize(node, depth, metrics);
  const visited = new Set<string>();
  const childrenOf = (node: MindNodeData): MindNodeData[] => index.get(node.id) ?? [];
  const shownChildren = (node: MindNodeData): MindNodeData[] => (node.collapsed ? [] : childrenOf(node));
  const descendantCount = (node: MindNodeData, guard = new Set<string>()): number => {
    if (guard.has(node.id)) return 0;
    guard.add(node.id);
    return childrenOf(node).reduce((sum, child) => sum + 1 + descendantCount(child, guard), 0);
  };

  /** Where the connector line meets a node: its vertical middle, at every level. */
  const lineAt = (h: number, _depth: number) => h / 2;
  /** A vertical stack of subtrees: its height, and the midpoint of the first and last connector lines. */
  const stackOf = (kids: MindNodeData[], depth: number, guard: Set<string>) => {
    const gap = gapY(depth, metrics);
    let height = 0, first = 0, last = 0;
    kids.forEach((kid, i) => {
      const e = extent(kid, depth, guard);
      if (i) height += gap;
      last = height + e.up;
      if (!i) first = last;
      height += e.up + e.down;
    });
    return { height, mid: (first + last) / 2 };
  };
  const extentMemo = new Map<string, { up: number; down: number }>();
  /** How far a subtree reaches above and below its own connector line. */
  const extent = (node: MindNodeData, depth: number, guard = new Set<string>()): { up: number; down: number } => {
    const cached = extentMemo.get(node.id);
    if (cached) return cached;
    const h = sizeOf(node, depth).h;
    const own = { up: lineAt(h, depth), down: h - lineAt(h, depth) };
    if (guard.has(node.id)) return own;
    guard.add(node.id);
    const kids = shownChildren(node);
    if (kids.length) {
      const stack = stackOf(kids, depth + 1, guard);
      own.up = Math.max(own.up, stack.mid);
      own.down = Math.max(own.down, stack.height - stack.mid);
    }
    extentMemo.set(node.id, own);
    return own;
  };

  const placed: PlacedNode[] = [];
  const byId = new Map<string, PlacedNode>();
  const push = (node: PlacedNode) => { placed.push(node); byId.set(node.id, node); };

  const rootSize = sizeOf(root, 0);
  const rootPlaced: PlacedNode = {
    id: root.id, parentId: null, depth: 0, side: "root",
    x: -rootSize.w / 2, y: -rootSize.h / 2, w: rootSize.w, h: rootSize.h,
    color: ROOT_COLOR, colorIndex: -1, hasChildren: childrenOf(root).length > 0, collapsed: false, hiddenCount: 0,
  };
  push(rootPlaced);
  visited.add(root.id);

  /** Places `node` (and its visible subtree) with its inner edge at `inner`, inside the block starting at `top`. */
  const place = (node: MindNodeData, depth: number, side: Side, inner: number, top: number, color: string, colorIndex: number): void => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const { w, h } = sizeOf(node, depth);
    const line = top + extent(node, depth).up;
    const x = side === "right" ? inner : inner - w;
    const outer = side === "right" ? x + w : x;
    const kids = shownChildren(node).filter((kid) => !visited.has(kid.id));
    if (kids.length) {
      let cursor = line - stackOf(kids, depth + 1, new Set()).mid;
      const childInner = side === "right" ? outer + gapX(depth + 1, metrics) : outer - gapX(depth + 1, metrics);
      for (const kid of kids) {
        const e = extent(kid, depth + 1);
        place(kid, depth + 1, side, childInner, cursor, color, colorIndex);
        cursor += e.up + e.down + gapY(depth + 1, metrics);
      }
    }
    const collapsed = Boolean(node.collapsed) && childrenOf(node).length > 0;
    // Insert before its children so the output stays in tree order.
    const entry: PlacedNode = {
      id: node.id, parentId: node.parentId, depth, side, x, y: line - lineAt(h, depth), w, h, color, colorIndex,
      hasChildren: childrenOf(node).length > 0, collapsed, hiddenCount: collapsed ? descendantCount(node) : 0,
    };
    const at = placed.findIndex((p) => p.parentId === node.id);
    if (at >= 0) placed.splice(at, 0, entry); else placed.push(entry);
    byId.set(entry.id, entry);
  };

  const level1 = childrenOf(root);
  const sides = resolveSides(level1);
  const used = new Set(level1.map((n) => n.colorIndex).filter((n): n is number => Number.isInteger(n)));
  let fallbackColor = 0;
  const colorFor = (node: MindNodeData): number => {
    if (Number.isInteger(node.colorIndex)) return node.colorIndex as number;
    while (used.has(fallbackColor)) fallbackColor += 1;
    used.add(fallbackColor);
    return fallbackColor;
  };
  const colorIndexes = new Map(level1.map((node) => [node.id, colorFor(node)] as const));

  for (const side of ["right", "left"] as const) {
    const group = level1.filter((node) => sides.get(node.id) === side);
    if (!group.length) continue;
    const gap = gapY(1, metrics);
    let cursor = -stackOf(group, 1, new Set()).mid; // lines, not boxes, are centred on the root
    const inner = side === "right" ? rootPlaced.x + rootPlaced.w + gapX(1, metrics) : rootPlaced.x - gapX(1, metrics);
    for (const node of group) {
      const ci = colorIndexes.get(node.id) ?? 0;
      place(node, 1, side, inner, cursor, BRANCH_PALETTE[((ci % BRANCH_PALETTE.length) + BRANCH_PALETTE.length) % BRANCH_PALETTE.length], ci);
      const e = extent(node, 1);
      cursor += e.up + e.down + gap;
    }
  }

  applyManualOffsets(nodes, placed);

  const minX = Math.min(...placed.map((n) => n.x));
  const minY = Math.min(...placed.map((n) => n.y));
  const maxX = Math.max(...placed.map((n) => n.x + n.w));
  const maxY = Math.max(...placed.map((n) => n.y + n.h));
  return { rootId: root.id, nodes: placed, byId, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
}

/**
 * Applies the person's manual placement on top of the tidy layout. A node's final position is its automatic
 * position plus its own offset plus the offsets of every ancestor, so dragging a topic carries its sub-branch
 * with it and siblings keep their reserved slots (nothing reflows underneath the drag).
 */
function applyManualOffsets(data: readonly MindNodeData[], placed: PlacedNode[]): void {
  if (!data.some((n) => n.dx || n.dy)) return;
  const byId = new Map(data.map((n) => [n.id, n] as const));
  const memo = new Map<string, Point>();
  const total = (id: string, guard = new Set<string>()): Point => {
    const cached = memo.get(id);
    if (cached) return cached;
    const node = byId.get(id);
    if (!node || guard.has(id)) return { x: 0, y: 0 };
    guard.add(id);
    // the root has no offset of its own and never inherits one
    const up = node.parentId !== null && byId.has(node.parentId) ? total(node.parentId, guard) : { x: 0, y: 0 };
    const own = node.parentId === null ? { x: 0, y: 0 } : { x: Number(node.dx) || 0, y: Number(node.dy) || 0 };
    const out = { x: up.x + own.x, y: up.y + own.y };
    memo.set(id, out);
    return out;
  };
  for (const n of placed) {
    const shift = total(n.id);
    n.x += shift.x;
    n.y += shift.y;
  }
}

// ---------------------------------------------------------------------------------------------------------
// anchors + connectors

type Box = Pick<PlacedNode, "depth" | "side" | "x" | "y" | "w" | "h">;

/** Every node is a card, so connectors meet it at its vertical middle. */
const anchorY = (n: Box): number => n.y + n.h / 2;

/** Where a connector ENTERS a node: the edge that faces the root. */
export function innerAnchor(n: Box): Point {
  return { x: n.side === "left" ? n.x + n.w : n.x, y: anchorY(n) };
}

/** Where a connector LEAVES a node toward a child on `toSide`. The root has one outer edge per side. */
export function outerAnchor(n: Box, toSide: Side = n.side === "left" ? "left" : "right"): Point {
  return { x: toSide === "left" ? n.x : n.x + n.w, y: anchorY(n) };
}

/** The collapse badge sits just outside a parent's outer anchor. */
export function badgePoint(n: Box): Point {
  const p = outerAnchor(n);
  return { x: p.x + (n.side === "left" ? -BADGE_OFFSET : BADGE_OFFSET), y: p.y };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface ConnectorGeometry {
  /** Centre line, as a cubic Bézier: for hit-testing or a plain stroked render. */
  d: string;
  /** Closed, filled ribbon that tapers from `weight` at the parent to `weight * taper` at the child. */
  ribbon: string;
}

/**
 * Smooth S-curve between two anchors: both control handles are horizontal, so the curve leaves and enters
 * perpendicular to the node edges and never doubles back. Direction follows the sign of `to.x - from.x`.
 */
export function connectorGeometry(from: Point, to: Point, weight: number, taper: number = DEFAULT_TAPER): ConnectorGeometry {
  const dx = to.x - from.x;
  const dir = dx < 0 ? -1 : 1;
  const reach = Math.max(18, Math.abs(dx) * 0.5);
  const c1 = { x: from.x + dir * reach, y: from.y };
  const c2 = { x: to.x - dir * reach, y: to.y };
  const a = weight / 2;
  const b = Math.max(0.5, (weight * taper) / 2);
  const d = `M ${r1(from.x)} ${r1(from.y)} C ${r1(c1.x)} ${r1(c1.y)}, ${r1(c2.x)} ${r1(c2.y)}, ${r1(to.x)} ${r1(to.y)}`;
  // The sides run along the curve at a right angle to it: moved only up and down, a steep line shrank to a hair.
  const upper: string[] = [];
  const lower: string[] = [];
  for (let step = 0; step <= RIBBON_STEPS; step += 1) {
    const t = step / RIBBON_STEPS;
    const u = 1 - t;
    const at = (p0: number, p1: number, p2: number, p3: number) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    const slope = (p0: number, p1: number, p2: number, p3: number) => u * u * (p1 - p0) + 2 * u * t * (p2 - p1) + t * t * (p3 - p2);
    const sx = slope(from.x, c1.x, c2.x, to.x);
    const sy = slope(from.y, c1.y, c2.y, to.y);
    const half = (a + (b - a) * t) / (Math.hypot(sx, sy) || 1);
    const x = at(from.x, c1.x, c2.x, to.x);
    const y = at(from.y, c1.y, c2.y, to.y);
    upper.push(`${r2(x + sy * half)} ${r2(y - sx * half)}`);
    lower.push(`${r2(x - sy * half)} ${r2(y + sx * half)}`);
  }
  const ribbon = `M ${upper.join(" L ")} L ${lower.reverse().join(" L ")} Z`;
  return { d, ribbon };
}

export interface Connector extends ConnectorGeometry {
  /** The child node's id (a connector belongs to the node it leads to). */
  id: string;
  parentId: string;
  depth: number;
  color: string;
  weight: number;
}

/** One connector per non-root node whose parent is in `nodes`. Works on laid-out OR animated positions. */
export function buildConnectors(nodes: readonly PlacedNode[], taper: number = DEFAULT_TAPER): Connector[] {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const out: Connector[] = [];
  for (const node of nodes) {
    if (!node.parentId || node.side === "root") continue;
    const parent = byId.get(node.parentId);
    if (!parent) continue;
    const weight = connectorWeight(node.depth);
    out.push({
      id: node.id, parentId: parent.id, depth: node.depth, color: node.color, weight,
      ...connectorGeometry(outerAnchor(parent, node.side), innerAnchor(node), weight, taper),
    });
  }
  return out;
}
