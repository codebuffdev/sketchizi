/**
 * MindMapLayer: the interactive mind map surface for the Thinking Board.
 *
 * It renders inside the board's transformed `.tb-world` layer, so everything here is in WORLD coordinates and the
 * board's pan / zoom apply for free. Two sub-layers per map:
 *   - an SVG layer of tapered Bézier connectors (one filled ribbon per branch, coloured by its level-1 ancestor)
 *   - an HTML layer of nodes (root card, level-1 pills, level-2+ soft cards)
 *
 * Data flows one way: the board owns the maps, selection and editing state; this component renders them,
 * turns key presses and drops into new `MindMap[]` values via the pure model, and reports them with `onChange`.
 * Layout comes from `layoutMindMap`; positions are tweened here so edits, additions and collapses glide.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  BRANCH_PALETTE, DEFAULT_METRICS, buildConnectors, layoutMindMap, levelOf,
  type MindMapLayout, type PlacedNode, type Rect, type Size,
} from "./mindMapLayout.ts";
import {
  addChild, addSibling, cleanNodeText, childrenOf, deleteNode, descendantIds, findMapContaining, moveMap, nodeOf, rootOf,
  toggleCollapsed, updateNode, moveNode, ancestorIds, type DropWhere, branchToOutline, pasteOutline,
  placeNodeAt, hasManualPlacement, resetPlacement,
  type MarkerType, type MindMap, type MindNodeData,
} from "./mindMapModel.ts";
import { createPortal } from "react-dom";
import "./MindMapLayer.css";

/** Same payload the Brain dump panel puts on an HTML5 drag, and the board's own stage drop reads. */
export const BRAIN_DUMP_MIME = "application/x-sketchizi-scratch";

const MARKERS: Record<MarkerType, { label: string; color: string }> = {
  note: { label: "Note", color: "#64748b" },
  question: { label: "Question", color: "#d97706" },
  insight: { label: "Insight", color: "#059669" },
  hypothesis: { label: "Hypothesis", color: "#7c6bd6" },
};

const TWEEN_MS = 240;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

// ---------------------------------------------------------------------------------------------------------
// props

export interface MindMapLayerProps {
  maps: MindMap[];
  /** The selected node's id (ids are unique across maps), or null. */
  selectedId: string | null;
  /** The node being edited inline, or null. */
  editingId: string | null;
  /** Board zoom, so a root drag moves 1:1 with the pointer. */
  zoom: number;
  onSelect: (id: string | null) => void;
  onEditingChange: (id: string | null) => void;
  /** `commit` is one undo step; `live` updates without history (used inside a drag gesture). */
  onChange: (maps: MindMap[], mode?: "commit" | "live") => void;
  /** Wraps a continuous gesture (dragging a map) into a single undo step. */
  onGesture: (phase: "begin" | "end" | "cancel") => void;
  /** A Brain dump thought was dropped on a node: attach it there as a child branch. */
  onDropThought: (nodeId: string, thoughtId: string) => void;
  /** Ask the board to scroll a world rectangle into view (after keyboard growth or navigation). */
  onReveal?: (rect: Rect) => void;
  /** Pan the board by screen pixels (used while dragging near an edge). */
  onPan?: (dx: number, dy: number) => void;
  onNotice?: (message: string) => void;
  /** False while the board's tab is hidden: keyboard shortcuts are then ignored. Default true. */
  enabled?: boolean;
}

