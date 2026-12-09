import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CLUSTER_COLORS, CLUSTER_COLOR_IDS, EDGE_LABEL_PRESETS, MAX_ZOOM, MIN_ZOOM, SEMANTIC_TYPES, SEMANTIC_TYPE_IDS, TEMPLATES,
  addCard, addCluster, addEdge, addScratch, assignClusters, bezierBetween, cardsToTaskInputs, clusterMemberIds, createHistory, deleteCards,
  deleteCluster, deleteEdge, dropAllScratch, dropScratch, duplicateScratch, parseScratchTag, scratchType, updateScratch, duplicateCards, edgeGeometry, fitViewport, insertTemplate, moveCards, moveCluster, normalizeBoard,
  normalizeTag, parseBody, pickAnchors, pushHistory, redo, removeScratch, screenToWorld, spawnChild, spawnSibling, taskProgress,
  toMarkdownOutline, toggleCheckbox, undo, unresolvedQuestions, updateCard, updateCluster, updateEdge, worldToScreen, zoomAt,
} from "./thinkingModel.js";
import { taskActions } from "../tasks/useTaskStore.js";
import "./thinking.css";

const SAVE_DEBOUNCE_MS = 400;
const LINK_DRAG_THRESHOLD = 24;
const DRAWER_WIDTH = 372;
const THINKING_PROMPTS = [
  "What am I assuming here?",
  "What would prove this wrong?",
  "What is the smallest next step?",
  "Who is affected, and how?",
  "What am I avoiding?",
];
const MOD_LABEL = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl";
const TOP_INSET = 112; // top bar (60px offset + ~40px bar) plus breathing room: new and fitted content stays below it
const BOTTOM_INSET = 84; // zoom pill / tool dock row
const SIDE_INSET = 16;
const RIGHT_RAIL_INSET = 64; // the app's right-hand header rail (desktop) so content is not tucked behind it
const SIDES = ["top", "right", "bottom", "left"];

// Calls always reach the latest handlers while the object identity stays fixed, so memoised cards never re-render
// just because a parent callback was recreated.
function useStable(handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  return useMemo(() => new Proxy({}, { get: (_, key) => (...args) => ref.current[key](...args) }), []);
}

const Icon = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const ICONS = {
  select: <path d="m5 3 14 8-6 2-2 6L5 3Z" />,
  card: <><rect x="4" y="5" width="16" height="14" rx="2.5" /><path d="M12 9.5v5M9.5 12h5" /></>,
  cluster: <rect x="3.5" y="4.5" width="17" height="15" rx="3.5" strokeDasharray="3 3" />,
  connect: <><circle cx="6" cy="7" r="2.4" /><circle cx="18" cy="17" r="2.4" /><path d="M8.2 8.2c4 .5 3 6.5 7.6 7.5" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>,
  drawer: <><rect x="3.5" y="4" width="17" height="16" rx="2.5" /><path d="M14.5 4v16" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M5.5 15.5v-9a2 2 0 0 1 2-2h9" /></>,
  grip: <><circle cx="9" cy="6" r="1.1" /><circle cx="15" cy="6" r="1.1" /><circle cx="9" cy="12" r="1.1" /><circle cx="15" cy="12" r="1.1" /><circle cx="9" cy="18" r="1.1" /><circle cx="15" cy="18" r="1.1" /></>,
  place: <><path d="M12 3v18M3 12h18" /><path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" /></>,
  trash: <><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l.8 12h9.4l.8-12" /></>,
  todo: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" /></>,
  tag: <><path d="M4 12.5V5a1 1 0 0 1 1-1h7.5l7.5 7.5-8.5 8.5L4 12.5Z" /><circle cx="8.5" cy="8.5" r="1.1" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  frame: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /><path d="M10.5 7h3a2 2 0 0 1 2 2v4.5" /></>,
  export: <><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 14v4.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V14" /></>,
};

// ---------------------------------------------------------------------------------------------------------------------
// Card

const Card = memo(function Card({ card, selected, editing, linkable, openQuestion, actions }) {
  const rootRef = useRef(null);
  const titleRef = useRef(null);
  const bodyRef = useRef(null);
  const type = SEMANTIC_TYPES[card.type];
  const progress = useMemo(() => taskProgress(card.body), [card.body]);
  const lines = useMemo(() => parseBody(card.body), [card.body]);

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const report = () => actions.measure(card.id, node.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [card.id, actions]);

  useEffect(() => {
    const node = editing === "title" ? titleRef.current : editing === "body" ? bodyRef.current : null;
    if (!node) return;
    node.focus({ preventScroll: true });
    const end = node.value.length;
    if (editing === "title") node.select(); else node.setSelectionRange(end, end);
  }, [editing]);

  return (
    <div
      ref={rootRef}
      className={`tb-card is-${card.type}${selected ? " is-selected" : ""}${editing ? " is-editing" : ""}${linkable ? " is-linkable" : ""}`}
      data-card={card.id}
      style={{ left: card.x, top: card.y, width: card.width, "--accent": card.color || type.color }}
      onPointerDown={(event) => actions.cardPointerDown(event, card.id)}
      onDoubleClick={(event) => actions.cardDoubleClick(event, card.id)}
    >
      <div className="tb-card-head">
        <button type="button" className="tb-pill" data-nodrag="" tabIndex={-1} title={`${type.label}. Click to change the type (or press 1-4)`} aria-label={`Card type: ${type.label}. Click to change`}
          onClick={() => actions.cycleType(card.id)}>{type.label}</button>
        {openQuestion && <span className="tb-open" title="No insight or hypothesis linked yet">Open</span>}
        {progress.total > 0 && <span className="tb-progress">{progress.done}/{progress.total}</span>}
      </div>
      <input
        ref={titleRef}
        className="tb-card-title"
        value={card.title}
        placeholder="Untitled"
        readOnly={editing !== "title"}
        tabIndex={editing === "title" ? 0 : -1}
        data-nodrag={editing === "title" ? "" : undefined}
        aria-label="Card title"
        onChange={(event) => actions.patchCard(card.id, { title: event.target.value })}
        onFocus={actions.beginEdit}
        onBlur={() => actions.endEdit(card.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); actions.edit(card.id, "body"); }
          else if (event.key === "Escape") { event.stopPropagation(); actions.stopEditing(); }
        }}
      />
      {editing === "body" ? (
        <textarea
          ref={bodyRef}
          className="tb-card-body-input"
          data-nodrag=""
          value={card.body}
          rows={Math.max(3, card.body.split("\n").length)}
          placeholder="Write freely. “- [ ]” makes a checklist."
          aria-label="Card body"
          onChange={(event) => actions.patchCard(card.id, { body: event.target.value })}
          onFocus={actions.beginEdit}
          onBlur={() => actions.endEdit(card.id)}
          onKeyDown={(event) => {
            if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key === "Enter")) { event.stopPropagation(); actions.stopEditing(); }
          }}
        />
      ) : card.body.trim() ? (
        <div className="tb-card-body">
          {lines.map((line) => {
            if (line.kind === "blank") return <div key={line.index} className="tb-gap" />;
            if (line.kind === "check") {
              return (
                <label key={line.index} className={`tb-check${line.checked ? " is-done" : ""}`} data-nodrag="">
                  <input type="checkbox" checked={line.checked} onChange={() => actions.toggleCheck(card.id, line.index)} />
                  <span>{line.text}</span>
                </label>
              );
            }
            if (line.kind === "bullet") return <div key={line.index} className="tb-bullet"><i aria-hidden="true" />{line.text}</div>;
            return <p key={line.index}>{line.text}</p>;
          })}
        </div>
      ) : null}
      {card.tags.length > 0 && (
        <div className="tb-tags">
          {card.tags.map((tag) => (
            <span key={tag} className="tb-tag">#{tag}
              {selected && <button type="button" data-nodrag="" aria-label={`Remove tag ${tag}`} onClick={() => actions.removeTag(card.id, tag)}>×</button>}
            </span>
          ))}
        </div>
      )}
      {SIDES.map((side) => (
        <button key={side} type="button" tabIndex={-1} className={`tb-handle is-${side}`} data-nodrag="" aria-label={`Drag to connect from the ${side} edge`}
          onPointerDown={(event) => actions.handlePointerDown(event, card.id, side)} />
      ))}
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Cluster

