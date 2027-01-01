import PhoneIdeas from "./PhoneIdeas.jsx";
import { usePinch } from "./usePinch.js";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  addCardToCluster, applyMeasuredHeights, isUnfilled, makeRoomBelow, CLUSTER_COLORS, CLUSTER_COLOR_IDS, EDGE_LABEL_PRESETS, MAX_ZOOM, MIN_ZOOM, SEMANTIC_TYPES, SEMANTIC_TYPE_IDS,
  addCard, addCluster, addEdge, addScratchDrafts, assignClusters, attachScratchToMindNode, bezierBetween, cardsToTaskInputs, clusterMemberIds, clusterUnderCard, linkCardsToCluster, unlinkCards, createHistory, deleteCards,
  deleteCluster, deleteEdge, dropAllScratch, dropScratch, duplicateCards, edgeGeometry, fitViewport, moveCards, moveCluster, normalizeBoard,
  normalizeTag, parseBody, pickAnchors, pushHistory, redo, removeScratch, screenToWorld, spawnChild, spawnSibling, taskProgress,
  setMindMaps, startMindMap, tidyCards, toggleCheckbox, undo, unresolvedQuestions, updateCard, updateCluster, updateEdge, worldToScreen, zoomAt, moveCardsWithWrappers, moveClusterFrame } from "./thinkingModel.js";
import { useFlushOnLeave } from "../../hooks/useFlushOnLeave.js";
import { taskActions } from "../tasks/useTaskStore.js";
import { frameworkById, layoutFramework } from "./frameworksData.js";
import { insertFramework as placeFramework } from "./frameworkInsert.js";
import BrainDumpPanel, { extractTags } from "./BrainDumpPanel.tsx";
import MindMapLayer, { MM_KEYS } from "./mindmap/MindMapLayer.tsx";
import CardBodyEditor from "./CardBodyEditor.jsx";
import { withoutEmptyItems } from "./cardBody.js";
import TopActionBar, { DockButton } from "./TopActionBar.jsx";
import { usePageLink } from "../collaboration/usePageLink.js";
import BoardDock, { partsRoom, useRaisedDock } from "../../components/app/BoardDock.jsx";
import { barRoom } from "../canvas/barRoom.js";
import useZoomKeys from "../canvas/useZoomKeys.js";
import { FrameViewBar } from "../../components/app/ViewBar.jsx";
import ViewPanel from "../../components/app/ViewPanel.jsx";
import { useOneBar } from "../hud/useOneBar.js";
import FrameworkGalleryModal from "./FrameworkGalleryModal.jsx";
import { EXPORT_EVENT } from "../navigation/exportStudioShortcut.js";
import ExportPreviewModal from "./ExportPreviewModal.jsx";
import {
  DEFAULT_TEXT_FONT, HIGHLIGHTER_COLORS, INK_COLORS, INK_WIDTHS, STICKY_SIZE, addStroke, addText, deleteSketchItems, duplicateSketchItems, eraseStrokesAt,
  isSketchId, isTextId, moveSketchItems, pruneEmptyText, sketchItemsInRect, stickyToCardInput, updateText,
} from "./sketchLayer.js";
import { InkLayer, SketchOptionsBar, SketchText, SketchTextToolbar } from "./SketchItems.jsx";
import "./thinking.css";
import "./thinking-frameworks.css";
import "@fontsource-variable/space-grotesk";
import "./sketch-layer.css";

const SAVE_DEBOUNCE_MS = 400;
const LINK_DRAG_THRESHOLD = 24;
const DRAWER_WIDTH = 372;
const TOP_INSET = 112; // clears the app tab strip and right rail: new and fitted content stays below it
const BOTTOM_INSET = 84; // zoom pill / tool dock row
const SIDE_INSET = 16;
const RIGHT_RAIL_INSET = 64; // the app's right-hand header rail (desktop) so content is not tucked behind it
const SIDES = ["top", "right", "bottom", "left"];
const NO_MAPS = Object.freeze([]);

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
  hand: <><path d="M18 11V6a2 2 0 0 0-4 0v5" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10.5V6a2 2 0 0 0-4 0v8" /><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  unlink: <><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-.12-7.07 5 5 0 0 0-6.95 0l-1.72 1.71" /><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 .12 7.07 5 5 0 0 0 6.95 0l1.71-1.71" /><path d="M8 2v3M2 8h3M16 19v3M19 16h3" /></>,
  card: <><rect x="4" y="5" width="16" height="14" rx="2.5" /><path d="M12 9.5v5M9.5 12h5" /></>,
  cluster: <rect x="3.5" y="4.5" width="17" height="15" rx="3.5" strokeDasharray="3 3" />,
  connect: <><circle cx="6" cy="7" r="2.4" /><circle cx="18" cy="17" r="2.4" /><path d="M8.2 8.2c4 .5 3 6.5 7.6 7.5" /></>,
  tidy: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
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
  pen: <><path d="M12 20h9" /><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  highlighter: <><path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></>,
  eraser: <><path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21" /><path d="M22 21H7M5 11l9 9" /></>,
  text: <><path d="M4 7V5h16v2" /><path d="M9 19h6M12 5v14" /></>,
  sticky: <><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5Z" /><path d="M15 3v5a1 1 0 0 0 1 1h5" /></>,
};

// Tools that draw or place things: while one is active a capture layer sits over the board and takes every press.
const SKETCH_TOOLS = new Set(["pen", "highlighter", "eraser", "text", "sticky"]);
const DRAW_TOOLS = new Set(["pen", "highlighter", "eraser"]); // one dock button, chosen in the bar above it
const ERASER_RADIUS = 10; // screen px

// ---------------------------------------------------------------------------------------------------------------------
// Card