/** Keys the layer owns while a node is selected. The board checks the same list so it never swallows them first. */
export const MM_KEYS: ReadonlySet<string> = new Set(["Tab", "Enter", "Delete", "Backspace", " ", "F2", "/", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

// ---------------------------------------------------------------------------------------------------------
// animated layout

interface Shown extends PlacedNode { opacity: number }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const prefersReducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tweens node rectangles toward each new layout. New nodes grow out of their parent, removed nodes (a collapse)
 * slide into the nearest surviving ancestor and fade. Connectors are rebuilt from the animated rectangles every
 * frame, so they stay attached to the nodes throughout.
 */
function useTweenedNodes(layout: MindMapLayout, instant = false): Shown[] {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const shown = useRef<Map<string, Shown>>(new Map());
  const frame = useRef(0);

  useLayoutEffect(() => {
    window.cancelAnimationFrame(frame.current);
    const prev = shown.current;
    const targets = layout.byId;
    const snap = () => {
      shown.current = new Map(layout.nodes.map((n) => [n.id, { ...n, opacity: 1 }] as const));
      redraw();
    };
    // `instant`: a topic is being dragged by hand, so it must stay glued to the pointer instead of easing toward it.
    if (instant || prefersReducedMotion() || prev.size === 0) { snap(); return undefined; }

    interface Step { from: Shown; to: Shown }
    const steps = new Map<string, Step>();
    for (const target of layout.nodes) {
      const before = prev.get(target.id);
      if (before) { steps.set(target.id, { from: before, to: { ...target, opacity: 1 } }); continue; }
      // born: start collapsed into the parent
      const parent = target.parentId ? (prev.get(target.parentId) ?? targets.get(target.parentId)) : undefined;
      const origin = parent ? { x: parent.x + (parent.w - target.w) / 2, y: parent.y + (parent.h - target.h) / 2 } : { x: target.x, y: target.y };
      steps.set(target.id, { from: { ...target, ...origin, opacity: 0 }, to: { ...target, opacity: 1 } });
    }
    for (const gone of prev.values()) {
      if (targets.has(gone.id)) continue;
      // exiting: head for the nearest ancestor that still exists
      let anchor: Shown | PlacedNode | undefined = gone.parentId ? prev.get(gone.parentId) : undefined;
      while (anchor && !targets.has(anchor.id)) anchor = anchor.parentId ? prev.get(anchor.parentId) : undefined;
      const dest = anchor ? targets.get(anchor.id) : undefined;
      const to = dest ? { ...gone, x: dest.x + (dest.w - gone.w) / 2, y: dest.y + (dest.h - gone.h) / 2, opacity: 0 } : { ...gone, opacity: 0 };
      steps.set(gone.id, { from: gone, to });
    }

    const start = performance.now();
    const tick = () => {
      const t = Math.min(1, Math.max(0, (performance.now() - start) / TWEEN_MS));
      const e = easeOutCubic(t);
      const next = new Map<string, Shown>();
      for (const [id, { from, to }] of steps) {
        if (t >= 1 && !targets.has(id)) continue; // exiting nodes are dropped at the end
        next.set(id, { ...to, x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), w: lerp(from.w, to.w, e), h: lerp(from.h, to.h, e), opacity: lerp(from.opacity, to.opacity, e) });
      }
      shown.current = next;
      redraw();
      if (t < 1) frame.current = window.requestAnimationFrame(tick);
    };
    frame.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame.current);
  }, [layout]);

  // Render list: everything in the target layout (mounted immediately, even before the first tween frame) plus exiting nodes.
  const current = shown.current;
  const list: Shown[] = layout.nodes.map((n) => current.get(n.id) ?? { ...n, opacity: 0 });
  for (const node of current.values()) if (!layout.byId.has(node.id)) list.push(node);
  return list;
}

// ---------------------------------------------------------------------------------------------------------
// inline editor

type EditOutcome = { kind: "save" | "cancel" | "child" | "blur"; text: string };