const Cluster = memo(function Cluster({ cluster, count, actions }) {
  const color = CLUSTER_COLORS[cluster.color];
  return (
    <div className="tb-cluster" style={{ left: cluster.x, top: cluster.y, width: cluster.width, height: cluster.height, "--cl": color }}>
      <div className="tb-cluster-head" onPointerDown={(event) => actions.clusterPointerDown(event, cluster.id)}>
        <button type="button" className="tb-cluster-dot" data-nodrag="" aria-label={`Cluster colour: ${cluster.color}. Click to change`} title="Change colour" onClick={() => actions.cycleClusterColor(cluster.id)} />
        <input
          className="tb-cluster-title"
          data-nodrag=""
          value={cluster.title}
          placeholder="Name this cluster"
          aria-label="Cluster title"
          style={{ width: `${Math.max(12, cluster.title.length + 2)}ch` }}
          onChange={(event) => actions.patchCluster(cluster.id, { title: event.target.value })}
          onFocus={actions.beginEdit}
          onBlur={() => actions.endEdit(null)}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") { event.stopPropagation(); event.currentTarget.blur(); } }}
        />
        <span className="tb-cluster-count">{count} {count === 1 ? "card" : "cards"}</span>
        <button type="button" className="tb-cluster-x" data-nodrag="" aria-label="Delete cluster (cards stay)" title="Delete cluster (cards stay)" onClick={() => actions.removeCluster(cluster.id)}>
          <Icon size={13}>{ICONS.close}</Icon>
        </button>
      </div>
      <div className="tb-cluster-resize" data-nodrag="" onPointerDown={(event) => actions.clusterResizeDown(event, cluster.id)} aria-hidden="true" />
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Main component

export default function ThinkingBoard({
  board: storedBoard, active = true, isDarkTheme = true, storageLabel = "This device",
  onChange,
}) {
  const initial = useMemo(() => normalizeBoard(storedBoard), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [board, setBoardState] = useState(initial);
  const [view, setViewState] = useState(initial.viewport);
  const [selected, setSelectedState] = useState([]);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [editing, setEditing] = useState(null); // { id, field }
  const [tool, setTool] = useState("select");
  const [connectFrom, setConnectFrom] = useState(null);
  const [link, setLink] = useState(null); // live connector being dragged from a handle
  const [edgeMenu, setEdgeMenu] = useState(null);
  const [tagDraft, setTagDraft] = useState(null);
  // Open by default only where there is room; on narrow screens it would cover the canvas.
  const [drawerOpen, setDrawerOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 1200);
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const [menu, setMenu] = useState(null); // "frameworks" | "export"
  const [dismissedEmpty, setDismissedEmpty] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);
  const [notice, setNotice] = useState("");
  const [, setSaveState] = useState("saved");
  const [, setHistoryTick] = useState(0);

  const stageRef = useRef(null);
  const sizeRef = useRef({ width: 1000, height: 640 });
  const boardRef = useRef(board);
  const viewRef = useRef(view);
  const selectedRef = useRef(selected);
  const historyRef = useRef(createHistory());
  const gestureRef = useRef(null);
  const editDepthRef = useRef(0);
  const measureQueue = useRef(new Map());
  const measureFrame = useRef(0);
  const saveTimer = useRef(0);
  const dirtyRef = useRef(false);
  const noticeTimer = useRef(0);
  const propsRef = useRef({});
  propsRef.current = { onChange };

  const setSelected = useCallback((ids) => { selectedRef.current = ids; setSelectedState(ids); }, []);
  const setView = useCallback((next) => { viewRef.current = next; setViewState(next); dirtyRef.current = true; scheduleSave(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- persistence: local state is authoritative while the board is open; the tab gets a debounced copy ----
  const flushSave = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = 0;
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    propsRef.current.onChange?.({ ...boardRef.current, viewport: viewRef.current });
    setSaveState("saved");
  }, []);
  function scheduleSave() {
    setSaveState("saving");
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flushSave, SAVE_DEBOUNCE_MS);
  }
  useEffect(() => {
    const onHide = () => flushSave();
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("pagehide", onHide); flushSave(); };
  }, [flushSave]);

  const setBoard = useCallback((next) => {
    boardRef.current = next;
    setBoardState(next);
    dirtyRef.current = true;
    scheduleSave();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Records an undo step, then applies. Inside a gesture (drag, text edit) the whole gesture is one step instead. */
  const commit = useCallback((updater) => {
    const current = boardRef.current;
    const next = typeof updater === "function" ? updater(current) : updater;
    if (!next || next === current) return current;
    if (!gestureRef.current) {
      historyRef.current = pushHistory(historyRef.current, current);
      setHistoryTick((n) => n + 1);
    }
    setBoard(next);
    return next;
  }, [setBoard]);

  const beginGesture = useCallback(() => { if (!gestureRef.current) gestureRef.current = boardRef.current; }, []);
  const endGesture = useCallback(() => {
    const start = gestureRef.current;
    gestureRef.current = null;
    if (start && start !== boardRef.current) {
      historyRef.current = pushHistory(historyRef.current, start);
      setHistoryTick((n) => n + 1);
    }
  }, []);

  const flash = useCallback((message) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 3200);
  }, []);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const doUndo = useCallback(() => {
    gestureRef.current = null;
    const result = undo(historyRef.current, boardRef.current);
    if (result.board === boardRef.current) return;
    historyRef.current = result.history;
    setBoard(result.board);
    setSelected(selectedRef.current.filter((id) => result.board.cards.some((card) => card.id === id)));
    setEditing(null); setSelectedEdge(null); setHistoryTick((n) => n + 1);
  }, [setBoard, setSelected]);
  const doRedo = useCallback(() => {
    gestureRef.current = null;
    const result = redo(historyRef.current, boardRef.current);
    if (result.board === boardRef.current) return;
    historyRef.current = result.history;
    setBoard(result.board);
    setEditing(null); setSelectedEdge(null); setHistoryTick((n) => n + 1);
  }, [setBoard]);

  // ---- stage size ----
  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const update = () => { sizeRef.current = { width: node.clientWidth, height: node.clientHeight }; };
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // First open of an empty board: put the origin at the centre of the stage, not its corner.
  useLayoutEffect(() => {
    const stored = storedBoard?.viewport;
    if (!initial.cards.length && !initial.clusters.length && (!stored || (stored.panX === 0 && stored.panY === 0))) {
      setView({ ...viewRef.current, panX: sizeRef.current.width / 2 - 130, panY: sizeRef.current.height / 2 - 120 });
      dirtyRef.current = false; window.clearTimeout(saveTimer.current); setSaveState("saved");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- wheel: ctrl/cmd + wheel (and trackpad pinch) zooms at the cursor, plain wheel pans ----
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const onWheel = (event) => {
      if (event.target.closest?.(".tb-card-body-input, .tb-drawer, .tb-menu")) return;
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const current = viewRef.current;
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0025));
        setView(zoomAt(current, factor, event.clientX - rect.left, event.clientY - rect.top));
      } else {
        const scale = event.deltaMode === 1 ? 16 : 1;
        setView({ ...current, panX: current.panX - event.deltaX * scale, panY: current.panY - event.deltaY * scale });
      }
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [setView]);

  // ---- helpers ----
  const stagePoint = useCallback((clientX, clientY) => {
    const rect = stageRef.current.getBoundingClientRect();
    return screenToWorld(viewRef.current, clientX - rect.left, clientY - rect.top);
  }, []);
  /** The part of the stage that is actually free: below the top bar, clear of the dock, the rail and the open drawer. */
  const visibleRect = useCallback(() => {
    const { width, height } = sizeRef.current;
    const rail = width >= 1025 ? RIGHT_RAIL_INSET : SIDE_INSET;
    const right = width - (drawerOpenRef.current ? DRAWER_WIDTH + rail + SIDE_INSET : rail);
    const left = SIDE_INSET;
    const top = Math.min(TOP_INSET, height * 0.3);
    const bottom = height - BOTTOM_INSET;
    return { left, top, width: Math.max(240, right - left), height: Math.max(160, bottom - top) };
  }, []);
  /** World-space centre of the free part of the stage, so "new card/cluster" lands where the person is looking. */
  const centerPoint = useCallback(() => {
    const r = visibleRect();
    return screenToWorld(viewRef.current, r.left + r.width / 2, r.top + r.height / 2);
  }, [visibleRect]);
  /** Pans (and zooms out if needed) so a world-space rectangle is fully inside the free part of the stage. */
  const revealRect = useCallback((rect) => {
    const r = visibleRect();
    const current = viewRef.current;
    const x0 = rect.x * current.zoom + current.panX; const y0 = rect.y * current.zoom + current.panY;
    const x1 = x0 + rect.width * current.zoom; const y1 = y0 + rect.height * current.zoom;
    if (x0 >= r.left && y0 >= r.top && x1 <= r.left + r.width && y1 <= r.top + r.height) return;
    const zoom = Math.min(current.zoom, Math.max(MIN_ZOOM, Math.min((r.width - 48) / rect.width, (r.height - 48) / rect.height)));
    setView({ zoom, panX: r.left + r.width / 2 - (rect.x + rect.width / 2) * zoom, panY: r.top + r.height / 2 - (rect.y + rect.height / 2) * zoom });
  }, [setView, visibleRect]);

  const createCardAt = useCallback((x, y, extra = {}) => {
    const created = addCard(boardRef.current, { x, y, ...extra });
    commit(created.board);
    setSelected([created.card.id]);
    setSelectedEdge(null);
    setEditing({ id: created.card.id, field: "title" });
    return created.card;
  }, [commit, setSelected]);

  const newCardAtCenter = useCallback(() => {
    const c = centerPoint();
    createCardAt(c.x - 130, c.y - 56);
  }, [centerPoint, createCardAt]);

  const newClusterAtCenter = useCallback(() => {
    const c = centerPoint();
    // avoidOverlap: the model slides the new zone to the nearest free space instead of stacking it on another cluster.
    const created = addCluster(boardRef.current, { x: c.x - 220, y: c.y - 160, avoidOverlap: true });
    commit(created.board);
    revealRect(created.cluster);
  }, [centerPoint, commit, revealRect]);

  // Fit frames the content in the part of the stage that is free (below the top bar, clear of the drawer and rail).
  const fit = useCallback(() => {
    const r = visibleRect();
    const fitted = fitViewport(boardRef.current, r.width, r.height);
    setView({ ...fitted, panX: fitted.panX + r.left, panY: fitted.panY + r.top });
  }, [setView, visibleRect]);

  const insertFramework = useCallback((templateId) => {
    const c = centerPoint();
    commit(insertTemplate(boardRef.current, templateId, c.x - 520, c.y - 60));
    setMenu(null); setDismissedEmpty(true);
    window.requestAnimationFrame(fit);
  }, [centerPoint, commit, fit]);

  const zoomBy = useCallback((factor) => {
    const { width, height } = sizeRef.current;
    setView(zoomAt(viewRef.current, factor, width / 2, height / 2));
  }, [setView]);

  const deleteSelection = useCallback(() => {
    if (selectedEdge) { commit((b) => deleteEdge(b, selectedEdge)); setSelectedEdge(null); return; }
    const ids = selectedRef.current;
    if (!ids.length) return;
    commit((b) => deleteCards(b, ids));
    setSelected([]); setEditing(null);
  }, [commit, selectedEdge, setSelected]);

  const sendToTodo = useCallback(() => {
    const chosen = selectedRef.current.length
      ? boardRef.current.cards.filter((card) => selectedRef.current.includes(card.id))
      : boardRef.current.cards.filter((card) => card.type === "hypothesis" || card.type === "insight");
    const inputs = cardsToTaskInputs(chosen);
    if (!inputs.length) { flash("Select cards, or add a hypothesis or insight, to send to Todo."); return; }
    inputs.forEach((input) => taskActions.addTask({ ...input, notes: input.notes ? `${input.notes}\n\nFrom Thinking Board “${boardRef.current.title}”` : `From Thinking Board “${boardRef.current.title}”` }));
    flash(`Added ${inputs.length} ${inputs.length === 1 ? "task" : "tasks"} to Todo.`);
    setMenu(null);
  }, [flash]);

  const copyOutline = useCallback(async () => {
    const markdown = toMarkdownOutline(boardRef.current);
    try { await navigator.clipboard.writeText(markdown); flash("Outline copied as Markdown. Paste it into a Page."); }
    catch { flash("Could not reach the clipboard. Allow clipboard access and try again."); }
    setMenu(null);
  }, [flash]);

  // ---- pointer: pan, drag, link, resize ----
  const trackPointer = useCallback((event, { move, up }) => {
    const onMove = (e) => move(e);
    const onUp = (e) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      up(e);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  const handlers = {
    // ---- stage ----
    stagePointerDown(event) {
      if (event.button !== 0 && event.button !== 1) return;
      if (event.target.closest("[data-card], .tb-cluster-head, .tb-cluster-resize, .tb-edge-hit, .tb-edge-label, .tb-toolbar, .tb-menu")) return;
      setMenu(null); setEdgeMenu(null); setTagDraft(null);
      const start = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY, moved: false };
      setPanning(true);
      trackPointer(event, {
        move: (e) => {
          const dx = e.clientX - start.x; const dy = e.clientY - start.y;
          if (!start.moved && Math.hypot(dx, dy) < 3) return;
          start.moved = true;
          setView({ ...viewRef.current, panX: start.panX + dx, panY: start.panY + dy });
        },
        up: () => {
          setPanning(false);
          if (!start.moved) {
            setSelected([]); setSelectedEdge(null); setEditing(null); setConnectFrom(null);
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          }
        },
      });
    },
    stageDoubleClick(event) {
      if (event.target.closest("[data-card], .tb-cluster-head, .tb-edge-hit, .tb-edge-label, .tb-toolbar, .tb-menu")) return;
      const p = stagePoint(event.clientX, event.clientY);
      createCardAt(p.x - 130, p.y - 24);
    },
    stageDrop(event) {
      const id = event.dataTransfer.getData("application/x-sketchizi-scratch");
      if (!id) return;
      event.preventDefault();
      const p = stagePoint(event.clientX, event.clientY);
      const dropped = dropScratch(boardRef.current, id, p.x - 130, p.y - 24);
      if (dropped.card) { commit(dropped.board); setSelected([dropped.card.id]); }
    },

    // ---- cards ----
    cardPointerDown(event, id) {
      if (event.button !== 0) return;
      if (event.target.closest("[data-nodrag]")) return;
      event.stopPropagation();
      setMenu(null); setEdgeMenu(null); setTagDraft(null);
      if (tool === "connect") { handlers.connectClick(id); return; }
      let ids = selectedRef.current;
      if (event.shiftKey) ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      else if (!ids.includes(id)) ids = [id];
      setSelected(ids); setSelectedEdge(null);
      if (editing && editing.id !== id) setEditing(null);
      if (!ids.includes(id)) return;
      const drag = { x: event.clientX, y: event.clientY, moved: false, ids };
      trackPointer(event, {
        move: (e) => {
          const dxs = e.clientX - drag.x; const dys = e.clientY - drag.y;
          if (!drag.moved) {
            if (Math.hypot(dxs, dys) < 3) return;
            drag.moved = true; beginGesture(); setDragging(true);
          }
          const zoom = viewRef.current.zoom;
          setBoard(moveCards(boardRef.current, drag.ids, dxs / zoom, dys / zoom));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => {
          if (drag.moved) { setBoard(assignClusters(boardRef.current, drag.ids)); endGesture(); setDragging(false); }
        },
      });
    },
    cardDoubleClick(event, id) {
      if (tool === "connect") return;
      event.stopPropagation();
      setSelected([id]);
      setEditing({ id, field: event.target.closest(".tb-card-body, .tb-card-body-input") ? "body" : "title" });
    },
    edit(id, field) { setEditing({ id, field }); },
    stopEditing() { setEditing(null); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
    beginEdit() { editDepthRef.current += 1; beginGesture(); },
    endEdit() {
      editDepthRef.current = Math.max(0, editDepthRef.current - 1);
      window.setTimeout(() => { if (editDepthRef.current === 0) { endGesture(); } }, 0);
      setEditing((current) => (current && document.activeElement && document.activeElement.closest?.("[data-card]")?.dataset.card === current.id ? current : null));
    },
    patchCard(id, patch) { setBoard(updateCard(boardRef.current, id, patch)); },
    patchCluster(id, patch) { setBoard(updateCluster(boardRef.current, id, patch)); },
    toggleCheck(id, lineIndex) {
      const card = boardRef.current.cards.find((c) => c.id === id);
      if (card) commit((b) => updateCard(b, id, { body: toggleCheckbox(card.body, lineIndex) }));
    },
    /** Click on the type pill: Note -> Question -> Insight -> Hypothesis -> Note. */
    cycleType(id) {
      const card = boardRef.current.cards.find((c) => c.id === id);
      if (!card) return;
      const next = SEMANTIC_TYPE_IDS[(SEMANTIC_TYPE_IDS.indexOf(card.type) + 1) % SEMANTIC_TYPE_IDS.length];
      commit((b) => updateCard(b, id, { type: next }));
      setSelected([id]); setSelectedEdge(null);
    },
    removeTag(id, tag) {
      const card = boardRef.current.cards.find((c) => c.id === id);
      if (card) commit((b) => updateCard(b, id, { tags: card.tags.filter((t) => t !== tag) }));
    },
    measure(id, height) {
      measureQueue.current.set(id, height);
      if (measureFrame.current) return;
      measureFrame.current = window.requestAnimationFrame(() => {
        measureFrame.current = 0;
        let next = boardRef.current;
        for (const [cardId, h] of measureQueue.current) {
          const card = next.cards.find((c) => c.id === cardId);
          if (card && Math.abs(card.height - h) > 1) next = updateCard(next, cardId, { height: h });
        }
        measureQueue.current.clear();
        if (next !== boardRef.current) { boardRef.current = next; setBoardState(next); }
      });
    },

    // ---- connectors ----
    connectClick(id) {
      if (!connectFrom) { setConnectFrom(id); setSelected([id]); return; }
      if (connectFrom === id) { setConnectFrom(null); return; }
      const result = addEdge(boardRef.current, connectFrom, id);
      if (result.edge) { if (result.reason !== "duplicate") commit(result.board); setSelectedEdge(result.edge.id); setSelected([]); }
      setConnectFrom(null);
    },
    handlePointerDown(event, id, side) {
      if (event.button !== 0) return;
      event.stopPropagation(); event.preventDefault();
      const source = boardRef.current.cards.find((c) => c.id === id);
      if (!source) return;
      const origin = { x: event.clientX, y: event.clientY };
      const p0 = stagePoint(event.clientX, event.clientY);
      setLink({ sourceId: id, side, x: p0.x, y: p0.y, targetId: null });
      trackPointer(event, {
        move: (e) => {
          const p = stagePoint(e.clientX, e.clientY);
          const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-card]")?.dataset.card || null;
          setLink({ sourceId: id, side, x: p.x, y: p.y, targetId: under && under !== id ? under : null });
        },
        up: (e) => {
          setLink(null);
          const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-card]")?.dataset.card || null;
          if (under && under !== id) {
            const result = addEdge(boardRef.current, id, under);
            if (result.edge) { if (result.reason !== "duplicate") commit(result.board); setSelectedEdge(result.edge.id); setSelected([]); }
            return;
          }
          if (!under && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > LINK_DRAG_THRESHOLD) {
            // Released on empty canvas: grow a new connected card right there.
            const p = stagePoint(e.clientX, e.clientY);
            const made = addCard(boardRef.current, { x: p.x - 130, y: p.y - 24 });
            const linked = addEdge(made.board, id, made.card.id);
            commit(linked.board);
            setSelected([made.card.id]); setEditing({ id: made.card.id, field: "title" });
          }
        },
      });
    },
    edgeClick(id) { setSelectedEdge(id); setSelected([]); setEditing(null); setEdgeMenu(null); },
    edgeOpenMenu(id) { setSelectedEdge(id); setSelected([]); setEditing(null); setEdgeMenu(id); },
    /** A single click on a connector's label selects it AND opens the relationship options; clicking again closes them. */
    edgeToggleMenu(id) { setSelectedEdge(id); setSelected([]); setEditing(null); setEdgeMenu((open) => (open === id ? null : id)); },

    // ---- clusters ----
    clusterPointerDown(event, id) {
      if (event.button !== 0 || event.target.closest("[data-nodrag]")) return;
      event.stopPropagation();
      setMenu(null); setEdgeMenu(null);
      const drag = { x: event.clientX, y: event.clientY, moved: false };
      trackPointer(event, {
        move: (e) => {
          const dxs = e.clientX - drag.x; const dys = e.clientY - drag.y;
          if (!drag.moved) { if (Math.hypot(dxs, dys) < 3) return; drag.moved = true; beginGesture(); setDragging(true); }
          const zoom = viewRef.current.zoom;
          setBoard(moveCluster(boardRef.current, id, dxs / zoom, dys / zoom));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => { if (drag.moved) { endGesture(); setDragging(false); } },
      });
    },
    clusterResizeDown(event, id) {
      if (event.button !== 0) return;
      event.stopPropagation(); event.preventDefault();
      const drag = { x: event.clientX, y: event.clientY };
      beginGesture();
      trackPointer(event, {
        move: (e) => {
          const zoom = viewRef.current.zoom;
          const cluster = boardRef.current.clusters.find((c) => c.id === id);
          if (!cluster) return;
          setBoard(updateCluster(boardRef.current, id, { width: cluster.width + (e.clientX - drag.x) / zoom, height: cluster.height + (e.clientY - drag.y) / zoom }));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => { setBoard(assignClusters(boardRef.current)); endGesture(); },
      });
    },
    cycleClusterColor(id) {
      const cluster = boardRef.current.clusters.find((c) => c.id === id);
      if (!cluster) return;
      const next = CLUSTER_COLOR_IDS[(CLUSTER_COLOR_IDS.indexOf(cluster.color) + 1) % CLUSTER_COLOR_IDS.length];
      commit((b) => updateCluster(b, id, { color: next }));
    },
    removeCluster(id) { commit((b) => deleteCluster(b, id)); },
  };
  const actions = useStable(handlers);

  // ---- keyboard (capture phase so hidden-canvas shortcuts and app-level handlers never see board keys) ----
  const keyState = useRef({});
  keyState.current = { active, tool, selectedEdge, editing };
  useEffect(() => {
    const onKey = (event) => {
      const state = keyState.current;
      if (!state.active) return;
      const target = event.target;
      const typing = target instanceof Element && Boolean(target.closest("input:not([type=checkbox]), textarea, select, [contenteditable='true']"));
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const own = (fn) => { event.preventDefault(); event.stopPropagation(); fn(); };

      if (event.key === "Escape") {
        if (typing) return;
        if (state.tool === "connect" || connectFromRef.current) { own(() => { setConnectFrom(null); setTool("select"); }); return; }
        own(() => { setSelected([]); setSelectedEdge(null); setEdgeMenu(null); setMenu(null); setTagDraft(null); });
        return;
      }
      if (typing) return;
      if (target instanceof Element && target.closest("[role=dialog], .tb-menu, .tb-drawer")) return;
      if (mod && key === "z") return own(event.shiftKey ? doRedo : doUndo);
      if (mod && key === "y") return own(doRedo);
      if (mod && key === "d") return own(() => { if (selectedRef.current.length) { const copy = duplicateCards(boardRef.current, selectedRef.current); commit(copy.board); setSelected(copy.cards.map((c) => c.id)); } });
      if (mod && key === "a") return own(() => setSelected(boardRef.current.cards.map((c) => c.id)));
      if (mod || event.altKey) return;
      if (!event.shiftKey && key === "b") return own(() => setDrawerOpen((open) => !open));
      if (event.key === "Delete" || event.key === "Backspace") return own(deleteSelection);
      if (event.key === "Tab" && selectedRef.current.length === 1) {
        return own(() => {
          const result = spawnChild(boardRef.current, selectedRef.current[0]);
          if (!result.card) return;
          commit(result.board); setSelected([result.card.id]); setEditing({ id: result.card.id, field: "title" });
        });
      }
      if (event.key === "Enter" && selectedRef.current.length === 1) {
        return own(() => {
          const result = spawnSibling(boardRef.current, selectedRef.current[0]);
          if (!result.card) return;
          commit(result.board); setSelected([result.card.id]); setEditing({ id: result.card.id, field: "title" });
        });
      }
      if (event.key === "F2" && selectedRef.current.length === 1) return own(() => setEditing({ id: selectedRef.current[0], field: "title" }));
      if (/^[1-4]$/.test(event.key) && !event.shiftKey && selectedRef.current.length) {
        return own(() => {
          const type = SEMANTIC_TYPE_IDS[Number(event.key) - 1];
          const ids = new Set(selectedRef.current);
          commit((b) => b.cards.reduce((acc, card) => (ids.has(card.id) ? updateCard(acc, card.id, { type }) : acc), b));
        });
      }
      if (event.shiftKey && event.key === "!") return own(fit);
      if (event.shiftKey) return;
      if (key === "v") return own(() => { setTool("select"); setConnectFrom(null); });
      if (key === "n") return own(newCardAtCenter);
      if (key === "c") return own(newClusterAtCenter);
      if (key === "l") return own(() => setTool((t) => { setConnectFrom(null); return t === "connect" ? "select" : "connect"; }));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [commit, deleteSelection, doRedo, doUndo, fit, newCardAtCenter, newClusterAtCenter, setSelected]);
  const connectFromRef = useRef(null);
  connectFromRef.current = connectFrom;

  useEffect(() => { if (tool !== "connect") setConnectFrom(null); }, [tool]);

  // ---- derived ----
  const cardsById = useMemo(() => new Map(board.cards.map((card) => [card.id, card])), [board.cards]);
  const [queueFilter, setQueueFilter] = useState("all");
  const queueCounts = useMemo(() => board.scratchpad.reduce((acc, item) => { const t = scratchType(item); acc[t] = (acc[t] || 0) + 1; return acc; }, {}), [board.scratchpad]);
  const visibleQueue = useMemo(() => (queueFilter === "all" ? board.scratchpad : board.scratchpad.filter((item) => scratchType(item) === queueFilter)), [board.scratchpad, queueFilter]);
  const boardOutline = useMemo(() => [...board.cards].sort((a, b) => a.y - b.y || a.x - b.x), [board.cards]);
  const typeCounts = useMemo(() => board.cards.reduce((acc, card) => { acc[card.type] = (acc[card.type] || 0) + 1; return acc; }, {}), [board.cards]);
  const openQuestions = useMemo(() => unresolvedQuestions(board), [board.cards, board.edges]); // eslint-disable-line react-hooks/exhaustive-deps
  const openIds = useMemo(() => new Set(openQuestions.map((card) => card.id)), [openQuestions]);
  const counts = useMemo(() => {
    const map = new Map();
    board.cards.forEach((card) => { if (card.clusterId) map.set(card.clusterId, (map.get(card.clusterId) || 0) + 1); });
    return map;
  }, [board.cards]);
  const edgeGeoms = useMemo(() => board.edges.map((edge) => ({ edge, geometry: edgeGeometry(board, edge) })).filter((item) => item.geometry), [board]);
  // The action bar (with the type picker) stays up while a card is being edited, so a new card's type can be chosen right away.
  const single = selected.length === 1 && !dragging ? cardsById.get(selected[0]) : null;
  const isEmpty = !board.cards.length && !board.clusters.length;
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;
  const zoomPercent = Math.round(view.zoom * 100);

  const focusCard = (card) => {
    const { width, height } = sizeRef.current;
    const zoom = Math.max(view.zoom, 0.8);
    setView({ zoom, panX: width / 2 - (card.x + card.width / 2) * zoom, panY: height / 2 - (card.y + card.height / 2) * zoom });
    setSelected([card.id]);
  };
  const nextOpenQuestion = () => {
    if (!openQuestions.length) return;
    const index = openQuestions.findIndex((card) => card.id === selected[0]);
    focusCard(openQuestions[(index + 1) % openQuestions.length]);
  };

  // Dragging inside the native colour picker fires many changes; they count as one undo step.
  const colorTimer = useRef(0);
  const finishColorPick = useCallback(() => { window.clearTimeout(colorTimer.current); colorTimer.current = 0; endGesture(); }, [endGesture]);
  const pickColor = useCallback((id, color) => {
    beginGesture();
    setBoard(updateCard(boardRef.current, id, { color }));
    window.clearTimeout(colorTimer.current);
    colorTimer.current = window.setTimeout(finishColorPick, 700);
  }, [beginGesture, finishColorPick, setBoard]);
  useEffect(() => () => window.clearTimeout(colorTimer.current), []);

  const submitTag = () => {
    const tag = normalizeTag(tagDraft);
    if (tag && single) commit((b) => updateCard(b, single.id, { tags: [...single.tags, tag] }));
    setTagDraft(null);
  };

  const linkGeometry = useMemo(() => {
    if (!link) return null;
    const source = cardsById.get(link.sourceId);
    if (!source) return null;
    const target = link.targetId ? cardsById.get(link.targetId) : null;
    if (target) return bezierBetween(...Object.values(pickAnchors(source, target)));
    const anchors = {
      top: { x: source.x + source.width / 2, y: source.y, side: "top" }, right: { x: source.x + source.width, y: source.y + source.height / 2, side: "right" },
      bottom: { x: source.x + source.width / 2, y: source.y + source.height, side: "bottom" }, left: { x: source.x, y: source.y + source.height / 2, side: "left" },
    };
    const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" }[link.side];
    return bezierBetween(anchors[link.side], { x: link.x, y: link.y, side: opposite });
  }, [link, cardsById]);

  const toolbarPos = single ? worldToScreen(view, single.x + single.width / 2, single.y) : null;
  const menuEdge = edgeMenu ? edgeGeoms.find((item) => item.edge.id === edgeMenu) : null;
  const menuPos = menuEdge ? worldToScreen(view, menuEdge.geometry.mid.x, menuEdge.geometry.mid.y) : null;

  const showHint = tool === "connect" || link;

  return (
    <div className={`tb-root ${isDarkTheme ? "is-dark" : "is-light"}`} data-testid="thinking-board" aria-label="Thinking Board">
      {/* top bar */}
      <header className="tb-topbar">
        <div className="tb-topbar-center">
          <div className="tb-menu-wrap">
            <button type="button" className={`tb-btn${menu === "frameworks" ? " is-on" : ""}`} aria-haspopup="menu" aria-expanded={menu === "frameworks"} onClick={() => setMenu(menu === "frameworks" ? null : "frameworks")}>
              <Icon size={15}>{ICONS.frame}</Icon>Frameworks
            </button>
            {menu === "frameworks" && (
              <div className="tb-menu" role="menu">
                <p className="tb-menu-note">Adds to this board. Nothing is replaced.</p>
                {TEMPLATES.filter((t) => t.id !== "blank").map((template) => (
                  <button key={template.id} type="button" role="menuitem" className="tb-menu-item" onClick={() => insertFramework(template.id)}>
                    <strong>{template.label}</strong><span>{template.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="tb-menu-wrap">
            <button type="button" className={`tb-btn${menu === "export" ? " is-on" : ""}`} aria-haspopup="menu" aria-expanded={menu === "export"} onClick={() => setMenu(menu === "export" ? null : "export")}>
              <Icon size={15}>{ICONS.export}</Icon>Send to
            </button>
            {menu === "export" && (
              <div className="tb-menu" role="menu">
                <button type="button" role="menuitem" className="tb-menu-item" onClick={sendToTodo}>
                  <strong>Todo</strong><span>{selected.length ? `${selected.length} selected ${selected.length === 1 ? "card" : "cards"}` : "All hypotheses and insights"} become tasks</span>
                </button>
                <button type="button" role="menuitem" className="tb-menu-item" onClick={copyOutline}>
                  <strong>Outline for Pages</strong><span>Copy as Markdown, grouped by cluster</span>
                </button>
              </div>
            )}
          </div>
          <span className="tb-sep" aria-hidden="true" />
          <button type="button" className="tb-icon-btn" onClick={doUndo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon>{ICONS.undo}</Icon></button>
          <button type="button" className="tb-icon-btn" onClick={doRedo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon>{ICONS.redo}</Icon></button>
        </div>
      </header>

      {/* stage */}
      <div
        ref={stageRef}
        className={`tb-stage${panning ? " is-panning" : ""}${tool === "connect" ? " is-connecting" : ""}`}
        style={{
          backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`,
          backgroundPosition: `${view.panX}px ${view.panY}px`,
          "--dots": view.zoom < 0.5 ? 0 : 1,
        }}
        onPointerDown={actions.stagePointerDown}
        onDoubleClick={actions.stageDoubleClick}
        onDragOver={(event) => { if (event.dataTransfer.types.includes("application/x-sketchizi-scratch")) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
        onDrop={actions.stageDrop}
      >
        <div className="tb-world" style={{ transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
          {board.clusters.map((cluster) => <Cluster key={cluster.id} cluster={cluster} count={counts.get(cluster.id) || 0} actions={actions} />)}

          <svg className="tb-edges" width="1" height="1" aria-hidden="true">
            <defs>
              <marker id="tb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.5 9 5 1 8.5" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></marker>
            </defs>
            {edgeGeoms.map(({ edge, geometry }) => (
              <g key={edge.id} className={`tb-edge${selectedEdge === edge.id ? " is-selected" : ""}`}>
                <path className="tb-edge-line" d={geometry.d} markerEnd="url(#tb-arrow)" />
                <path className="tb-edge-hit" d={geometry.d} onPointerDown={(event) => { event.stopPropagation(); actions.edgeClick(edge.id); }} onDoubleClick={(event) => { event.stopPropagation(); actions.edgeOpenMenu(edge.id); }} />
              </g>
            ))}
            {linkGeometry && <path className="tb-edge-line is-live" d={linkGeometry.d} markerEnd="url(#tb-arrow)" />}
          </svg>

          {board.cards.map((card) => (
            <Card
              key={card.id} card={card} actions={actions}
              selected={selected.includes(card.id)}
              editing={editing?.id === card.id ? editing.field : null}
              linkable={Boolean(link && link.targetId === card.id) || (tool === "connect" && connectFrom && connectFrom !== card.id)}
              openQuestion={openIds.has(card.id)}
            />
          ))}

          {edgeGeoms.map(({ edge, geometry }) => (
            <button
              key={edge.id} type="button"
              className={`tb-edge-label${edge.label ? " has-text" : ""}${selectedEdge === edge.id ? " is-selected" : ""}`}
              style={{ left: geometry.mid.x, top: geometry.mid.y }}
              aria-label={edge.label ? `Relationship: ${edge.label}. Click to change` : "Unlabelled connector. Click to add a relationship"}
              aria-haspopup="menu" aria-expanded={edgeMenu === edge.id}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => actions.edgeToggleMenu(edge.id)}
              onDoubleClick={() => actions.edgeOpenMenu(edge.id)}
            >{edge.label}</button>
          ))}
        </div>

        {/* screen-space overlays */}
        {single && toolbarPos && (
          <div className="tb-toolbar" style={{ left: toolbarPos.x, top: toolbarPos.y }} role="toolbar" aria-label="Card actions" onPointerDown={(event) => event.stopPropagation()}>
            <div className="tb-type-dots" role="radiogroup" aria-label="Card type">
              {SEMANTIC_TYPE_IDS.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={single.type === id} aria-label={SEMANTIC_TYPES[id].label} title={`${SEMANTIC_TYPES[id].label} (${SEMANTIC_TYPE_IDS.indexOf(id) + 1}): ${SEMANTIC_TYPES[id].hint}`}
                  className={single.type === id ? "is-on" : ""} style={{ "--dot": SEMANTIC_TYPES[id].color }} onClick={() => commit((b) => updateCard(b, single.id, { type: id }))} />
              ))}
            </div>
            <label className={`tb-color-pick${single.color ? " is-on" : ""}`} title="Custom colour" style={single.color ? { "--pick": single.color } : undefined}>
              <input type="color" aria-label="Custom card colour" value={single.color || SEMANTIC_TYPES[single.type].color.toLowerCase()}
                onChange={(event) => pickColor(single.id, event.target.value)} onBlur={finishColorPick} />
            </label>
            {single.color && <button type="button" className="tb-tool-btn" aria-label="Reset to the type colour" title="Reset to the type colour" onClick={() => commit((b) => updateCard(b, single.id, { color: null }))}><Icon size={13}>{ICONS.close}</Icon></button>}
            <span className="tb-sep" aria-hidden="true" />
            {tagDraft === null ? (
              <button type="button" className="tb-tool-btn" onClick={() => setTagDraft("")}><Icon size={14}>{ICONS.tag}</Icon>Tag</button>
            ) : (
              <input autoFocus className="tb-tag-input" value={tagDraft} placeholder="#tag" aria-label="New tag" onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") submitTag(); if (event.key === "Escape") setTagDraft(null); }} onBlur={submitTag} />
            )}
            <button type="button" className="tb-tool-btn" aria-label="Duplicate card" title="Duplicate (Ctrl+D)" onClick={() => { const copy = duplicateCards(boardRef.current, [single.id]); commit(copy.board); setSelected(copy.cards.map((c) => c.id)); }}><Icon size={14}>{ICONS.copy}</Icon></button>
            <button type="button" className="tb-tool-btn" aria-label="Send to Todo" title="Send to Todo" onClick={sendToTodo}><Icon size={14}>{ICONS.todo}</Icon></button>
            <button type="button" className="tb-tool-btn is-danger" aria-label="Delete card" title="Delete (Del)" onClick={deleteSelection}><Icon size={14}>{ICONS.trash}</Icon></button>
          </div>
        )}

        {menuEdge && menuPos && (
          <div className="tb-menu tb-edge-menu" style={{ left: menuPos.x, top: menuPos.y }} role="menu" aria-label="Relationship" onPointerDown={(event) => event.stopPropagation()}>
            {EDGE_LABEL_PRESETS.map((label) => (
              <button key={label} type="button" role="menuitemradio" aria-checked={menuEdge.edge.label === label} className={`tb-menu-item is-compact${menuEdge.edge.label === label ? " is-on" : ""}`}
                onClick={() => { commit((b) => updateEdge(b, menuEdge.edge.id, { label })); setEdgeMenu(null); }}>{label}</button>
            ))}
            <input autoFocus className="tb-menu-input" placeholder="Custom label, then Enter" aria-label="Custom relationship label" defaultValue={EDGE_LABEL_PRESETS.includes(menuEdge.edge.label) ? "" : menuEdge.edge.label}
              onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") { commit((b) => updateEdge(b, menuEdge.edge.id, { label: event.currentTarget.value })); setEdgeMenu(null); } if (event.key === "Escape") setEdgeMenu(null); }} />
            <div className="tb-menu-row">
              <button type="button" className="tb-menu-item is-compact" onClick={() => { commit((b) => updateEdge(b, menuEdge.edge.id, { label: "" })); setEdgeMenu(null); }}>No label</button>
              <button type="button" className="tb-menu-item is-compact is-danger" onClick={() => { commit((b) => deleteEdge(b, menuEdge.edge.id)); setEdgeMenu(null); setSelectedEdge(null); }}>Delete</button>
            </div>
          </div>
        )}

        {isEmpty && !dismissedEmpty && (
          <div className="tb-empty">
            <h2>Start with a messy thought</h2>
            <p>Double-click anywhere to add a card, or dump raw ideas into the scratchpad and sort them later.</p>
            <div className="tb-empty-actions">
              <button type="button" className="tb-btn is-primary" onClick={() => insertFramework("first-principles")}>Use First-Principles</button>
              <button type="button" className="tb-btn" onClick={() => setDismissedEmpty(true)}>Blank canvas</button>
            </div>
          </div>
        )}

        {showHint && (
          <div className="tb-hint" role="status">
            {link ? "Release on a card to connect, or on empty canvas to add a connected card" : connectFrom ? "Now click the card to connect to" : "Click a card to start a connector. Esc to stop."}
          </div>
        )}
        {notice && <div className="tb-toast" role="status">{notice}</div>}
      </div>

      {/* zoom pill (bottom-left) */}
      <div className="tb-zoom" role="group" aria-label="Zoom">
        <button type="button" className="tb-icon-btn" onClick={() => zoomBy(1 / 1.2)} disabled={view.zoom <= MIN_ZOOM} aria-label="Zoom out"><Icon size={15}>{ICONS.minus}</Icon></button>
        <button type="button" className="tb-zoom-value" onClick={() => setView(zoomAt(viewRef.current, 1 / viewRef.current.zoom, sizeRef.current.width / 2, sizeRef.current.height / 2))} title="Reset to 100%">{zoomPercent}%</button>
        <button type="button" className="tb-icon-btn" onClick={() => zoomBy(1.2)} disabled={view.zoom >= MAX_ZOOM} aria-label="Zoom in"><Icon size={15}>{ICONS.plus}</Icon></button>
      </div>

      {/* status cluster (bottom-right): open questions. Save state lives in the tab; the scratchpad toggle is in the dock. */}
      <div className="tb-status" role="group" aria-label="Board status">
        {openQuestions.length > 0 && (
          <button type="button" className="tb-open-chip" onClick={nextOpenQuestion} title="Jump to the next question with no insight or hypothesis linked">
            {openQuestions.length} open {openQuestions.length === 1 ? "question" : "questions"}
          </button>
        )}
      </div>

      {/* tool dock (bottom-centre) */}
      <div className="tb-dock" role="toolbar" aria-label="Board tools">
        <button type="button" className={`tb-dock-btn${tool === "select" ? " is-on" : ""}`} aria-pressed={tool === "select"} title="Select and pan (V)" onClick={() => { setTool("select"); setConnectFrom(null); }}><Icon>{ICONS.select}</Icon><kbd>V</kbd></button>
        <button type="button" className="tb-dock-btn" title="New card (N)" onClick={newCardAtCenter}><Icon>{ICONS.card}</Icon><kbd>N</kbd></button>
        <button type="button" className="tb-dock-btn" title="New cluster (C)" onClick={newClusterAtCenter}><Icon>{ICONS.cluster}</Icon><kbd>C</kbd></button>
        <button type="button" className={`tb-dock-btn${tool === "connect" ? " is-on" : ""}`} aria-pressed={tool === "connect"} title="Connect cards (L)" onClick={() => setTool(tool === "connect" ? "select" : "connect")}><Icon>{ICONS.connect}</Icon><kbd>L</kbd></button>
        <span className="tb-dock-sep" aria-hidden="true" />
        <button type="button" className={`tb-dock-btn${drawerOpen ? " is-on" : ""}`} aria-pressed={drawerOpen} aria-label="Brain-dump scratchpad" title="Brain-dump scratchpad" onClick={() => setDrawerOpen(!drawerOpen)}>
          <Icon>{ICONS.drawer}</Icon>{board.scratchpad.length > 0 && <b className="tb-badge">{board.scratchpad.length}</b>}
        </button>
      </div>

      {/* brain-dump drawer */}
      <aside className={`tb-drawer${drawerOpen ? " is-open" : ""}`} aria-label="Brain-dump scratchpad" aria-hidden={!drawerOpen} inert={!drawerOpen ? "" : undefined}>
        <div className="tb-drawer-head">
          <h2>Brain dump</h2>
          <span className="tb-drawer-count">{board.scratchpad.length} waiting</span>
          <kbd className="tb-drawer-kbd" title="Toggle the brain dump">B</kbd>
          <button type="button" className="tb-icon-btn is-small" aria-label="Close brain dump" title="Close" onClick={() => setDrawerOpen(false)}><Icon size={13}>{ICONS.close}</Icon></button>
        </div>
        <ScratchInput
          onAdd={(value, type) => commit((b) => addScratch(b, value, Date.now(), type))}
          onAddAndPlace={(value, type) => {
            const before = boardRef.current;
            const added = addScratch(before, value, Date.now(), type);
            const newIds = added.scratchpad.slice(before.scratchpad.length).map((item) => item.id);
            if (!newIds.length) return;
            const c = centerPoint();
            const placed = dropAllScratch(added, c.x - 130, c.y - 56, Date.now(), 3, newIds);
            commit(placed.board); setSelected(placed.cards.map((card) => card.id));
          }}
        />
        {board.scratchpad.length > 0 && (
          <div className="tb-queue-filters" role="tablist" aria-label="Filter thoughts by type">
            <button type="button" role="tab" aria-selected={queueFilter === "all"} className={`tb-filter${queueFilter === "all" ? " is-on" : ""}`} onClick={() => setQueueFilter("all")}>All <b>{board.scratchpad.length}</b></button>
            {Object.values(SEMANTIC_TYPES).map((type) => (
              <button key={type.id} type="button" role="tab" aria-selected={queueFilter === type.id} aria-label={`${type.label} (${queueCounts[type.id] || 0})`} className={`tb-filter${queueFilter === type.id ? " is-on" : ""}${queueCounts[type.id] ? "" : " is-empty"}`} style={{ "--chip": type.color }} onClick={() => setQueueFilter(type.id)} title={`${type.label}: ${queueCounts[type.id] || 0}`}>
                <i aria-hidden="true" />{queueFilter === type.id ? type.label : null}<b>{queueCounts[type.id] || 0}</b>
              </button>
            ))}
            <button type="button" className="tb-link-btn" disabled={!visibleQueue.length} onClick={() => {
              const c = centerPoint();
              const dropped = dropAllScratch(boardRef.current, c.x - 290, c.y - 90, Date.now(), 3, visibleQueue.map((item) => item.id));
              if (dropped.cards.length) { commit(dropped.board); setSelected(dropped.cards.map((card) => card.id)); }
            }}>Place all</button>
          </div>
        )}
        <ul className="tb-queue">
          {board.scratchpad.length === 0 && (
            <li className="tb-queue-empty">
              <strong>Get it out of your head</strong>
              <p>Capture first, organise later. Nothing here needs to be tidy.</p>
              <ul>
                <li><kbd>Enter</kbd> adds a thought, <kbd>Shift</kbd>+<kbd>Enter</kbd> adds a line break</li>
                <li><kbd>{MOD_LABEL}</kbd>+<kbd>Enter</kbd> adds it and places it on the board</li>
                <li>Start with <b>/q</b>, <b>/n</b>, <b>/i</b> or <b>/h</b> to tag it as you type</li>
                <li>Paste a list and every line becomes its own thought</li>
                <li>Add <b>#tags</b> and they carry over to the card</li>
              </ul>
            </li>
          )}
          {board.scratchpad.length > 0 && visibleQueue.length === 0 && <li className="tb-queue-none">No {SEMANTIC_TYPES[queueFilter].label.toLowerCase()} thoughts waiting.</li>}
          {[...visibleQueue].reverse().map((item) => (
            <ScratchItem
              key={item.id} item={item}
              onType={(type) => commit((b) => updateScratch(b, item.id, { type }))}
              onEdit={(value) => commit((b) => updateScratch(b, item.id, { text: value }))}
              onDuplicate={() => commit((b) => duplicateScratch(b, item.id))}
              onDelete={() => commit((b) => removeScratch(b, item.id))}
              onPlace={() => {
                const c = centerPoint();
                const dropped = dropScratch(boardRef.current, item.id, c.x - 130, c.y - 56);
                if (dropped.card) { commit(dropped.board); setSelected([dropped.card.id]); }
              }}
            />
          ))}
        </ul>
        {board.scratchpad.length <= 2 && (
          <div className="tb-prompts">
            <h3>Need a nudge?</h3>
            <div>
              {THINKING_PROMPTS.map((prompt) => (
                <button key={prompt} type="button" className="tb-prompt" title="Add to the queue" onClick={() => commit((b) => addScratch(b, prompt, Date.now(), "question"))}>{prompt}</button>
              ))}
            </div>
          </div>
        )}
        <div className="tb-drawer-foot" aria-label="Board summary">
          <div className="tb-drawer-foot-row">
            <h3>On the board</h3>
            <div className="tb-drawer-stats">
              {Object.values(SEMANTIC_TYPES).map((type) => (
                <span key={type.id} style={{ "--chip": type.color }} title={`${typeCounts[type.id] || 0} ${type.label}${(typeCounts[type.id] || 0) === 1 ? "" : "s"}`}>
                  <i aria-hidden="true" /><b>{typeCounts[type.id] || 0}</b>
                </span>
              ))}
            </div>
          </div>
          {boardOutline.length === 0 ? (
            <p className="tb-outline-empty">Nothing on the board yet. Cards you place show up here, and clicking one jumps to it.</p>
          ) : (
            <ul className="tb-outline">
              {boardOutline.map((card) => (
                <li key={card.id}>
                  <button type="button" className={`tb-outline-row${selected.includes(card.id) ? " is-on" : ""}`} style={{ "--chip": SEMANTIC_TYPES[card.type]?.color || "#64748B" }} onClick={() => focusCard(card)} title={card.title || "Untitled"}>
                    <i aria-hidden="true" /><span>{card.title || "Untitled"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {openQuestions.length > 0 && <button type="button" className="tb-open-chip" onClick={nextOpenQuestion}>{openQuestions.length} open {openQuestions.length === 1 ? "question" : "questions"} · jump to next →</button>}
        </div>
      </aside>
    </div>
  );
}

function ScratchItem({ item, onType, onEdit, onDuplicate, onDelete, onPlace }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);
  const current = scratchType(item);
  const info = SEMANTIC_TYPES[current];
  const finish = (save) => {
    setEditing(false);
    if (save && draft.trim() && draft.trim() !== item.text) onEdit(draft);
    else setDraft(item.text);
  };
  return (
    <li className="tb-queue-item" title="Drag onto the board" draggable={!editing} style={{ "--chip": info.color }}
      onDragStart={(event) => { event.dataTransfer.setData("application/x-sketchizi-scratch", item.id); event.dataTransfer.effectAllowed = "move"; }}>
      <div className="tb-queue-body">
        {editing ? (
          <textarea
            className="tb-queue-edit" autoFocus rows={2} value={draft} aria-label="Edit thought"
            onChange={(event) => setDraft(event.target.value)} onBlur={() => finish(true)}
            onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); finish(false); } else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); finish(true); } }}
          />
        ) : (
          <p className="tb-queue-text" title="Double-click to edit" onDoubleClick={() => { setDraft(item.text); setEditing(true); }}>{item.text}</p>
        )}
        <div className="tb-queue-foot">
          <div className="tb-queue-types" role="group" aria-label="Place on the board as">
            {Object.values(SEMANTIC_TYPES).map((type) => (
              <button key={type.id} type="button" className={`tb-dot${type.id === current ? " is-on" : ""}`} aria-pressed={type.id === current} aria-label={type.label} style={{ "--chip": type.color }} title={`${type.label}: ${type.hint}`} onClick={() => onType(type.id)}>
                <i aria-hidden="true" />{type.id === current ? type.label : null}
              </button>
            ))}
          </div>
          <div className="tb-queue-actions">
            <button type="button" className="tb-icon-btn is-small" aria-label="Duplicate thought" title="Duplicate" onClick={onDuplicate}><Icon size={13}>{ICONS.copy}</Icon></button>
            <button type="button" className="tb-icon-btn is-small is-danger" aria-label={`Remove “${item.text}”`} title="Remove" onClick={onDelete}><Icon size={13}>{ICONS.trash}</Icon></button>
          </div>
          <button type="button" className="tb-btn tb-place-btn" title="Place on canvas" onClick={onPlace}><Icon size={13}>{ICONS.place}</Icon>Place</button>
        </div>
      </div>
    </li>
  );
}

function ScratchInput({ onAdd, onAddAndPlace }) {
  const [value, setValue] = useState("");
  const [type, setType] = useState(null);
  const submit = (place) => {
    if (!value.trim()) return;
    (place ? onAddAndPlace : onAdd)(value, type);
    setValue("");
  };
  const change = (next) => {
    // "/q why is this slow?" tags the thought as you type and drops the tag from the text.
    const tagged = parseScratchTag(next);
    if (tagged.type && !next.includes("\n")) { setType(tagged.type); setValue(tagged.text); return; }
    setValue(next);
  };
  return (
    <div className="tb-capture-wrap">
      <div className="tb-capture-field">
        <textarea
          className="tb-capture" rows={3} value={value} placeholder="Dump your thoughts… (Enter to add, / to tag)" aria-label="Capture a thought"
          onChange={(event) => change(event.target.value)}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData("text");
            if (pasted.includes("\n")) { event.preventDefault(); onAdd(pasted, type); }
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(true); }
            else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(false); }
          }}
        />
        <kbd className="tb-capture-kbd">{MOD_LABEL} + Enter to place</kbd>
      </div>
      <div className="tb-capture-row">
        <div className="tb-capture-types" role="group" aria-label="Tag the next thought as">
          {Object.values(SEMANTIC_TYPES).map((t) => (
            <button key={t.id} type="button" className={`tb-dot${type === t.id ? " is-on" : ""}`} aria-pressed={type === t.id} aria-label={t.label} style={{ "--chip": t.color }} title={`${t.label}: ${t.hint}`} onClick={() => setType(type === t.id ? null : t.id)}>
              <i aria-hidden="true" />{type === t.id ? t.label : null}
            </button>
          ))}
        </div>
        <button type="button" className="tb-btn is-primary tb-add-btn" disabled={!value.trim()} onClick={() => submit(false)}><Icon size={14}>{ICONS.plus}</Icon>Add</button>
      </div>
    </div>
  );
}