const Card = memo(function Card({ card, selected, editing, editLine, editChecklist, linkable, openQuestion, dimmed, actions }) {
  const rootRef = useRef(null);
  const titleRef = useRef(null);
  const type = SEMANTIC_TYPES[card.type];
  const showType = card.type !== "note" && !isUnfilled(card);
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
    if (editing !== "title" || !titleRef.current) return;
    titleRef.current.focus({ preventScroll: true });
    titleRef.current.select();
  }, [editing]);

  return (
    <div
      ref={rootRef}
      className={`tb-card is-${card.type}${selected ? " is-selected" : ""}${editing ? " is-editing" : ""}${linkable ? " is-linkable" : ""}${dimmed ? " is-dimmed" : ""}`}
      data-card={card.id}
      style={{ left: card.x, top: card.y, width: card.width, "--accent": card.color || type.color }}
      onPointerDown={(event) => actions.cardPointerDown(event, card.id)}
      onDoubleClick={(event) => actions.cardDoubleClick(event, card.id)}
    >
      {showType || progress.total > 0 ? <div className="tb-card-head">
        {showType && <button type="button" className="tb-pill" data-nodrag="" tabIndex={-1} title={`${type.label}. Click to change the type (or press 1-4)`} aria-label={`Card type: ${type.label}. Click to change`}
          onClick={() => actions.cycleType(card.id)}>{type.label}</button>}
        {openQuestion && <span className="tb-open" title="No insight or hypothesis linked yet">Open</span>}
        {progress.total > 0 && <span className="tb-progress">{progress.done}/{progress.total}</span>}
      </div> : null}
      <div className="tb-card-title-box" data-text={card.title || card.hint || "Untitled"}>
        <textarea
          ref={titleRef}
          className="tb-card-title"
          rows={1}
          value={card.title}
          placeholder={card.hint || (editing === "title" ? "Type an idea" : "Untitled")}
          readOnly={editing !== "title"}
          tabIndex={editing === "title" ? 0 : -1}
          data-nodrag={editing === "title" ? "" : undefined}
          aria-label="Card title"
          onChange={(event) => actions.patchCard(card.id, { title: event.target.value.replace(/\s*\n\s*/g, " ") })}
          onFocus={actions.beginEdit}
          onBlur={() => actions.endEdit(card.id)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.stopPropagation(); actions.nextCard(card.id); }
            else if (event.key === "Enter") { event.preventDefault(); actions.edit(card.id, "body"); }
            else if (event.key === "Escape") { event.stopPropagation(); actions.stopEditing(); }
          }}
        />
      </div>
      {editing === "body" ? (
        <CardBodyEditor card={card} line={editLine} checklist={editChecklist} actions={actions} />
      ) : card.body.trim() ? (
        <div className="tb-card-body">
          {lines.map((line) => {
            if (line.kind === "blank") return <div key={line.index} className="tb-gap" />;
            if (line.kind === "check") {
              return (
                <div key={line.index} className={`tb-check${line.checked ? " is-done" : ""}`} data-line={line.index}>
                  <input type="checkbox" data-nodrag="" checked={line.checked} aria-label={line.text} onChange={() => actions.toggleCheck(card.id, line.index)} />
                  <span>{line.text}</span>
                </div>
              );
            }
            if (line.kind === "bullet") return <div key={line.index} className="tb-bullet" data-line={line.index}><i aria-hidden="true" />{line.text}</div>;
            return <p key={line.index} data-line={line.index}>{line.text}</p>;
          })}
          {selected && progress.total > 0 && <button type="button" className="tb-add-item" data-nodrag="" onClick={() => actions.checklist(card.id)}>+ Add item</button>}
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
        <button type="button" className="tb-cluster-dot" data-nodrag="" aria-label={`Group colour: ${cluster.color}. Click to change`} title="Change colour" onClick={() => actions.cycleClusterColor(cluster.id)} />
        <input
          className="tb-cluster-title"
          data-nodrag=""
          value={cluster.title}
          placeholder="Name this group"
          aria-label="Group title"
          style={{ width: `${Math.max(12, cluster.title.length + 2)}ch` }}
          onChange={(event) => actions.patchCluster(cluster.id, { title: event.target.value })}
          onFocus={actions.beginEdit}
          onBlur={() => actions.endEdit(null)}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") { event.stopPropagation(); event.currentTarget.blur(); } }}
        />
        <span className="tb-cluster-count" title={`${count} ${count === 1 ? "card" : "cards"}`}>{count}</span>
        <button type="button" className="tb-cluster-add" data-nodrag="" aria-label={`Add a card to ${cluster.title || "this group"}`} title="Add a card (Ctrl+Enter while typing one)" onClick={() => actions.addToCluster(cluster.id)}><Icon size={14}>{ICONS.plus}</Icon></button>
        <button type="button" className="tb-cluster-x" data-nodrag="" aria-label="Delete group (cards stay)" title="Delete group (cards stay)" onClick={() => actions.removeCluster(cluster.id)}>
          <Icon size={13}>{ICONS.close}</Icon>
        </button>
      </div>
      <div className="tb-cluster-resize" data-nodrag="" onPointerDown={(event) => actions.clusterResizeDown(event, cluster.id)} aria-hidden="true" />
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Empty board

/** Small pictures of what a start card gives. */
const START_ART = {
  "how-might-we": <><rect x="6" y="20" width="24" height="16" rx="3" /><rect x="50" y="6" width="24" height="12" rx="3" /><rect x="50" y="22" width="24" height="12" rx="3" /><rect x="50" y="38" width="24" height="12" rx="3" /><path d="M30 28C42 28 38 12 50 12M30 28h20M30 28c12 0 8 16 20 16" /></>,
  "pros-cons-unknowns": <><rect x="6" y="8" width="20" height="40" rx="3" /><rect x="30" y="8" width="20" height="40" rx="3" /><rect x="54" y="8" width="20" height="40" rx="3" /><path d="M10 16h12M34 16h12M58 16h12" /></>,
  "five-whys": <><path d="M6 10h20M18 19h20M30 28h20M42 37h20M54 46h20" /><path d="M12 10v9h6M24 19v9h6M36 28v9h6M48 37v9h6" opacity=".5" /></>,
  more: <><rect x="8" y="8" width="28" height="18" rx="3" /><rect x="44" y="8" width="28" height="18" rx="3" /><rect x="8" y="32" width="28" height="18" rx="3" /><rect x="44" y="32" width="28" height="18" rx="3" /></>,
  blank: <path d="M40 18v20M30 28h20" />,
};

function EmptyStart({ active, onTopic, onFramework, onMore, onBlank }) {
  const [topic, setTopic] = useState("");
  const inputRef = useRef(null);
  useEffect(() => {
    if (!active || !window.matchMedia?.("(pointer: fine)").matches) return;
    // The board can appear a moment after its tab. Whoever has opened a menu or started typing by then keeps the cursor.
    if (document.activeElement?.closest("[aria-expanded='true'], [role='menu'], [role='dialog'], input, textarea, [contenteditable='true']")) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [active]);
  return (
    <div className="tb-empty ob-start">
      <h2 id="tb-empty-title">What are we brainstorming?</h2>
      <form className="tb-topic" onSubmit={(event) => { event.preventDefault(); onTopic(topic, event.currentTarget); }} onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
        <input ref={inputRef} value={topic} maxLength={200} placeholder="Type a topic" aria-labelledby="tb-empty-title" autoComplete="off"
          onChange={(event) => setTopic(event.target.value)} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") event.currentTarget.blur(); }} />
        <button type="submit" className="ob-gold" disabled={!topic.trim()}>Start a map</button>
      </form>
      <div className="ob-start-cards" role="group" aria-label="Other ways to start" onPointerDown={(event) => event.stopPropagation()}>
        {[
          ["blank", "Blank", "Start from an empty board", onBlank],
          ["how-might-we", "How might we", "Turn a problem into questions", () => onFramework("how-might-we", topic)],
          ["pros-cons-unknowns", "Pros and cons", "And what you do not know yet", () => onFramework("pros-cons-unknowns", topic)],
          ["five-whys", "5 Whys", "Get to the cause", () => onFramework("five-whys", topic)],
          ["more", "More", "Every ready-made board", onMore],
        ].map(([id, name, note, run]) => (
          <button key={id} type="button" className="ob-start-card" onClick={run}>
            <svg className="tb-start-art" viewBox="0 0 80 56" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{START_ART[id]}</svg><strong>{name}</strong><small>{note}</small>
          </button>
        ))}
      </div>
      <p className="ob-start-hint">Or pick a tool and begin. These cards leave as soon as you do.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Main component

export default function ThinkingBoard({
  board: storedBoard, incoming = null, live = null, active = true, isDarkTheme = true, storageLabel = "This device",
  onChange, onToggleZen = null, isZen = false,
}) {
  const oneBar = useOneBar();
  const [dockRef, raised] = useRaisedDock(oneBar);
  const [boxing, setBoxing] = useState(false); // on a phone a finger moves the board, unless several cards are to be chosen
  const initial = useMemo(() => normalizeBoard(storedBoard), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [board, setBoardState] = useState(initial);
  const [view, setViewState] = useState(initial.viewport);
  const [selected, setSelectedState] = useState([]);
  const [mmSel, setMmSel] = useState(null); // selected mind map node id (cards and mind map nodes are never selected together)
  const [mmEditing, setMmEditing] = useState(null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [editing, setEditing] = useState(null); // { id, field }
  const [tool, setTool] = useState("select");
  const isSketchTool = SKETCH_TOOLS.has(tool);
  // Remembered per brush, like a real pencil case: switching to the highlighter and back keeps the pen as it was.
  const [ink, setInk] = useState({ pen: { color: INK_COLORS[0], width: INK_WIDTHS.pen[1] }, highlighter: { color: HIGHLIGHTER_COLORS[0], width: INK_WIDTHS.highlighter[1] } });
  const inkRef = useRef(ink);
  inkRef.current = ink;
  const [stickyColor, setStickyColor] = useState("yellow");
  const [textSize, setTextSize] = useState("m");
  const [textFont, setTextFont] = useState(DEFAULT_TEXT_FONT);
  const [liveStroke, setLiveStroke] = useState(null); // { kind, color, width, points } while the pointer is down
  const [eraserAt, setEraserAt] = useState(null); // screen-space eraser ring
  const [textEditing, setTextEditing] = useState(null); // id of the text / sticky being typed into
  const [connectFrom, setConnectFrom] = useState(null);
  const [link, setLink] = useState(null); // live connector being dragged from a handle
  const [edgeMenu, setEdgeMenu] = useState(null);
  const [tagDraft, setTagDraft] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false); // opens when it is asked for
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const [menu, setMenu] = useState(null); // "frameworks" | "export"
  // "Export" in the app's menu or Ctrl+Shift+E: it would save the empty drawing behind the board.
  useEffect(() => {
    const onExport = (event) => { if (!active) return; event.preventDefault(); setMenu(null); setModal({ type: "send", kind: "outline" }); };
    window.addEventListener(EXPORT_EVENT, onExport);
    return () => window.removeEventListener(EXPORT_EVENT, onExport);
  }, [active]);
  const [modal, setModal] = useState(null); // { type: "gallery" } | { type: "send", kind: "todo" | "outline" }
  const [dismissedEmpty, setDismissedEmpty] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);
  const [marquee, setMarquee] = useState(null); // screen-space box-select rectangle, relative to the stage
  const [spaceHeld, setSpaceHeld] = useState(false);
  const spaceRef = useRef(false);
  const lastTypedRef = useRef(null); // the card that was typed in last
  const [moveTogether, setMoveTogether] = useState(true); // cards and their wrapper (cluster) travel as one; Alt inverts per drag
  const moveTogetherRef = useRef(true);
  moveTogetherRef.current = moveTogether;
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
  const unmeasuredRef = useRef(null); // the cards this board was opened with, until each has been measured once
  unmeasuredRef.current ??= new Set(boardRef.current.cards.map((card) => card.id));
  const measureFrame = useRef(0);
  const saveTimer = useRef(0);
  const dirtyRef = useRef(false);
  const noticeTimer = useRef(0);
  const propsRef = useRef({});
  propsRef.current = { onChange, live };

  const setSelected = useCallback((ids) => {
    selectedRef.current = ids; setSelectedState(ids);
    if (ids.length) { setMmSel(null); setMmEditing(null); }
  }, []);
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
  useEffect(() => flushSave, [flushSave]);
  useFlushOnLeave(flushSave);

  const setBoard = useCallback((next) => {
    if (propsRef.current.live?.locked) return;
    propsRef.current.live?.push(next);
    boardRef.current = next;
    setBoardState(next);
    dirtyRef.current = true;
    scheduleSave();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Records an undo step, then applies. Inside a gesture (drag, text edit) the whole gesture is one step instead. */
  const commit = useCallback((updater) => {
    const current = boardRef.current;
    const next = typeof updater === "function" ? updater(current) : updater;
    if (!next || next === current || propsRef.current.live?.locked) return current;
    if (!gestureRef.current) {
      historyRef.current = pushHistory(historyRef.current, current);
      setHistoryTick((n) => n + 1);
    }
    setBoard(next);
    return next;
  }, [setBoard]);

  // Another computer changed this board; the first one seen is already in `board`.
  const arrivedRef = useRef(incoming?.nonce);
  useEffect(() => {
    if (!incoming?.thinkingBoard || incoming.nonce === arrivedRef.current) return;
    arrivedRef.current = incoming.nonce;
    commit(normalizeBoard(incoming.thinkingBoard));
  }, [incoming, commit]);

  // What someone else in the room did. It goes into the steps of Undo as well, so that Undo takes back only one's own work.
  const rootRef = useRef(null);
  usePageLink(live, rootRef, (change) => {
    const next = change(boardRef.current), { past, future } = historyRef.current;
    if (next === boardRef.current) return;
    if (gestureRef.current) gestureRef.current = gestureRef.current === boardRef.current ? next : change(gestureRef.current);
    historyRef.current = { past: past.map(change), future: future.map(change) };
    boardRef.current = next; setBoardState(next);
    dirtyRef.current = true; scheduleSave();
    const ids = new Set([...next.cards, ...(next.texts || []), ...(next.strokes || [])].map((item) => item.id));
    if (selectedRef.current.some((id) => !ids.has(id))) setSelected(selectedRef.current.filter((id) => ids.has(id)));
    setSelectedEdge((id) => (next.edges.some((edge) => edge.id === id) ? id : null));
    setMmSel((id) => (id && !next.mindMaps?.some((map) => map.nodes.some((node) => node.id === id)) ? null : id));
  });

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
    endGesture(); // an edit that was only just finished is the first thing to undo, not skipped
    const result = undo(historyRef.current, boardRef.current);
    if (result.board === boardRef.current) return;
    historyRef.current = result.history;
    setBoard(result.board);
    setSelected(selectedRef.current.filter((id) => result.board.cards.some((card) => card.id === id)));
    setEditing(null); setMmEditing(null); setSelectedEdge(null); setHistoryTick((n) => n + 1);
  }, [endGesture, setBoard, setSelected]);
  const doRedo = useCallback(() => {
    gestureRef.current = null;
    const result = redo(historyRef.current, boardRef.current);
    if (result.board === boardRef.current) return;
    historyRef.current = result.history;
    setBoard(result.board);
    setEditing(null); setMmEditing(null); setSelectedEdge(null); setHistoryTick((n) => n + 1);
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

  usePinch(stageRef, ({ factor, x, y, dx, dy }) => {
    const { panX, panY, zoom } = viewRef.current;
    setView(zoomAt({ zoom, panX: panX + dx, panY: panY + dy }, factor, x, y));
  });

  // ---- helpers ----
  const stagePoint = useCallback((clientX, clientY) => {
    const rect = stageRef.current.getBoundingClientRect();
    return screenToWorld(viewRef.current, clientX - rect.left, clientY - rect.top);
  }, []);
  /** The part of the stage that is actually free: below the top bar, clear of the dock, the rail and the open drawer. */
  const visibleRect = useCallback(() => {
    const { width, height } = sizeRef.current, parts = partsRoom(stageRef.current?.closest(".tb-root"));
    if (!oneBar) return { left: 16, top: 16, width: Math.max(240, width - 32), height: Math.max(160, height - 88) };
    const top0 = 12 + barRoom(stageRef.current?.getBoundingClientRect().top);
    if (parts) return { left: 76, top: top0, width: Math.max(240, width - 76 - (drawerOpenRef.current ? DRAWER_WIDTH + SIDE_INSET : SIDE_INSET)), height: Math.max(160, height - top0 - parts) };
    const rail = width >= 1025 ? RIGHT_RAIL_INSET : SIDE_INSET;
    const right = width - (drawerOpenRef.current ? DRAWER_WIDTH + rail + SIDE_INSET : rail);
    const left = SIDE_INSET;
    const top = Math.min(TOP_INSET, height * 0.3);
    const bottom = height - BOTTOM_INSET;
    return { left, top, width: Math.max(240, right - left), height: Math.max(160, bottom - top) };
  }, [oneBar]);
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

  const revealCards = (cards) => {
    const x = Math.min(...cards.map((card) => card.x)); const y = Math.min(...cards.map((card) => card.y));
    revealRect({ x, y, width: Math.max(...cards.map((card) => card.x + card.width)) - x, height: Math.max(...cards.map((card) => card.y + card.height)) - y });
  };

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
    revealRect(createCardAt(c.x - 130, c.y - 56));
  }, [centerPoint, createCardAt, revealRect]);

  /** Written in the bar of a phone: the card is there at once, in the free place nearest to what is shown. */
  const lastIdea = useRef(null);
  const addIdea = (type, title) => {
    // One under the other: a phone is higher than it is wide.
    const c = centerPoint(), last = boardRef.current.cards.find((card) => card.id === lastIdea.current);
    const created = addCard(boardRef.current, { x: last ? last.x : c.x - 130, y: last ? last.y + last.height + 24 : c.y - 56, type, title });
    lastIdea.current = created.card.id;
    commit(created.board); setSelected([]); setSelectedEdge(null); setEditing(null); setDismissedEmpty(true);
    revealRect(created.card);
  };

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
    const fitted = fitViewport(boardRef.current, r.width, r.height, oneBar ? undefined : 8);
    setView({ ...fitted, panX: fitted.panX + r.left, panY: fitted.panY + r.top });
  }, [setView, visibleRect, oneBar]);

  // Adds a framework centred on the visible canvas. The model picks the nearest free rectangle, so nothing already on
  // the board is covered; we only scroll or zoom if the result would land off-screen.
  const insertFramework = useCallback((frameworkId, topic = "") => {
    const framework = frameworkById(frameworkId);
    if (!framework) return;
    const size = layoutFramework(framework);
    const c = centerPoint();
    const result = placeFramework(boardRef.current, framework, c.x - size.width / 2, c.y - size.height / 2);
    // A topic typed before choosing a framework becomes its heading.
    const heading = topic.trim() && result.rect ? { x: result.rect.x, y: result.rect.y - 68 } : null;
    commit(heading ? addText(result.board, { ...heading, text: topic.trim(), size: "l" }).board : result.board);
    setSelected([]); setMenu(null); setModal(null); setDismissedEmpty(true);
    if (result.rect) revealRect(heading ? { ...result.rect, y: heading.y, height: result.rect.height + 68 } : result.rect);
    if (result.rootId) { setSelectedEdge(null); setMmSel(result.rootId); setMmEditing(null); } // a mind map: land on its root, ready for Tab
  }, [centerPoint, commit, revealRect, setSelected]);

  /** An empty board starts with its topic in the middle, ready for the first branch (Tab). */
  const startTopic = useCallback((topic, field) => {
    if (!topic.trim()) return;
    const at = field?.getBoundingClientRect(); // the topic stays where it was typed
    const c = at ? stagePoint(at.left + at.width / 2, at.top + at.height / 2) : centerPoint();
    const started = startMindMap(boardRef.current, topic, c.x, c.y);
    commit(started.board);
    setSelected([]); setSelectedEdge(null); setMmSel(started.map.nodes[0].id); setMmEditing(null);
  }, [centerPoint, commit, setSelected, stagePoint]);

  const tidyUp = useCallback(() => {
    const result = tidyCards(boardRef.current, selectedRef.current);
    if (!result.count) { flash("Nothing to tidy: cards in a group or joined by a line stay where they are."); return; }
    if (result.board === boardRef.current) flash("Already tidy.");
    else commit(result.board);
    revealRect(result.rect);
  }, [commit, flash, revealRect]);

  const zoomBy = useCallback((factor) => {
    const { width, height } = sizeRef.current;
    setView(zoomAt(viewRef.current, factor, width / 2, height / 2));
  }, [setView]);
  useZoomKeys(active, (way) => zoomBy(way === "reset" ? 1 / viewRef.current.zoom : way === "in" ? 1.2 : 1 / 1.2));

  const deleteSelection = useCallback(() => {
    if (selectedEdge) { commit((b) => deleteEdge(b, selectedEdge)); setSelectedEdge(null); return; }
    const ids = selectedRef.current;
    if (!ids.length) return;
    commit((b) => deleteSketchItems(deleteCards(b, ids), ids));
    setSelected([]); setEditing(null); setTextEditing(null);
  }, [commit, selectedEdge, setSelected]);

  const sendToTodo = useCallback(() => {
    const chosen = selectedRef.current.length
      ? boardRef.current.cards.filter((card) => selectedRef.current.includes(card.id))
      : boardRef.current.cards.filter((card) => card.type === "hypothesis" || card.type === "insight");
    const inputs = cardsToTaskInputs(chosen);
    if (!inputs.length) { flash("Select cards, or add a hypothesis or insight, to send to Todo."); return; }
    inputs.forEach((input) => taskActions.addTask({ ...input, notes: input.notes ? `${input.notes}\n\nFrom Brainstorming “${boardRef.current.title}”` : `From Brainstorming “${boardRef.current.title}”` }));
    flash(`Added ${inputs.length} ${inputs.length === 1 ? "task" : "tasks"} to Todo.`);
    setMenu(null);
  }, [flash]);

  const addCheckedToTodo = useCallback((inputs) => {
    const title = boardRef.current.title;
    inputs.forEach((input) => taskActions.addTask({ ...input, notes: input.notes ? `${input.notes}\n\nFrom Brainstorming “${title}”` : `From Brainstorming “${title}”` }));
    flash(`Added ${inputs.length} ${inputs.length === 1 ? "task" : "tasks"} to Todo.`);
    setModal(null);
  }, [flash]);

  // ---- mind maps: the layer renders and edits; the board owns selection, undo and the Brain dump hand-off ----
  const mmSelect = useCallback((id) => {
    setMmSel(id);
    if (id) { setSelected([]); setSelectedEdge(null); setEdgeMenu(null); setMenu(null); setTagDraft(null); }
    else setMmEditing(null);
  }, [setSelected]);
  const mmChange = useCallback((maps, mode = "commit") => {
    if (mode === "live") setBoard(setMindMaps(boardRef.current, maps));
    else commit((b) => setMindMaps(b, maps));
  }, [commit, setBoard]);
  const mmGesture = useCallback((phase) => {
    if (phase === "begin") beginGesture();
    else if (phase === "end") endGesture();
    else if (gestureRef.current) { const start = gestureRef.current; gestureRef.current = null; setBoard(start); }
  }, [beginGesture, endGesture, setBoard]);
  const mmPan = useCallback((dx, dy) => setView({ ...viewRef.current, panX: viewRef.current.panX + dx, panY: viewRef.current.panY + dy }), [setView]);
  const mmDropThought = useCallback((nodeId, thoughtId) => {
    const result = attachScratchToMindNode(boardRef.current, nodeId, thoughtId);
    if (!result.node) return;
    commit(result.board);
    flash("Added to the mind map.");
  }, [commit, flash]);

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
      if (event.target.closest("[data-card], [data-mm-node], [data-tbtext], .tb-ink-hit, .tb-cluster-head, .tb-cluster-resize, .tb-edge-hit, .tb-edge-label, .tb-toolbar, .tb-menu, .tb-sketch-options")) return;
      setMenu(null); setEdgeMenu(null); setTagDraft(null);
      // Stop the browser from starting a text selection (which highlights the whole canvas) while dragging on empty space.
      if (event.button === 1) event.preventDefault();
      window.getSelection?.()?.removeAllRanges();
      const panMode = event.button === 1 || tool === "pan" || spaceRef.current || (!oneBar && !boxing && tool === "select" && event.pointerType === "touch");
      const clearAll = () => {
        setSelected([]); setSelectedEdge(null); setEditing(null); setTextEditing(null); setConnectFrom(null); setMmSel(null); setMmEditing(null);
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      };
      if (!panMode) {
        // Plain drag on empty canvas = box-select cards (hold Shift to add to the current selection).
        const stageRect = stageRef.current.getBoundingClientRect();
        const origin = { x: event.clientX, y: event.clientY, moved: false };
        const base = event.shiftKey ? selectedRef.current : [];
        trackPointer(event, {
          move: (e) => {
            if (!origin.moved && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 4) return;
            if (!origin.moved) { origin.moved = true; setMmSel(null); setMmEditing(null); setSelectedEdge(null); setEditing(null); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }
            window.getSelection?.()?.removeAllRanges();
            setMarquee({ x0: origin.x - stageRect.left, y0: origin.y - stageRect.top, x1: e.clientX - stageRect.left, y1: e.clientY - stageRect.top });
            const a = stagePoint(origin.x, origin.y); const b = stagePoint(e.clientX, e.clientY);
            const left = Math.min(a.x, b.x); const right = Math.max(a.x, b.x); const top = Math.min(a.y, b.y); const bottom = Math.max(a.y, b.y);
            const hits = boardRef.current.cards
              .filter((card) => card.x < right && card.x + card.width > left && card.y < bottom && card.y + card.height > top)
              .map((card) => card.id)
              .concat(sketchItemsInRect(boardRef.current, { left, right, top, bottom }));
            const next = Array.from(new Set([...base, ...hits]));
            const prev = selectedRef.current;
            if (next.length !== prev.length || next.some((id, i) => id !== prev[i])) setSelected(next);
          },
          up: () => {
            setMarquee(null); setBoxing(false);
            if (!origin.moved && !event.shiftKey) clearAll();
          },
        });
        return;
      }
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
          if (!start.moved && event.button === 0) clearAll();
        },
      });
    },
    stageDoubleClick(event) {
      if (SKETCH_TOOLS.has(tool)) return;
      if (event.target.closest("[data-card], [data-mm-node], [data-tbtext], .tb-ink-hit, .tb-cluster-head, .tb-edge-hit, .tb-edge-label, .tb-toolbar, .tb-menu, .tb-sketch-options")) return;
      const p = stagePoint(event.clientX, event.clientY);
      createCardAt(p.x - 130, p.y - 24, { chosen: true });
    },
    stageDrop(event) {
      const id = event.dataTransfer.getData("application/x-sketchizi-scratch");
      if (!id) return;
      event.preventDefault();
      const p = stagePoint(event.clientX, event.clientY);
      const dropped = dropScratch(boardRef.current, id, p.x - 130, p.y - 24, Date.now(), null, true);
      if (dropped.card) { commit(dropped.board); setSelected([dropped.card.id]); }
    },

    // ---- sketch layer: ink, eraser, text and sticky placement ----
    sketchPointerDown(event) {
      // Space or middle button still pans while a drawing tool is active.
      if (event.button === 1 || spaceRef.current) { handlers.stagePointerDown(event); return; }
      if (event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      setMenu(null); setEdgeMenu(null); setTagDraft(null); setEditing(null); setSelectedEdge(null);
      window.getSelection?.()?.removeAllRanges();
      const p = stagePoint(event.clientX, event.clientY);

      if (tool === "pen" || tool === "highlighter") {
        const style = inkRef.current[tool];
        const live = { kind: tool, color: style.color, width: style.width, points: [[p.x, p.y]] };
        const minStep = 0.75 / viewRef.current.zoom;
        let frame = 0;
        setSelected([]);
        setLiveStroke({ ...live, points: live.points.slice() });
        const push = (e) => {
          const samples = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
          for (const sample of samples.length ? samples : [e]) {
            const q = stagePoint(sample.clientX, sample.clientY);
            const last = live.points[live.points.length - 1];
            if (Math.hypot(q.x - last[0], q.y - last[1]) >= minStep) live.points.push([q.x, q.y]);
          }
          if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; setLiveStroke({ ...live, points: live.points.slice() }); });
        };
        trackPointer(event, {
          move: push,
          up: () => {
            window.cancelAnimationFrame(frame);
            setLiveStroke(null);
            const result = addStroke(boardRef.current, live);
            if (result.stroke) commit(result.board);
          },
        });
        return;
      }

      if (tool === "eraser") {
        const stageRect = stageRef.current.getBoundingClientRect();
        beginGesture();
        const eraseAt = (clientX, clientY) => {
          const q = stagePoint(clientX, clientY);
          const next = eraseStrokesAt(boardRef.current, q.x, q.y, ERASER_RADIUS / viewRef.current.zoom);
          if (next !== boardRef.current) setBoard(next);
          setEraserAt({ x: clientX - stageRect.left, y: clientY - stageRect.top });
        };
        eraseAt(event.clientX, event.clientY);
        trackPointer(event, {
          move: (e) => {
            const samples = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
            for (const sample of samples.length ? samples : [e]) eraseAt(sample.clientX, sample.clientY);
          },
          up: () => { endGesture(); setEraserAt(null); },
        });
        return;
      }

      if (tool === "text" || tool === "sticky") {
        const sticky = tool === "sticky";
        const created = addText(boardRef.current, sticky
          ? { style: "sticky", x: p.x - STICKY_SIZE / 2, y: p.y - STICKY_SIZE / 2, color: stickyColor }
          : { style: "text", x: p.x, y: p.y - 14, size: textSize, font: textFont });
        if (!created.text) { flash("This board has reached its text limit."); return; }
        commit(created.board);
        setTool("select");
        setSelected([created.text.id]);
        setTextEditing(created.text.id);
      }
    },
    sketchPointerMove(event) {
      if (tool !== "eraser") return;
      const rect = stageRef.current.getBoundingClientRect();
      setEraserAt({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    },
    /** Select and drag for strokes, texts and stickies (mixed selections with cards move together). */
    sketchItemPointerDown(event, id) {
      if (event.button !== 0) return;
      event.stopPropagation();
      setMenu(null); setEdgeMenu(null); setTagDraft(null); setEditing(null); setSelectedEdge(null);
      if (textEditing && textEditing !== id) setTextEditing(null);
      let ids = selectedRef.current;
      if (event.shiftKey) ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      else if (!ids.includes(id)) ids = [id];
      setSelected(ids);
      if (!ids.includes(id)) return;
      const drag = { x: event.clientX, y: event.clientY, moved: false };
      trackPointer(event, {
        move: (e) => {
          const dxs = e.clientX - drag.x; const dys = e.clientY - drag.y;
          if (!drag.moved) {
            if (Math.hypot(dxs, dys) < 3) return;
            drag.moved = true; beginGesture(); setDragging(true);
          }
          const zoom = viewRef.current.zoom;
          setBoard(moveSketchItems(moveCards(boardRef.current, ids, dxs / zoom, dys / zoom), ids, dxs / zoom, dys / zoom));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => { if (drag.moved) { setBoard(assignClusters(boardRef.current, ids)); endGesture(); setDragging(false); } },
      });
    },
    textPointerDown(event, id) { handlers.sketchItemPointerDown(event, id); },
    editText(id) { setSelected([id]); setTextEditing(id); },
    patchText(id, patch) { setBoard(updateText(boardRef.current, id, patch)); },
    endTextEdit(id) {
      editDepthRef.current = Math.max(0, editDepthRef.current - 1);
      // An empty text label disappears when you click away (folded into the same undo step as its creation).
      const pruned = pruneEmptyText(boardRef.current, id);
      if (pruned !== boardRef.current) { setBoard(pruned); setSelected(selectedRef.current.filter((x) => x !== id)); }
      window.setTimeout(() => { if (editDepthRef.current === 0) endGesture(); }, 0);
      setTextEditing((current) => (current === id ? null : current));
    },
    measureText(id, width, height) {
      const item = (boardRef.current.texts || []).find((t) => t.id === id);
      if (!item || (Math.abs(item.width - width) <= 1 && Math.abs(item.height - height) <= 1)) return;
      const next = updateText(boardRef.current, id, { width, height });
      boardRef.current = next; setBoardState(next); // layout, not an edit: no undo step, no save churn
    },
    nextSticky(id, direction) {
      const item = (boardRef.current.texts || []).find((t) => t.id === id);
      if (!item) return;
      const gap = 16;
      const at = direction === "below" ? { x: item.x, y: item.y + item.height + gap } : { x: item.x + item.width + gap, y: item.y };
      const created = addText(boardRef.current, { style: "sticky", color: item.color, ...at });
      if (!created.text) return;
      setBoard(created.board); // same gesture as the sticky being typed in: one undo step for the burst
      setSelected([created.text.id]);
      setTextEditing(created.text.id);
      revealRect({ x: at.x, y: at.y, width: item.width, height: item.height });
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
      setTextEditing(null);
      if (!ids.includes(id)) return;
      // A card moves on its own so it can be dragged out of (or into) a cluster. Alt carries the whole cluster with it.
      const carryWrapper = event.altKey;
      const drag = { x: event.clientX, y: event.clientY, moved: false, ids };
      trackPointer(event, {
        move: (e) => {
          const dxs = e.clientX - drag.x; const dys = e.clientY - drag.y;
          if (!drag.moved) {
            if (Math.hypot(dxs, dys) < 3) return;
            drag.moved = true; beginGesture(); setDragging(true);
          }
          const zoom = viewRef.current.zoom;
          setBoard(moveSketchItems((carryWrapper ? moveCardsWithWrappers : moveCards)(boardRef.current, drag.ids, dxs / zoom, dys / zoom), drag.ids, dxs / zoom, dys / zoom));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => {
          // Dropped inside a cluster: linked (the cluster now carries it). Dropped outside: released.
          if (drag.moved) { setBoard(assignClusters(boardRef.current, drag.ids)); endGesture(); setDragging(false); }
        },
      });
    },
    cardDoubleClick(event, id) {
      if (tool === "connect") return;
      event.stopPropagation();
      setSelected([id]);
      if (event.target.closest("input, button, .tb-body-edit")) return;
      const line = event.target.closest("[data-line]")?.dataset.line;
      setEditing(event.target.closest(".tb-card-body") ? { id, field: "body", line: line === undefined ? undefined : Number(line) } : { id, field: "title" });
    },
    edit(id, field) { setEditing({ id, field }); },
    /** Make a checklist of the card, or add an item to the one it has, and start typing. */
    checklist(id) { setSelected([id]); setEditing({ id, field: "body", checklist: true }); },
    leaveBody(id) { setEditing((current) => (current?.id === id && current.field === "body" ? null : current)); },
    finishBody(id) {
      const card = boardRef.current.cards.find((c) => c.id === id);
      const body = card && withoutEmptyItems(card.body);
      if (card && body !== card.body) setBoard(updateCard(boardRef.current, id, { body }));
      editDepthRef.current = Math.max(0, editDepthRef.current - 1);
      window.setTimeout(() => { if (editDepthRef.current === 0) endGesture(); }, 0);
    },
    stopEditing() { setEditing(null); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); },
    beginEdit() { editDepthRef.current += 1; beginGesture(); },
    endEdit() {
      editDepthRef.current = Math.max(0, editDepthRef.current - 1);
      window.setTimeout(() => { if (editDepthRef.current === 0) { endGesture(); } }, 0);
      setEditing((current) => (current && document.activeElement && document.activeElement.closest?.("[data-card]")?.dataset.card === current.id ? current : null));
    },
    patchCard(id, patch) { lastTypedRef.current = id; setBoard(updateCard(boardRef.current, id, patch)); },
    addToCluster(id) {
      const added = addCardToCluster(boardRef.current, id);
      if (!added.card) return;
      commit(added.board);
      setSelected([added.card.id]); setSelectedEdge(null); setEditing({ id: added.card.id, field: "title" });
      revealRect(added.card);
    },
    /** Another card beside the one being typed: in its cluster, or just below it. */
    nextCard(id) {
      handlers.stopEditing();
      // After the typing has become its own undo step (endEdit waits for the same moment).
      window.setTimeout(() => {
        const from = boardRef.current.cards.find((c) => c.id === id);
        if (from?.clusterId) handlers.addToCluster(from.clusterId);
        else if (from) revealRect(createCardAt(from.x, from.y + from.height + 20, { type: from.type, height: 72 }));
      }, 0);
    },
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
        // Opening a board: a card that is taller than when it was saved must not cover the one under it. Not saved until something is edited.
        const opened = new Map([...measureQueue.current].filter(([cardId]) => unmeasuredRef.current.delete(cardId)));
        if (next.cards.some((card) => opened.get(card.id) > card.height + 1)) next = applyMeasuredHeights(next, opened);
        for (const [cardId, h] of measureQueue.current) {
          const card = next.cards.find((c) => c.id === cardId);
          if (card && Math.abs(card.height - h) > 1) next = updateCard(next, cardId, { height: h });
        }
        const typed = lastTypedRef.current;
        const roomy = measureQueue.current.has(typed) ? makeRoomBelow(next, typed) : next; // only for typing
        measureQueue.current.clear();
        // Measured before anything was typed: the edit starts from here, so Undo has no empty step.
        if (gestureRef.current === boardRef.current) gestureRef.current = roomy;
        if (roomy !== next) setBoard(roomy);
        else if (next !== boardRef.current) { boardRef.current = next; setBoardState(next); }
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
            const made = addCard(boardRef.current, { x: p.x - 130, y: p.y - 24, chosen: true });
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
      const together = moveTogetherRef.current !== event.altKey; // off / Alt: move just the wrapper and leave its cards behind
      const drag = { x: event.clientX, y: event.clientY, moved: false, together };
      trackPointer(event, {
        move: (e) => {
          const dxs = e.clientX - drag.x; const dys = e.clientY - drag.y;
          if (!drag.moved) { if (Math.hypot(dxs, dys) < 3) return; drag.moved = true; beginGesture(); setDragging(true); }
          const zoom = viewRef.current.zoom;
          setBoard((drag.together ? moveCluster : moveClusterFrame)(boardRef.current, id, dxs / zoom, dys / zoom));
          drag.x = e.clientX; drag.y = e.clientY;
        },
        up: () => { if (drag.moved) { if (!drag.together) setBoard(assignClusters(boardRef.current)); endGesture(); setDragging(false); } },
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
  keyState.current = { active, tool, selectedEdge, editing, modal };
  const switchTool = useCallback((next) => {
    setConnectFrom(null); setEditing(null); setTextEditing(null);
    if (SKETCH_TOOLS.has(next)) { setSelected([]); setSelectedEdge(null); setMmSel(null); }
    setTool((current) => {
      // P toggles between pen and highlighter once a brush is in hand; every other key toggles back to Select.
      if (next === "pen" && (current === "pen" || current === "highlighter")) return current === "pen" ? "highlighter" : "pen";
      return current === next ? "select" : next;
    });
  }, []);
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
        if (state.modal) { own(() => setModal(null)); return; } // works even from inside the modal's search or checkboxes
        if (typing) return;
        if (state.tool === "connect" || connectFromRef.current || SKETCH_TOOLS.has(state.tool)) { own(() => { setConnectFrom(null); setTool("select"); setEraserAt(null); }); return; }
        own(() => {
          setSelected([]); setSelectedEdge(null); setEdgeMenu(null); setMenu(null); setTagDraft(null); setMmSel(null); setMmEditing(null);
          // Release keyboard focus from a mind map node so Tab moves on instead of growing the map.
          if (document.activeElement instanceof HTMLElement && document.activeElement.closest("[data-mm-node]")) document.activeElement.blur();
        });
        return;
      }
      if (typing) return;
      if (target instanceof Element && target.closest("[role=dialog], .tb-menu, .tb-drawer")) return;
      if (event.code === "Space" && !mod && !(target instanceof Element && target.closest("[data-mm-node], button, a, [role=menuitem]"))) {
        event.preventDefault(); // no page scroll; hold Space and drag to pan
        if (!spaceRef.current) { spaceRef.current = true; setSpaceHeld(true); }
        return;
      }
      if (mod && key === "z") return own(event.shiftKey ? doRedo : doUndo);
      if (mod && key === "y") return own(doRedo);
      // Mind map nodes own their keys (Tab, Enter, arrows, Space, Delete...): the layer handles them on the focused node.
      if (target instanceof Element && target.closest("[data-mm-node]")) return;
      // While a mind map node is selected the layer owns Tab / Enter / Delete / Space / arrows, wherever focus happens to be.
      if (mmActiveRef.current && !mod && MM_KEYS.has(event.key)) return;
      if (mod && key === "d") return own(() => {
        if (!selectedRef.current.length) return;
        const copy = duplicateCards(boardRef.current, selectedRef.current);
        const sketchCopy = duplicateSketchItems(copy.board, selectedRef.current);
        commit(sketchCopy.board); setSelected([...copy.cards.map((c) => c.id), ...sketchCopy.ids]);
      });
      if (mod && key === "a") return own(() => setSelected([
        ...boardRef.current.cards.map((c) => c.id), ...(boardRef.current.strokes || []).map((s) => s.id), ...(boardRef.current.texts || []).map((t) => t.id),
      ]));
      if (mod || event.altKey) return;
      if (!event.shiftKey && key === "b") return own(() => setDrawerOpen((open) => !open));
      if (event.key === "Delete" || event.key === "Backspace") return own(deleteSelection);
      if (event.key === "Enter" && selectedRef.current.length === 1 && isTextId(selectedRef.current[0])) {
        return own(() => setTextEditing(selectedRef.current[0]));
      }
      if ((event.key === "Tab" || event.key === "Enter" || event.key === "F2") && selectedRef.current.length === 1 && isSketchId(selectedRef.current[0])) return;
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
      if (key === "h") return own(() => { setTool((t) => (t === "pan" ? "select" : "pan")); setConnectFrom(null); });
      if (key === "g") return own(() => setMoveTogether((on) => !on));
      if (key === "n") return own(newCardAtCenter);
      if (key === "c") return own(newClusterAtCenter);
      if (key === "l") return own(() => setTool((t) => { setConnectFrom(null); return t === "connect" ? "select" : "connect"; }));
      if (key === "p") return own(() => switchTool("pen"));
      if (key === "e") return own(() => switchTool("eraser"));
      if (key === "t") return own(() => switchTool("text"));
      if (key === "s") return own(() => switchTool("sticky"));
    };
    const onKeyUp = (event) => { if (event.code === "Space" && spaceRef.current) { spaceRef.current = false; setSpaceHeld(false); } };
    const onBlur = () => { if (spaceRef.current) { spaceRef.current = false; setSpaceHeld(false); } };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("keyup", onKeyUp, true); window.removeEventListener("blur", onBlur); };
  }, [commit, deleteSelection, doRedo, doUndo, fit, newCardAtCenter, newClusterAtCenter, setSelected, switchTool]);
  const connectFromRef = useRef(null);
  connectFromRef.current = connectFrom;

  useEffect(() => { if (tool !== "connect") setConnectFrom(null); if (tool !== "eraser") setEraserAt(null); }, [tool]);

  // ---- derived ----
  const cardsById = useMemo(() => new Map(board.cards.map((card) => [card.id, card])), [board.cards]);
  const openQuestions = useMemo(() => unresolvedQuestions(board), [board.cards, board.edges]); // eslint-disable-line react-hooks/exhaustive-deps
  const openIds = useMemo(() => new Set(openQuestions.map((card) => card.id)), [openQuestions]);
  // Brain dump panel adapters: the panel is store-agnostic, so map the board's scratchpad and cards onto its shapes.
  const [typeFilter, setTypeFilter] = useState(null);
  const dumpItems = useMemo(() => board.scratchpad.map((item) => {
    const { text, tags } = extractTags(item.text); // tags ride inline in the stored text (dropScratch reads them from there)
    return { id: item.id, text, tags, type: SEMANTIC_TYPES[item.type] ? item.type : null, createdAt: item.createdAt };
  }), [board.scratchpad]);
  const dumpCards = useMemo(() => board.cards.map((card) => ({
    id: card.id, type: card.type, title: card.title, x: card.x, y: card.y, width: card.width, height: card.height,
    resolved: card.type === "question" && !openIds.has(card.id),
  })), [board.cards, openIds]);
  const counts = useMemo(() => {
    const map = new Map();
    board.cards.forEach((card) => { if (card.clusterId) map.set(card.clusterId, (map.get(card.clusterId) || 0) + 1); });
    return map;
  }, [board.cards]);
  const edgeGeoms = useMemo(() => board.edges.map((edge) => ({ edge, geometry: edgeGeometry(board, edge) })).filter((item) => item.geometry), [board]);
  // The action bar (with the type picker) stays up while a card is being edited, so a new card's type can be chosen right away.
  const single = selected.length === 1 && !dragging ? cardsById.get(selected[0]) : null;
  const linkedCluster = single && single.clusterId ? board.clusters.find((c) => c.id === single.clusterId) || null : null;
  const overCluster = single && !linkedCluster ? clusterUnderCard(board, single) : null; // resting on a cluster it is not linked to
  const mmActiveRef = useRef(false);
  const mindMaps = board.mindMaps || NO_MAPS;
  const strokes = board.strokes || NO_MAPS;
  const texts = board.texts || NO_MAPS;
  const isEmpty = !board.cards.length && !board.clusters.length && !mindMaps.length && !strokes.length && !texts.length;
  const singleText = selected.length === 1 && !dragging && !textEditing && !isSketchTool && isTextId(selected[0]) ? texts.find((t) => t.id === selected[0]) || null : null;
  const textToolbarPos = singleText ? worldToScreen(view, singleText.x + singleText.width / 2, singleText.y) : null;
  const makeCardFromText = () => {
    if (!singleText) return;
    const created = addCard(deleteSketchItems(boardRef.current, [singleText.id]), { ...stickyToCardInput(singleText), avoidOverlap: false });
    commit(created.board); setSelected([created.card.id]);
    flash("Turned into a card. Press 1-4 to change its type.");
  };
  // A selection can outlive its node (undo, delete elsewhere): only hand the layer ids that still exist.
  const mmSelectedId = useMemo(() => (mmSel && mindMaps.some((m) => m.nodes.some((n) => n.id === mmSel)) ? mmSel : null), [mmSel, mindMaps]);
  mmActiveRef.current = Boolean(mmSelectedId && !mmEditing);
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;
  const zoomPercent = Math.round(view.zoom * 100);
  // Needed now and then: in "…", which closes itself in the dock on the left.
  const moreItems = [
    { label: "Tidy up", note: "Sort loose cards into groups by type", disabled: board.cards.length < 2, run: () => { setMenu(null); tidyUp(); } },
    { label: "Move cards with their group", note: "G, or hold Alt while dragging", on: moveTogether, run: () => setMoveTogether((on) => !on) },
    { label: "Send to Todo", note: "Insights and hypotheses become tasks", run: () => { setMenu(null); setModal({ type: "send", kind: "todo" }); } },
    { label: "Copy as outline", note: "Markdown, to paste in a page", run: () => { setMenu(null); setModal({ type: "send", kind: "outline" }); } },
  ];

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
  const sketchHint = { pen: "Drawing · P switches to the highlighter · Esc to finish", highlighter: "Highlighting · P switches to the pen · Esc to finish", eraser: "Erasing ink · Esc to finish", text: "Click to place text", sticky: "Click to drop a sticky" }[tool];

  return (
    <div ref={rootRef} className={`tb-root${live?.locked ? " is-locked" : ""}${raised ? " is-raised" : ""} ${isDarkTheme ? "is-dark" : "is-light"}`} data-testid="thinking-board" aria-label="Brainstorming">
      {/* stage */}
      <div
        ref={stageRef}
        className={`tb-stage${panning ? " is-panning" : ""}${tool === "connect" ? " is-connecting" : ""}${tool === "pan" || spaceHeld ? " is-hand" : ""}${marquee ? " is-marquee" : ""}${selected.length > 1 ? " has-many-selected" : ""}${isSketchTool ? ` is-sketching is-tool-${tool}` : ""}`}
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

          <MindMapLayer
            maps={mindMaps}
            selectedId={mmSelectedId}
            editingId={mmSelectedId ? mmEditing : null}
            zoom={view.zoom}
            onSelect={mmSelect}
            onEditingChange={setMmEditing}
            onChange={mmChange}
            onGesture={mmGesture}
            onDropThought={mmDropThought}
            onReveal={revealRect}
            onPan={mmPan}
            onNotice={flash}
            enabled={active}
          />

          <svg className="tb-edges" width="1" height="1" aria-hidden="true">
            <defs>
              <marker id="tb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M1 1.5 9 5 1 8.5" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></marker>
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
              editLine={editing?.id === card.id ? editing.line : undefined}
              editChecklist={editing?.id === card.id && editing.checklist}
              linkable={Boolean(link && link.targetId === card.id) || (tool === "connect" && connectFrom && connectFrom !== card.id)}
              openQuestion={openIds.has(card.id)}
              dimmed={Boolean(typeFilter) && card.type !== typeFilter}
            />
          ))}

          <InkLayer kind="highlighter" strokes={strokes} live={liveStroke} selectedIds={selected} interactive={tool === "select"} isDark={isDarkTheme}
            onStrokePointerDown={actions.sketchItemPointerDown} />

          {texts.map((item) => (
            <SketchText key={item.id} item={item} actions={actions} interactive={!isSketchTool}
              selected={selected.includes(item.id)} editing={textEditing === item.id} />
          ))}

          <InkLayer kind="pen" strokes={strokes} live={liveStroke} selectedIds={selected} interactive={tool === "select"} isDark={isDarkTheme}
            onStrokePointerDown={actions.sketchItemPointerDown} />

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

        {isSketchTool && (
          <div className="tb-sketch-capture" aria-hidden="true"
            onPointerDown={actions.sketchPointerDown} onPointerMove={actions.sketchPointerMove} onPointerLeave={() => { if (tool === "eraser") setEraserAt(null); }} />
        )}
        {eraserAt && <div className="tb-eraser-ring" aria-hidden="true" style={{ left: eraserAt.x, top: eraserAt.y, width: ERASER_RADIUS * 2, height: ERASER_RADIUS * 2 }} />}

        {singleText && textToolbarPos && (
          <SketchTextToolbar item={singleText} pos={textToolbarPos} Icon={Icon} icons={ICONS}
            onColor={(color) => commit((b) => updateText(b, singleText.id, { color }))}
            onSize={(size) => commit((b) => updateText(b, singleText.id, { size }))}
            onFont={(font) => commit((b) => updateText(b, singleText.id, { font }))}
            onMakeCard={makeCardFromText}
            onDelete={deleteSelection} />
        )}

        {marquee && <div className="tb-marquee" aria-hidden="true" style={{ left: Math.min(marquee.x0, marquee.x1), top: Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }} />}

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
            <button type="button" className="tb-tool-btn" title="Things to tick off: Enter adds the next one" onClick={() => actions.checklist(single.id)}><Icon size={14}>{ICONS.todo}</Icon><span className="dock-word">Checklist</span></button>
            {tagDraft === null ? (
              <button type="button" className="tb-tool-btn" title="Add a tag" onClick={() => setTagDraft("")}><Icon size={14}>{ICONS.tag}</Icon><span className="dock-word">Tag</span></button>
            ) : (
              <input autoFocus className="tb-tag-input" value={tagDraft} placeholder="#tag" aria-label="New tag" onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") submitTag(); if (event.key === "Escape") setTagDraft(null); }} onBlur={submitTag} />
            )}
            {linkedCluster && (
              <button type="button" className="tb-tool-btn is-linked" aria-label={`Unlink from ${linkedCluster.title || "group"}`}
                title={`Linked to “${linkedCluster.title || "Group"}”: it moves with the group. Click to unlink (the card stays where it is).`}
                onClick={() => commit((b) => unlinkCards(b, [single.id]))}><Icon size={14}>{ICONS.unlink}</Icon><span className="dock-word">Unlink</span></button>
            )}
            {overCluster && (
              <button type="button" className="tb-tool-btn" aria-label={`Link to ${overCluster.title || "group"}`}
                title={`Link to “${overCluster.title || "Group"}” so they move together`}
                onClick={() => commit((b) => linkCardsToCluster(b, [single.id], overCluster.id))}><Icon size={14}>{ICONS.link}</Icon><span className="dock-word">Link</span></button>
            )}
            <button type="button" className="tb-tool-btn" aria-label="Duplicate card" title="Duplicate (Ctrl+D)" onClick={() => { const copy = duplicateCards(boardRef.current, [single.id]); commit(copy.board); setSelected(copy.cards.map((c) => c.id)); }}><Icon size={14}>{ICONS.copy}</Icon></button>
            <button type="button" className="tb-tool-btn" aria-label="Send to Todo" title="Send to Todo" onClick={sendToTodo}><Icon size={14}>{ICONS.export}</Icon></button>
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

        {isEmpty && !dismissedEmpty && !isSketchTool && (
          <EmptyStart active={active} onTopic={startTopic} onFramework={insertFramework}
            onMore={() => setModal({ type: "gallery" })} onBlank={() => setDismissedEmpty(true)} />
        )}

        {mmSelectedId && !mmEditing && !showHint && (
          <div className="tb-hint" role="status">Tab child · Enter sibling · Space edit · / collapse · Del remove · arrows move</div>
        )}
        {showHint && oneBar && (
          <div className="tb-hint" role="status">
            {link ? "Release on a card to connect, or on empty canvas to add a connected card" : connectFrom ? "Now click the card to connect to" : "Click a card to start a connector. Esc to stop."}
          </div>
        )}
        {sketchHint && oneBar && !showHint && <div className="tb-hint" role="status">{sketchHint}</div>}
        {notice && <div className="tb-toast" role="status">{notice}</div>}
      </div>

      {oneBar && <>
        <BoardDock label="Drawing tools" isDark={isDarkTheme} more={[{ label: "Board", items: moreItems }]} tools={[
          { id: "select", label: "Select", title: "Select (V) · drag empty space to select several", icon: "select", on: tool === "select", run: () => { setTool("select"); setConnectFrom(null); } },
          { id: "hand", label: "Move", title: "Move around the board (H) · or hold Space and drag", icon: "hand", on: tool === "pan", run: () => { setTool(tool === "pan" ? "select" : "pan"); setConnectFrom(null); } },
          { id: "connect", label: "Connect", title: "Connect two cards with a line (L)", icon: "arrow", on: tool === "connect", run: () => { setConnectFrom(null); setTool(tool === "connect" ? "select" : "connect"); } },
          { id: "draw", label: "Draw", title: "Pen and highlighter (P)", icon: tool === "highlighter" ? "highlighter" : "pen", on: tool === "pen" || tool === "highlighter", run: () => (tool === "pen" || tool === "highlighter" ? setTool("select") : switchTool("pen")) },
          { id: "text", label: "Text", title: "Text (T) · click anywhere to write", icon: "text", on: tool === "text", run: () => switchTool("text") },
          { id: "eraser", label: "Eraser", title: "Eraser (E)", icon: "eraser", on: tool === "eraser", run: () => switchTool("eraser") },
        ]} />
        <FrameViewBar percent={zoomPercent} onUndo={canUndo ? doUndo : null} onRedo={canRedo ? doRedo : null}
          onResetZoom={() => zoomBy(1 / viewRef.current.zoom)} onFit={fit} onFocus={onToggleZen} focused={isZen} panel={() => <ViewPanel />} />
      </>}
      {!oneBar && <PhoneIdeas onAdd={addIdea} onUndo={canUndo ? doUndo : null} onRedo={canRedo ? doRedo : null} onFit={isEmpty ? null : fit}
        inHand={tool !== "select" || boxing} hint={boxing ? "Drag a box around the cards" : { pan: "Drag to move the board", connect: connectFrom ? "Tap the card to connect to" : "Tap a card to start a line", pen: "Draw on the board", highlighter: "Highlight on the board", eraser: "Rub over what you drew", text: "Tap where the text goes", sticky: "Tap where the note goes" }[tool]} onDone={() => { setBoxing(false); setTool("select"); setConnectFrom(null); }}
        tools={[
          { label: "Card", icon: ICONS.card, run: newCardAtCenter },
          { label: "Group", icon: ICONS.cluster, run: newClusterAtCenter },
          { label: "Connect", icon: ICONS.connect, run: () => { setConnectFrom(null); setTool("connect"); } },
          { label: "Sticky", icon: ICONS.sticky, run: () => switchTool("sticky") },
          { label: "Text", icon: ICONS.text, run: () => switchTool("text") },
          { label: "Draw", icon: ICONS.pen, run: () => switchTool("pen") },
          { label: "Eraser", icon: ICONS.eraser, run: () => switchTool("eraser") },
          { label: "Select several", icon: ICONS.select, run: () => { setTool("select"); setBoxing(true); } },
        ]}
        board={[
          { label: "Frameworks", icon: ICONS.frame, note: "Ready-made boards to fill in", run: () => setModal({ type: "gallery" }) },
          { label: "Brain dump", icon: ICONS.drawer, note: "Write many thoughts first, place them later", run: () => setDrawerOpen(true) },
          ...moreItems.map(({ note, ...item }) => ({ ...item, note: item.on === undefined ? note : undefined })),
        ]} />}

      {/* status cluster (bottom-right): open questions. Save state lives in the tab; the scratchpad toggle is in the dock. */}
      <div className="tb-status" role="group" aria-label="Board status">
        {openQuestions.length > 0 && !drawerOpen && (
          <button type="button" className="tb-open-chip" onClick={nextOpenQuestion} title="Jump to the next question with no insight or hypothesis linked">
            {openQuestions.length} open {openQuestions.length === 1 ? "question" : "questions"} · jump to next
          </button>
        )}
      </div>

      {isSketchTool && (
        <SketchOptionsBar
          tool={tool} isDark={isDarkTheme} ink={ink}
          onInk={(kind, patch) => {
            if (kind === "tool") { setTool(patch); return; }
            setInk((current) => ({ ...current, [kind]: { ...current[kind], ...patch } }));
          }}
          stickyColor={stickyColor} onStickyColor={setStickyColor}
          textSize={textSize} onTextSize={setTextSize}
          textFont={textFont} onTextFont={setTextFont}
        />
      )}

      {/* tool dock (bottom-centre): every button says its name, and only the tool in hand is lit */}
      {oneBar && <div ref={dockRef} className="tb-dock is-parts" role="toolbar" aria-label="Board tools">
        <DockButton icon={ICONS.card} name="Card" title="New card (N)" onClick={newCardAtCenter} />
        <DockButton icon={ICONS.cluster} name="Group" title="New group to put cards in (C)" onClick={newClusterAtCenter} />
        <DockButton icon={ICONS.sticky} name="Sticky" title="Sticky note (S) · Tab inside one adds the next" on={tool === "sticky"} onClick={() => switchTool("sticky")} />
        {/* Frameworks and More open upwards; Brain dump sits between them. */}
        <TopActionBar
          menu={menu}
          onMenu={setMenu}
          onAddFramework={insertFramework}
          onExploreMore={() => { setMenu(null); setModal({ type: "gallery" }); }}
          more={null}
          frameworkIcon={ICONS.frame}
        >
          <DockButton icon={ICONS.drawer} name="Brain dump" title={drawerOpen ? "Close the Brain dump panel (B)" : "Open the Brain dump panel (B)"} expanded={drawerOpen} onClick={() => setDrawerOpen(!drawerOpen)}>
            {board.scratchpad.length > 0 && !drawerOpen && <b className="tb-badge">{board.scratchpad.length}</b>}
          </DockButton>
        </TopActionBar>
      </div>}

      {/* brain-dump panel */}
      {drawerOpen && (
        <BrainDumpPanel
          items={dumpItems}
          boardCards={dumpCards}
          filter={typeFilter}
          onFilterChange={setTypeFilter}
          onClose={() => setDrawerOpen(false)}
          onAdd={(drafts) => commit((b) => addScratchDrafts(b, drafts))}
          onAddAndPlace={(drafts) => {
            const before = boardRef.current;
            const added = addScratchDrafts(before, drafts);
            const newIds = added.scratchpad.slice(before.scratchpad.length).map((item) => item.id);
            if (!newIds.length) return;
            const c = centerPoint();
            const placed = dropAllScratch(added, c.x - 130, c.y - 56, Date.now(), 3, newIds);
            commit(placed.board); setSelected(placed.cards.map((card) => card.id)); revealCards(placed.cards);
          }}
          onRemove={(id) => commit((b) => removeScratch(b, id))}
          onPlace={(id, type, at) => {
            // Released over a mind map node: attach it there as a child branch instead of making a loose card.
            const nodeEl = at ? document.elementFromPoint(at.clientX, at.clientY)?.closest?.("[data-mm-node]") : null;
            if (nodeEl?.dataset.mmNode) { mmDropThought(nodeEl.dataset.mmNode, id); return; }
            // A pointer drag reports a screen point; a click on a type pill places at the centre of the free canvas.
            const p = at ? stagePoint(at.clientX, at.clientY) : null;
            const c = p ? { x: p.x - 130, y: p.y - 24 } : (() => { const m = centerPoint(); return { x: m.x - 130, y: m.y - 56 }; })();
            const dropped = dropScratch(boardRef.current, id, c.x, c.y, Date.now(), type);
            if (dropped.card) { commit(dropped.board); setSelected([dropped.card.id]); }
          }}
          onPlaceAll={() => {
            const c = centerPoint();
            const dropped = dropAllScratch(boardRef.current, c.x - 290, c.y - 90, Date.now(), 3);
            if (dropped.cards.length) { commit(dropped.board); setSelected(dropped.cards.map((card) => card.id)); revealCards(dropped.cards); }
          }}
          onJumpToCard={(card) => focusCard(card)}
        />
      )}

      {modal?.type === "gallery" && <FrameworkGalleryModal onClose={() => setModal(null)} onAdd={insertFramework} />}
      {modal?.type === "send" && (
        <ExportPreviewModal board={board} selectedIds={selected} initialKind={modal.kind} onClose={() => setModal(null)} onAddToTodo={addCheckedToTodo} />
      )}
    </div>
  );
}