function NodeEditor({ text, seed, onDone }: { text: string; seed?: string; onDone: (outcome: EditOutcome) => void }) {
  const [draft, setDraft] = useState(seed ?? text);
  const area = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    const node = area.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.setSelectionRange(seed ? node.value.length : 0, node.value.length);
  }, []);

  const finish = (kind: EditOutcome["kind"]) => {
    if (finished.current) return;
    finished.current = true;
    onDone({ kind, text: draftRef.current });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation(); // typing never reaches the node's shortcuts or the board's
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") { event.preventDefault(); finish("save"); }
    else if (event.key === "Escape") { event.preventDefault(); finish("cancel"); }
    else if (event.key === "Tab" && !event.shiftKey) { event.preventDefault(); finish("child"); }
    else if (event.key === "Tab") { event.preventDefault(); finish("save"); }
  };

  return (
    <span className="mm-label is-editing" data-nodrag="">
      <span className="mm-ghost" aria-hidden="true">{draft || " "}{"\u200b"}</span>
      <textarea
        ref={area}
        className="mm-edit"
        rows={1}
        value={draft}
        spellCheck={false}
        aria-label="Node text. Enter saves, Escape cancels"
        onChange={(event) => setDraft(event.target.value.replace(/\s*\n+\s*/g, " "))}
        onKeyDown={onKeyDown}
        onBlur={() => finish("blur")}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------
// one node

export type ToolbarAction = "find" | "child" | "sibling" | "edit" | "toggle" | "delete" | "tidy";

interface NodeActions {
  pointerDown: (event: ReactPointerEvent<HTMLElement>, id: string) => void;
  doubleClick: (id: string) => void;
  /** Runs a shortcut for the selected node. Returns true when the key was ours. */
  handleKey: (key: string, shift: boolean, id: string) => boolean;
  run: (kind: ToolbarAction, id: string) => void;
  focus: (id: string) => void;
  toggle: (id: string) => void;
  finishEdit: (id: string, outcome: EditOutcome) => void;
  dragOver: (event: DragEvent<HTMLElement>, id: string) => void;
  dragLeave: (id: string) => void;
  drop: (event: DragEvent<HTMLElement>, id: string) => void;
  color: (id: string, index: number) => void;
  seed: (id: string) => string | undefined;
  size: (id: string, w: number, h: number) => void;
  register: (id: string, el: HTMLElement | null) => void;
}

interface NodeViewProps {
  data: MindNodeData;
  shown: Shown;
  selected: boolean;
  editing: boolean;
  dropTarget: boolean;
  tabbable: boolean;
  actions: NodeActions;
}

const MindNodeView = memo(function MindNodeView({ data, shown, selected, editing, dropTarget, tabbable, actions }: NodeViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const id = data.id;
  const level = levelOf(shown.depth);
  const left = shown.side === "left";

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    actions.register(id, node);
    const report = () => actions.size(id, node.offsetWidth, node.offsetHeight);
    report();
    if (typeof ResizeObserver === "undefined") return () => actions.register(id, null);
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => { observer.disconnect(); actions.register(id, null); };
  }, [id, actions]);

  const marker = data.marker ? MARKERS[data.marker] : null;
  const label = data.text || "New idea";
  // Left-side nodes are pinned by their right (inner) edge so real text widths never detach a connector.
  // Whole-pixel positions keep the text on the pixel grid; fractional translates make it look soft.
  const transform = left ? `translate(${Math.round(shown.x + shown.w)}px, ${Math.round(shown.y)}px) translateX(-100%)` : `translate(${Math.round(shown.x)}px, ${Math.round(shown.y)}px)`;
  const cls = `mm-node is-${level}${selected ? " is-selected" : ""}${editing ? " is-editing" : ""}${dropTarget ? " is-drop" : ""}${shown.collapsed ? " is-collapsed" : ""}${left ? " is-left" : ""}`;

  return (
    <div
      ref={ref}
      className={cls}
      role="treeitem"
      aria-level={shown.depth + 1}
      aria-selected={selected}
      aria-expanded={shown.hasChildren && shown.depth > 0 ? !shown.collapsed : undefined}
      aria-label={`${marker ? `${marker.label}: ` : ""}${label}${shown.collapsed ? `, ${shown.hiddenCount} hidden` : ""}`}
      tabIndex={tabbable ? 0 : -1}
      data-mm-node={id}
      data-depth={shown.depth}
      style={{
        transform,
        opacity: shown.opacity < 1 ? Math.max(0, shown.opacity) : undefined,
        pointerEvents: shown.opacity < 0.6 ? "none" : undefined,
        ["--mm-c" as string]: shown.color,
        ["--mm-maxw" as string]: `${DEFAULT_METRICS[level].maxWidth}px`,
      }}
      onPointerDown={(event) => actions.pointerDown(event, id)}
      onDoubleClick={(event) => { event.stopPropagation(); actions.doubleClick(id); }}
      onFocus={() => actions.focus(id)}
      onDragOver={(event) => actions.dragOver(event, id)}
      onDragLeave={() => actions.dragLeave(id)}
      onDrop={(event) => actions.drop(event, id)}
    >
      {marker && <span className="mm-marker" style={{ ["--mk" as string]: marker.color }}>{marker.label}</span>}
      {editing
        ? <NodeEditor text={data.text} seed={actions.seed(id)} onDone={(outcome) => actions.finishEdit(id, outcome)} />
        : <span className={`mm-label${data.text ? "" : " is-empty"}`}>{label}</span>}
      {shown.depth > 0 && shown.hasChildren && (
        <button
          type="button"
          className={`mm-toggle${shown.collapsed ? " is-count" : ""}`}
          data-nodrag=""
          tabIndex={-1}
          aria-label={shown.collapsed ? `Expand branch (${shown.hiddenCount} hidden)` : "Collapse branch"}
          title={shown.collapsed ? `Expand (${shown.hiddenCount} hidden)` : "Collapse branch (/)"}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onClick={(event) => { event.stopPropagation(); actions.toggle(id); }}
        >{shown.collapsed ? `+${shown.hiddenCount}` : "\u2212"}</button>
      )}
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------
// one map

interface MapViewProps {
  map: MindMap;
  sizes: ReadonlyMap<string, Size>;
  selectedId: string | null;
  editingId: string | null;
  dropId: string | null;
  marks: ReadonlySet<string>;
  actions: NodeActions;
  zoom: number;
  /** True while a topic is being placed by hand: layout changes apply immediately (no easing). */
  placing: boolean;
}

const MindMapView = memo(function MindMapView({ map, sizes, selectedId, editingId, dropId, marks, actions, zoom, placing }: MapViewProps) {
  const layout = useMemo(() => layoutMindMap(map.nodes, { sizes }), [map.nodes, sizes]);
  const shown = useTweenedNodes(layout, placing);
  const dataById = useMemo(() => new Map(map.nodes.map((n) => [n.id, n] as const)), [map.nodes]);
  // Nodes that are fading out (a collapse or delete) are gone from the data but still drawn: remember their text.
  const remembered = useRef(new Map<string, MindNodeData>());
  dataById.forEach((value, key) => remembered.current.set(key, value));
  const live = new Set(shown.map((n) => n.id));
  remembered.current.forEach((_, key) => { if (!live.has(key)) remembered.current.delete(key); });
  const connectors = buildConnectors(shown);
  const opacityById = new Map(shown.map((n) => [n.id, n.opacity] as const));
  const hasSelection = selectedId !== null && dataById.has(selectedId);
  const root = rootOf(map);
  const picked = selectedId && !editingId ? shown.find((n) => n.id === selectedId && n.opacity > 0.9) : undefined;
  const pickedData = picked ? dataById.get(picked.id) : undefined;

  return (
    <div className="mm-map" style={{ left: map.x, top: map.y }} role="tree" aria-label={`Mind map: ${root?.text || "Central topic"}`}>
      <svg className="mm-links" width="1" height="1" aria-hidden="true">
        {connectors.map((c) => <path key={c.id} className="mm-link" d={c.ribbon} style={{ "--mm-c": c.color } as React.CSSProperties} opacity={Math.min(1, Math.max(0, opacityById.get(c.id) ?? 1))} />)}
      </svg>
      {shown.map((node) => {
        const data = dataById.get(node.id) ?? remembered.current.get(node.id) ?? { id: node.id, parentId: node.parentId, text: "" };
        return (
          <MindNodeView
            key={node.id}
            data={data}
            shown={node}
            selected={selectedId === node.id || marks.has(node.id)}
            editing={editingId === node.id}
            dropTarget={dropId === node.id}
            tabbable={selectedId === node.id || (!hasSelection && node.depth === 0)}
            actions={actions}
          />
        );
      })}
      {picked && pickedData && (
        <div
          className="mm-toolbar"
          role="toolbar"
          aria-label="Node actions"
          data-nodrag=""
          style={{ left: picked.x + picked.w / 2, top: picked.y - 10 / zoom, transform: `translate(-50%, -100%) scale(${1 / zoom})` }}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <button type="button" tabIndex={-1} title="Add child (Tab)" onClick={() => actions.run("child", picked.id)}>{picked.depth === 0 ? "+ Branch" : "+ Child"}</button>
          {picked.depth > 0 && <button type="button" tabIndex={-1} title="Add sibling below (Enter)" onClick={() => actions.run("sibling", picked.id)}>+ Sibling</button>}
          <button type="button" tabIndex={-1} title="Edit text (Space)" onClick={() => actions.run("edit", picked.id)}>Edit</button>
          {picked.depth > 0 && picked.hasChildren && <button type="button" tabIndex={-1} title="Collapse or expand (/)" onClick={() => actions.run("toggle", picked.id)}>{picked.collapsed ? "Expand" : "Collapse"}</button>}
          <button type="button" tabIndex={-1} title="Find a topic (Ctrl+F)" onClick={() => actions.run("find", picked.id)}>Find</button>
          {hasManualPlacement(map, picked.id) && (
            <button type="button" tabIndex={-1} title={picked.depth === 0 ? "Re-arrange every topic automatically" : "Snap this branch back to the automatic layout"} onClick={() => actions.run("tidy", picked.id)}>{picked.depth === 0 ? "Tidy up" : "Reset position"}</button>
          )}
          {picked.depth === 1 && BRANCH_PALETTE.map((color, i) => (
            <button key={color} type="button" tabIndex={-1} className="mm-swatch" style={{ background: color }} title={`Branch colour ${i + 1}`} aria-label={`Branch colour ${i + 1}`} onClick={() => actions.color(picked.id, i)} />
          ))}
          <button type="button" tabIndex={-1} className="is-danger" title="Delete (Del)" onClick={() => actions.run("delete", picked.id)}>{picked.depth === 0 ? "Delete map" : "Delete"}</button>
        </div>
      )}
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------
// layer

type Direction = "up" | "down" | "left" | "right";

export default memo(function MindMapLayer(props: MindMapLayerProps) {
  const { maps, selectedId, editingId } = props;
  const [sizes, setSizes] = useState<ReadonlyMap<string, Size>>(new Map());
  const [dropId, setDropId] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set()); // extra topics picked with Shift+click
  const marksRef = useRef(marks);
  marksRef.current = marks;
  useEffect(() => { setMarks(new Set()); }, [selectedId]);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);
  const latest = useRef(props);
  latest.current = props;
  const sizesRef = useRef(sizes);
  sizesRef.current = sizes;
  const elements = useRef(new Map<string, HTMLElement>());
  const fresh = useRef<string | null>(null); // a node created this edit session; discarded if left empty
  const reveal = useRef<string | null>(null);
  const typed = useRef<{ id: string; char: string } | null>(null);
  const pendingSizes = useRef(new Map<string, Size>());
  const sizeFrame = useRef(0);

  // ---- measured sizes, batched to one state update per frame ----
  const reportSize = useCallback((id: string, w: number, h: number) => {
    const known = sizesRef.current.get(id);
    if (known && Math.abs(known.w - w) < 0.75 && Math.abs(known.h - h) < 0.75) return;
    pendingSizes.current.set(id, { w, h });
    if (sizeFrame.current) return;
    sizeFrame.current = window.requestAnimationFrame(() => {
      sizeFrame.current = 0;
      const next = new Map(sizesRef.current);
      pendingSizes.current.forEach((size, key) => next.set(key, size));
      pendingSizes.current.clear();
      setSizes(next);
    });
  }, []);
  useEffect(() => () => window.cancelAnimationFrame(sizeFrame.current), []);

  // ---- keep keyboard focus on the selected node (not while its text is being edited) ----
  useLayoutEffect(() => {
    if (!selectedId || editingId) return;
    const el = elements.current.get(selectedId);
    const active = document.activeElement;
    const typing = active instanceof Element && Boolean(active.closest("input, textarea, select, [contenteditable='true']"));
    if (el && active !== el && !typing) el.focus({ preventScroll: true });
  }, [selectedId, editingId]);

  // ---- bring a freshly created / keyboard-selected node into view ----
  useLayoutEffect(() => {
    const id = reveal.current;
    if (!id || !props.onReveal) return;
    const map = findMapContaining(maps, id);
    if (!map) return;
    const placed = layoutMindMap(map.nodes, { sizes }).byId.get(id);
    if (!placed) return;
    reveal.current = null;
    props.onReveal({ x: map.x + placed.x - 24, y: map.y + placed.y - 24, width: placed.w + 48, height: placed.h + 48 });
  }, [maps, sizes, props.onReveal]);

  /** The selected and Shift+clicked topics of one map, without the root or anything already inside another. */
  const groupOf = (map: MindMap, id: string): string[] => {
    const all = new Set([id, ...marksRef.current, ...(latest.current.selectedId ? [latest.current.selectedId] : [])]);
    const inside = new Set([...all].flatMap((n) => descendantIds(map, n)));
    return map.nodes.filter((n) => n.parentId !== null && all.has(n.id) && !inside.has(n.id)).map((n) => n.id);
  };

  const actions = useMemo<NodeActions>(() => {
    const L = () => latest.current;
    const mapFor = (id: string) => findMapContaining(L().maps, id);
    const replace = (next: MindMap | null, mapId: string, mode: "commit" | "live" = "commit") => {
      const list = L().maps;
      L().onChange(next ? list.map((m) => (m.id === mapId ? next : m)) : list.filter((m) => m.id !== mapId), mode);
    };
    const select = (id: string | null, revealIt = false) => { if (revealIt && id) reveal.current = id; L().onSelect(id); };

    const create = (id: string, kind: "child" | "sibling", seed?: { map: MindMap }) => {
      const map = seed?.map ?? mapFor(id);
      if (!map) return;
      const result = kind === "child" ? addChild(map, id) : addSibling(map, id);
      if (!result.ok) return;
      fresh.current = result.node.id;
      L().onGesture("begin"); // adding and naming a topic is one undo step
      replace(result.map, map.id);
      reveal.current = result.node.id;
      L().onSelect(result.node.id);
      L().onEditingChange(result.node.id);
    };

    const navigate = (id: string, dir: Direction) => {
      const map = mapFor(id);
      if (!map) return;
      const layout = layoutMindMap(map.nodes, { sizes: sizesRef.current });
      const here = layout.byId.get(id);
      if (!here) return;
      const centre = (n: PlacedNode) => n.y + n.h / 2;
      const closest = (list: PlacedNode[]) => [...list].sort((a, b) => Math.abs(centre(a) - centre(here)) - Math.abs(centre(b) - centre(here)))[0];
      const visibleChildren = layout.nodes.filter((n) => n.parentId === id);
      if (dir === "up" || dir === "down") {
        if (here.side === "root") return;
        const peers = layout.nodes.filter((n) => n.side === here.side && n.depth === here.depth && n.id !== id && (dir === "up" ? centre(n) < centre(here) : centre(n) > centre(here)));
        const pick = [...peers].sort((a, b) => (dir === "up" ? centre(b) - centre(a) : centre(a) - centre(b)))[0];
        if (pick) select(pick.id, true);
        return;
      }
      // Left / Right move along the tree: toward the root first, away from it (into children) the other way.
      const outward: Direction = here.side === "left" ? "left" : "right";
      if (here.side === "root") {
        const pick = closest(visibleChildren.filter((n) => n.side === dir));
        if (pick) select(pick.id, true);
        return;
      }
      if (dir === outward) {
        if (here.collapsed) { replace(toggleCollapsed(map, id, false), map.id); return; }
        const pick = closest(visibleChildren);
        if (pick) select(pick.id, true);
        return;
      }
      if (here.parentId) select(here.parentId, true);
    };

    const remove = (id: string) => {
      const map = mapFor(id);
      if (!map) return;
      if (marksRef.current.size) {
        const next = groupOf(map, id).reduce((acc, n) => deleteNode(acc, n).map ?? acc, map);
        replace(next, map.id);
        setMarks(new Set());
        select(rootOf(next)?.id ?? null);
        return;
      }
      const result = deleteNode(map, id);
      if (result.map === null) {
        replace(null, map.id);
        L().onEditingChange(null);
        L().onSelect(null);
        L().onNotice?.("Mind map deleted. Ctrl+Z brings it back.");
        return;
      }
      replace(result.map, map.id);
      L().onEditingChange(null);
      select(result.nextId, true);
    };

    /**
     * Drag a topic (with its whole sub-branch, or every Shift-picked topic):
     *  - release it ON another topic and it is re-parented there (top / bottom edge = before / after, middle = child);
     *  - release it anywhere else and it STAYS where you dropped it (a manual offset on top of the tidy layout).
     * Hold Alt to skip re-parenting and always just place it. Esc cancels. The whole gesture is one undo step.
     */
    const dragBranch = (x0: number, y0: number, id: string) => {
      const source = elements.current.get(id);
      const stage = source?.closest(".tb-stage")?.getBoundingClientRect();
      let moved = false, frame = 0, x = x0, y = y0, lastX = x0, lastY = y0, alt = false;
      let ids: string[] = [];
      let flagged: string[] = [];
      let base: MindMap | null = null; // the map as it was when the drag began
      const starts = new Map<string, { x: number; y: number }>(); // each dragged topic's top-left at the start (map space)
      const travel = { x: 0, y: 0 }; // how far the pointer has dragged, in world pixels (includes edge auto-pan)
      let drop: { el: HTMLElement; id: string; where: DropWhere; side: "left" | "right" } | null = null;
      const clear = () => { if (drop) delete drop.el.dataset.drop; drop = null; };
      const aim = () => {
        clear();
        if (alt) return; // Alt = place freely, never re-parent
        const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-mm-node]");
        const target = el?.dataset.mmNode;
        const map = mapFor(id);
        if (!el || !target || !map || !nodeOf(map, target) || flagged.includes(target)) return;
        const box = el.getBoundingClientRect();
        const ry = (y - box.top) / box.height;
        const where: DropWhere = el.dataset.depth === "0" ? "child" : ry < 0.3 ? "before" : ry > 0.7 ? "after" : "child";
        drop = { el, id: target, where, side: x < box.left + box.width / 2 ? "left" : "right" };
        el.dataset.drop = where;
      };
      /** Live placement: every dragged topic sits at its start position plus the distance travelled. */
      const follow = () => {
        if (!base) return;
        const sizes = sizesRef.current;
        const next = ids.reduce((acc, n) => {
          const from = starts.get(n);
          return from ? placeNodeAt(acc, n, from.x + travel.x, from.y + travel.y, { sizes }) : acc;
        }, base);
        replace(next, base.id, "live");
      };
      // Pans the board while the pointer rests near an edge of the stage; the topic stays under the pointer.
      const scroll = () => {
        frame = window.requestAnimationFrame(scroll);
        if (!stage) return;
        const push = (p: number, lo: number, hi: number) => (p < lo + 56 ? 12 : p > hi - 56 ? -12 : 0);
        const dx = push(x, stage.left, stage.right), dy = push(y, stage.top, stage.bottom);
        if (dx || dy) {
          const z = L().zoom || 1;
          L().onPan?.(dx, dy);
          travel.x -= dx / z; travel.y -= dy / z;
          follow();
          aim();
        }
      };
      const start = () => {
        const map = mapFor(id);
        if (!map) return;
        moved = true;
        base = map;
        ids = groupOf(map, id);
        const here = layoutMindMap(map.nodes, { sizes: sizesRef.current });
        ids.forEach((n) => { const p = here.byId.get(n); if (p) starts.set(n, { x: p.x, y: p.y }); });
        // Everything that travels with the drag is ignored by hit-testing, so the topic under the pointer is always a real target.
        flagged = ids.flatMap((n) => [n, ...descendantIds(map, n)]);
        flagged.forEach((n) => { const el = elements.current.get(n); if (el) el.dataset.dragging = ""; });
        L().onGesture("begin");
        setPlacing(true);
        frame = window.requestAnimationFrame(scroll);
      };
      const onMove = (e: PointerEvent) => {
        x = e.clientX; y = e.clientY; alt = e.altKey;
        if (!moved && Math.hypot(x - x0, y - y0) < 5) return;
        if (!moved) start();
        if (!base) return;
        const z = L().zoom || 1;
        travel.x += (x - lastX) / z; travel.y += (y - lastY) / z;
        lastX = x; lastY = y;
        follow();
        aim();
      };
      const finish = (apply: boolean) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onEsc, true);
        window.cancelAnimationFrame(frame);
        flagged.forEach((n) => { const el = elements.current.get(n); if (el) delete el.dataset.dragging; });
        const hit = drop;
        clear();
        if (!moved || !base) return;
        setPlacing(false);
        if (!apply) { L().onGesture("cancel"); return; } // snaps everything back, no undo entry
        if (hit) {
          const order = hit.where === "after" ? [...ids].reverse() : ids;
          const next = order.reduce((acc, n) => moveNode(acc, n, hit.id, hit.where, hit.side), base);
          replace(next, base.id); // re-parented: laid out afresh under its new parent
        }
        // else: the live placement already on the board is the result
        L().onGesture("end");
      };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);
      const onEsc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") finish(false); };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onEsc, true);
    };

    return {
      register: (id, el) => { if (el) elements.current.set(id, el); else elements.current.delete(id); },
      size: reportSize,
      color: (id, index) => { const map = mapFor(id); if (map) { const next = updateNode(map, id, { colorIndex: index }); if (next !== map) replace(next, map.id); } },
      seed: (id) => (typed.current?.id === id ? typed.current.char : undefined),
      focus: (id) => { if (L().selectedId !== id) L().onSelect(id); },

      pointerDown: (event, id) => {
        if (event.button !== 0) return;
        if ((event.target as HTMLElement).closest("textarea")) return;
        event.stopPropagation();
        const picked = L().selectedId;
        if (event.shiftKey && picked && !L().editingId && mapFor(picked)?.nodes.some((n) => n.id === id)) {
          event.preventDefault();
          if (id !== picked) setMarks((m) => { const next = new Set(m); if (!next.delete(id)) next.add(id); return next; });
          return;
        }
        const grouped = marksRef.current.size > 0 && (id === picked || marksRef.current.has(id));
        if (grouped) event.preventDefault();
        else { setMarks(new Set()); if (picked !== id) L().onSelect(id); }
        if (L().editingId && L().editingId !== id) L().onEditingChange(null);
        const map = mapFor(id);
        if (!map || L().editingId === id) return;
        if (rootOf(map)?.id !== id) { dragBranch(event.clientX, event.clientY, id); return; }
        // Dragging the root moves the whole map; a click just selects.
        const start = { x: event.clientX, y: event.clientY, moved: false };
        let last = { x: event.clientX, y: event.clientY };
        const onMove = (e: PointerEvent) => {
          if (!start.moved) {
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 3) return;
            start.moved = true;
            L().onGesture("begin");
          }
          const current = findMapContaining(L().maps, id);
          if (!current) return;
          const z = L().zoom || 1;
          replace(moveMap(current, (e.clientX - last.x) / z, (e.clientY - last.y) / z), current.id, "live");
          last = { x: e.clientX, y: e.clientY };
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (start.moved) L().onGesture("end");
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      },

      doubleClick: (id) => { L().onSelect(id); L().onEditingChange(id); },

      handleKey: (key, shift, id) => {
        const map = mapFor(id);
        if (!map) return false;
        switch (key) {
          case "Tab":
            if (shift) { const parent = nodeOf(map, id)?.parentId; if (parent) select(parent, true); } else create(id, "child");
            return true;
          case "Enter": create(id, "sibling"); return true;
          case " ": case "F2": L().onEditingChange(id); return true;
          case "Delete": case "Backspace": remove(id); return true;
          case "/": actions.toggle(id); return true;
          case "ArrowUp": navigate(id, "up"); return true;
          case "ArrowDown": navigate(id, "down"); return true;
          case "ArrowLeft": navigate(id, "left"); return true;
          case "ArrowRight": navigate(id, "right"); return true;
          default:
            if (key.length !== 1) return false;
            typed.current = { id, char: key };
            L().onEditingChange(id);
            return true;
        }
      },

      run: (kind, id) => {
        if (kind === "find") setFinding(true);
        else if (kind === "child") create(id, "child");
        else if (kind === "sibling") create(id, "sibling");
        else if (kind === "edit") L().onEditingChange(id);
        else if (kind === "toggle") actions.toggle(id);
        else if (kind === "tidy") { const map = mapFor(id); if (map) { const next = resetPlacement(map, id); if (next !== map) replace(next, map.id); } }
        else remove(id);
      },

      toggle: (id) => {
        const map = mapFor(id);
        if (!map) return;
        const node = nodeOf(map, id);
        if (!node || !childrenOf(map, id).length) return;
        const collapsing = !node.collapsed;
        replace(toggleCollapsed(map, id), map.id);
        // A selection inside a branch that just disappeared moves to the branch itself.
        const sel = L().selectedId;
        if (collapsing && sel && descendantIds(map, id).includes(sel)) L().onSelect(id);
      },

      finishEdit: (id, outcome) => {
        typed.current = null;
        const map = mapFor(id);
        const wasFresh = fresh.current === id;
        if (wasFresh) fresh.current = null;
        L().onEditingChange(null);
        if (!map) return;
        const node = nodeOf(map, id);
        if (!node) return;
        const text = cleanNodeText(outcome.text);
        const isRoot = node.parentId === null;

        // Cancelling, or leaving a brand-new node empty, discards it instead of leaving a blank bubble behind.
        if ((outcome.kind === "cancel" || !text) && wasFresh && !node.text && !isRoot) {
          const result = deleteNode(map, id);
          L().onGesture("cancel"); // as if it was never added: no undo entry
          if (outcome.kind !== "blur") L().onSelect(result.nextId);
          return;
        }
        let next = outcome.kind !== "cancel" && text ? updateNode(map, id, { text }) : map;
        if (outcome.kind === "child") {
          const grown = addChild(next, id);
          if (grown.ok) {
            if (next !== map) replace(next, map.id);
            if (wasFresh) L().onGesture("end");
            fresh.current = grown.node.id;
            L().onGesture("begin");
            reveal.current = grown.node.id;
            replace(grown.map, map.id);
            L().onSelect(grown.node.id);
            L().onEditingChange(grown.node.id);
            return;
          }
        }
        if (next !== map) replace(next, map.id);
        if (wasFresh) L().onGesture("end");
        // Focus returns to the node so Tab / Enter keep flowing. A blur means the person clicked elsewhere: leave selection to that click.
        if (outcome.kind !== "blur") L().onSelect(id);
      },

      dragOver: (event, id) => {
        if (!event.dataTransfer.types.includes(BRAIN_DUMP_MIME)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setDropId((current) => (current === id ? current : id));
      },
      dragLeave: (id) => setDropId((current) => (current === id ? null : current)),
      drop: (event, id) => {
        const thoughtId = event.dataTransfer.getData(BRAIN_DUMP_MIME);
        if (!thoughtId) return;
        event.preventDefault();
        event.stopPropagation(); // the board's stage drop would otherwise also turn it into a loose card
        setDropId(null);
        L().onDropThought(id, thoughtId);
      },
    };
  }, [reportSize]);

  // Safety net: never leave an undo gesture open if the editor goes away without finishing.
  useEffect(() => {
    if (fresh.current && fresh.current !== editingId) { fresh.current = null; latest.current.onGesture("end"); }
  }, [editingId]);

  // Copy / cut / paste branches with the system clipboard.
  useEffect(() => {
    const onClipboard = (event: globalThis.ClipboardEvent) => {
      const L = latest.current;
      const id = L.selectedId;
      if (L.enabled === false || !id || L.editingId || !event.clipboardData) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role=dialog], .tb-drawer")) return;
      if (event.type !== "paste" && window.getSelection()?.isCollapsed === false) return; // highlighted page text wins
      const map = findMapContaining(L.maps, id);
      if (!map) return;
      const put = (next: MindMap) => L.onChange(L.maps.map((m) => (m.id === map.id ? next : m)), "commit");
      if (event.type === "paste") {
        const result = pasteOutline(map, id, event.clipboardData.getData("text/plain"));
        if (!result.firstId) return;
        put(result.map);
        reveal.current = result.firstId;
        L.onSelect(result.firstId);
        L.onNotice?.(`Pasted ${result.count} ${result.count === 1 ? "topic" : "topics"}.`);
      } else {
        const group = marksRef.current.size ? groupOf(map, id) : [id];
        event.clipboardData.setData("text/plain", group.map((n) => branchToOutline(map, n)).join("\n"));
        if (event.type === "cut" && nodeOf(map, id)?.parentId) {
          const next = group.reduce((acc, n) => deleteNode(acc, n).map ?? acc, map);
          put(next);
          setMarks(new Set());
          L.onSelect(rootOf(next)?.id ?? null);
        } else L.onNotice?.("Branch copied.");
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const types = ["copy", "cut", "paste"] as const;
    types.forEach((type) => window.addEventListener(type, onClipboard, true));
    return () => types.forEach((type) => window.removeEventListener(type, onClipboard, true));
  }, []);

  // Save the open editor BEFORE a click elsewhere re-renders and unmounts it (an unmount fires no blur).
  useEffect(() => {
    const onDown = (event: globalThis.PointerEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.classList.contains("mm-edit") && event.target !== active) active.blur();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);

  // Ctrl/Cmd+F finds a topic while one is selected; otherwise the browser's own find still works.
  useEffect(() => {
    const onFind = (event: globalThis.KeyboardEvent) => {
      const L = latest.current;
      if (L.enabled === false || !L.selectedId || L.editingId || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setFinding(true);
    };
    window.addEventListener("keydown", onFind, true);
    return () => window.removeEventListener("keydown", onFind, true);
  }, []);

  const needle = query.trim().toLowerCase();
  const hits = finding && needle ? maps.flatMap((m) => m.nodes.filter((n) => n.text.toLowerCase().includes(needle)).map((n) => n.id)) : [];
  /** Selects a match, opening any collapsed parents on the way. */
  const jump = (index: number) => {
    if (!hits.length) return;
    const at = (index + hits.length) % hits.length;
    setHit(at);
    const id = hits[at];
    let map = findMapContaining(maps, id);
    if (!map) return;
    const before = map;
    for (const parent of ancestorIds(map, id).slice(1)) map = toggleCollapsed(map, parent, false);
    if (map !== before) props.onChange(maps.map((m) => (m.id === before.id ? (map as MindMap) : m)), "commit");
    props.onSelect(id);
    const placed = layoutMindMap(map.nodes, { sizes }).byId.get(id);
    if (placed) props.onReveal?.({ x: map.x + placed.x - 80, y: map.y + placed.y - 80, width: placed.w + 160, height: placed.h + 160 });
  };

  // Shortcuts follow the SELECTION, not DOM focus, so a lost focus (a toolbar click, a popover closing) never kills Tab / Enter / Delete.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const L = latest.current;
      if (L.enabled === false || !L.selectedId || L.editingId) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !(MM_KEYS.has(event.key) || event.key.length === 1)) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target) {
        if (target.closest("input, textarea, select, [contenteditable='true']")) return; // typing is never ours
        if (target.closest("[role=dialog], .tb-menu, .tb-drawer, .tb-modal-backdrop")) return;
        if (target.closest("button, a, [role=menuitem]") && !target.closest("[data-mm-node]")) return; // Enter / Space on some other button
      }
      if (!actions.handleKey(event.key, event.shiftKey, L.selectedId)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [actions]);

  if (!maps.length) return null;
  return (
    <>
      {finding && props.enabled !== false && createPortal(
        <div className={`mm-find${document.querySelector(".tb-root.is-light") ? " is-light" : ""}`} role="search" onPointerDown={(event) => event.stopPropagation()}>
          <svg className="mm-find-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
          <input
            autoFocus
            className="mm-find-input"
            value={query}
            placeholder="Find a topic"
            aria-label="Find a topic"
            onChange={(event) => { setQuery(event.target.value); setHit(-1); }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") { event.preventDefault(); jump(hit < 0 ? 0 : hit + (event.shiftKey ? -1 : 1)); }
              if (event.key === "Escape") setFinding(false);
            }}
          />
          {needle
            ? <span className={`mm-find-count${hits.length ? "" : " is-empty"}`}>{hits.length ? `${Math.max(0, hit) + 1}/${hits.length}` : "No match"}</span>
            : <kbd className="mm-find-kbd">Esc</kbd>}
          <button type="button" aria-label="Close search" className="mm-find-close" onClick={() => setFinding(false)}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>,
        document.body,
      )}
      {maps.map((map) => (
        <MindMapView
          key={map.id}
          map={map}
          sizes={sizes}
          selectedId={selectedId}
          editingId={editingId}
          dropId={dropId}
          marks={marks}
          actions={actions}
          zoom={props.zoom || 1}
          placing={placing}
        />
      ))}
    </>
  );
});
