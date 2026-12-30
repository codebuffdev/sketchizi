import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight } from "./icons.jsx";
import { BlockedPill, CanvasPill, CheckCircle, DueLabel } from "./TaskParts.jsx";
import FocusButton from "./FocusButton.jsx";
import { isLate } from "./dayModel.js";
import {
  GRAPH_CARD_HEIGHT, GRAPH_CARD_WIDTH, NO_BLOCKERS, PRIORITIES, STATUSES, STATUS_LABELS, bezierPath, canConnect, formatBlockerNames, localDateString,
} from "./taskModel.js";
import { ARROW_GAP, routeAround } from "./graphRoutes.js";
import { isTimed } from "./taskTimer.js";
import { taskActions, useTaskStore } from "./useTaskStore.js";

// ------------------------------------------------------------------- List

function SubtaskCounter({ task, open, onToggle }) {
  if (!task.subtasks.length) return null;
  const done = task.subtasks.filter((s) => s.done).length;
  return (
    <button type="button" className={`tm-subcount${open ? " is-open" : ""}`} aria-expanded={open} aria-label={`Steps ${done} of ${task.subtasks.length}`}
      onClick={(e) => { e.stopPropagation(); onToggle(task.id); }}>
      {open ? <ChevronDown size={11} strokeWidth={2.4} /> : <ChevronRight size={11} strokeWidth={2.4} />}{done} of {task.subtasks.length}
    </button>
  );
}

/** One dot for each Pomodoro done; more than four are a number. */
function Rounds({ count }) {
  if (!count) return null;
  return <span className="tm-rounds" role="img" aria-label={`${count} ${count === 1 ? "Pomodoro" : "Pomodoros"} done`} title={`${count} ${count === 1 ? "Pomodoro" : "Pomodoros"} done`}>{count > 4 ? <><i />{count}</> : Array.from({ length: count }, (_, index) => <i key={index} />)}</span>;
}

/** The day and the time. `today: false` leaves the day out where the list already says it. */
function When({ task, today = true }) {
  const day = today && task.dueDate;
  if (!day && !task.timeSlot) return null;
  return <span className={`tm-row-when${isLate(task) ? " is-late" : ""}`}>{day && <DueLabel dueDate={task.dueDate} />}{task.timeSlot}</span>;
}

function TaskRow({ task, group = "", blockerMap, focused, expanded, onFocus, onOpen, onToggleExpand, onOpenCanvas }) {
  const done = task.status === "DONE";
  const running = useTaskStore((s) => isTimed(s.timer, task.id));
  const blockers = blockerMap.get(task.id) || NO_BLOCKERS;
  const { name } = PRIORITIES[task.priority];
  return (
    <li className="tm-row-wrap">
      <div className={`tm-row is-p${task.priority}${focused ? " is-focused" : ""}${running ? " is-running" : ""}${done ? " is-done" : ""}${blockers.length ? " is-blocked" : ""}`} data-task-id={task.id}
        onClick={() => { onFocus(task.id); onOpen(task.id); }}>
        <CheckCircle done={done} label={`Mark ${task.title} ${done ? "incomplete" : "complete"}`} onToggle={() => taskActions.toggleDone(task.id)}
          locked={blockers.length > 0} lockedHint={`Blocked by: ${formatBlockerNames(blockers)}`} hint={`${name} priority`} />
        <span className="tm-row-title" title={task.title}>{task.title}{task.priority < 2 && <span className="tm-sr">, {name.toLowerCase()} priority</span>}</span>
        {blockers.length > 0 && <BlockedPill blockers={blockers} />}
        <SubtaskCounter task={task} open={expanded} onToggle={onToggleExpand} />
        {task.tag && <span className="tm-tag">#{task.tag}</span>}
        <CanvasPill link={task.linkedCanvas} onOpen={onOpenCanvas} />
        <Rounds count={task.pomodorosCompleted} />
        <When task={task} today={group !== "today"} />
        <FocusButton task={task} />
      </div>
      {expanded && task.subtasks.length > 0 && (
        <ul className="tm-subtasks">
          {task.subtasks.map((sub) => (
            <li key={sub.id}>
              <CheckCircle done={sub.done} label={`Mark step ${sub.title} ${sub.done ? "incomplete" : "complete"}`} onToggle={() => taskActions.toggleSubtask(task.id, sub.id)} />
              <span className={sub.done ? "is-done" : ""}>{sub.title}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function ListView({ tasks, groups, blockerMap, focusId, expandedIds, completedOpen, onToggleCompleted, onFocus, onOpen, onToggleExpand, onOpenCanvas, emptyMessage }) {
  const completed = tasks.filter((t) => t.status === "DONE");
  const row = (task, group) => <TaskRow key={task.id} task={task} group={group} blockerMap={blockerMap} focused={focusId === task.id} expanded={expandedIds.has(task.id)}
    onFocus={onFocus} onOpen={onOpen} onToggleExpand={onToggleExpand} onOpenCanvas={onOpenCanvas} />;
  return (
    <div className="tm-list">
      {groups.map((group) => (
        <section key={group.id} className={`tm-group is-${group.id}`} aria-label={group.name}>
          <h2>{group.name}<em>{group.tasks.length}</em>
            {group.id === "late" && <button type="button" onClick={() => taskActions.moveToDate(group.tasks.map((t) => t.id), localDateString())}>Move to today</button>}</h2>
          <ul>{group.tasks.map((task) => row(task, group.id))}</ul>
        </section>
      ))}
      {!groups.length && <div className="tm-empty" role="status"><strong>{emptyMessage.title}</strong><span>{emptyMessage.body}</span></div>}
      {completed.length > 0 && (
        <section className="tm-completed">
          <div className="tm-completed-head">
            <button type="button" className="tm-completed-toggle" aria-expanded={completedOpen} onClick={onToggleCompleted}>
              {completedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<strong>Done</strong><em>{completed.length}</em>
            </button>
            {completedOpen && <button type="button" className="tm-link-btn" title="Delete every finished task" onClick={() => taskActions.clearCompleted()}>Clear</button>}
          </div>
          {completedOpen && <ul>{completed.map((task) => row(task, ""))}</ul>}
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Board

/** The small line under a title on the Board. */
function TaskFacts({ task, blockers }) {
  const steps = task.subtasks.length;
  if (!blockers.length && !task.dueDate && !task.timeSlot && !task.tag && !steps && !task.pomodorosCompleted) return null;
  return (
    <div className="tm-card-meta">
      {blockers.length > 0 && <BlockedPill blockers={blockers} />}
      <When task={task} />
      {steps > 0 && <span className="tm-card-steps">{task.subtasks.filter((s) => s.done).length} of {steps}</span>}
      {task.tag && <span className="tm-tag">#{task.tag}</span>}
      <Rounds count={task.pomodorosCompleted} />
    </div>
  );
}

function BoardCard({ task, blockers, next, focused, dragging, onDrag, onFocus, onOpen, onOpenCanvas }) {
  const done = task.status === "DONE";
  const running = useTaskStore((s) => isTimed(s.timer, task.id));
  const { name } = PRIORITIES[task.priority];
  return (
    <article className={`tm-card is-p${task.priority}${blockers.length ? " is-blocked" : ""}${focused ? " is-focused" : ""}${running ? " is-running" : ""}${done ? " is-done" : ""}${dragging ? " is-dragging" : ""}`}
      draggable data-task-id={task.id}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", task.id); e.dataTransfer.effectAllowed = "move"; onDrag(task.id); }}
      onDragEnd={() => onDrag(null)}
      onClick={() => { onFocus(task.id); onOpen(task.id); }}>
      <CheckCircle done={done} locked={blockers.length > 0} lockedHint={`Blocked by: ${formatBlockerNames(blockers)}`} hint={`${name} priority`} label={`Mark ${task.title} ${done ? "incomplete" : "complete"}`} onToggle={() => taskActions.toggleDone(task.id)} />
      <div className="tm-card-body">
        <div className="tm-card-title">{task.title}{task.priority < 2 && <span className="tm-sr">, {name.toLowerCase()} priority</span>}</div>
        <TaskFacts task={task} blockers={blockers} />
        <CanvasPill link={task.linkedCanvas} onOpen={onOpenCanvas} />
      </div>
      <div className="tm-card-actions">
        <FocusButton task={task} />
        {next && <button type="button" className="tm-card-next" aria-label={`Move ${task.title} to ${STATUS_LABELS[next]}`} title={`Move to ${STATUS_LABELS[next]}`} onClick={(e) => { e.stopPropagation(); taskActions.setStatus(task.id, next); }}><ArrowRight size={16} /></button>}
      </div>
    </article>
  );
}

export function BoardView({ columns, blockerMap, focusId, onFocus, onOpen, onOpenCanvas }) {
  const [overColumn, setOverColumn] = useState(null);
  const [dragId, setDragId] = useState(null);
  const drop = (status, event) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain") || dragId;
    setOverColumn(null);
    setDragId(null);
    if (id) taskActions.setStatus(id, status);
  };
  return (
    <div className="tm-board">
      {STATUSES.map((status) => {
        const column = columns[status];
        const next = STATUSES[STATUSES.indexOf(status) + 1];
        return (
          <section key={status} className={`tm-column${overColumn === status ? " is-over" : ""}`} aria-label={STATUS_LABELS[status]}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overColumn !== status) setOverColumn(status); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverColumn(null); }}
            onDrop={(e) => drop(status, e)}>
            <header><strong>{STATUS_LABELS[status]}</strong><em className={`tm-count-badge${status === "DONE" ? " is-done" : ""}`}>{column.length}</em></header>
            <div className="tm-column-body">
              {column.map((task) => (
                <BoardCard key={task.id} task={task} blockers={blockerMap.get(task.id) || NO_BLOCKERS} next={next} focused={focusId === task.id} dragging={dragId === task.id}
                  onDrag={(id) => { setDragId(id); if (!id) setOverColumn(null); }} onFocus={onFocus} onOpen={onOpen} onOpenCanvas={onOpenCanvas} />
              ))}
              {!column.length && <div className="tm-column-empty">Drop tasks here</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ Graph

const DRAG_THRESHOLD = 4;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 1.5;
const GRID_SIZE = 20;
const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/**
 * Full-bleed infinite dot-grid canvas (fixed inset-0). Background drag pans (graphPan), the mouse
 * wheel zooms 50–150% (graphZoom). Every pointer position is converted to world coordinates with
 * (clientX - rect.left - graphPan.x) / graphZoom so node drags and dependency wires stay 1:1.
 */
export function GraphView({ tasks, allTasks, blockerMap, edges, focusId, onFocus, onOpen, onNotice, showCompletedOnGraph, completedCount, viewStateRef, home, openId }) {
  const rootRef = useRef(null);
  const [graphPan, setGraphPan] = useState(() => viewStateRef?.current?.pan || { x: 0, y: 0 });
  const [graphZoom, setGraphZoom] = useState(() => viewStateRef?.current?.zoom || 1);
  const [panning, setPanning] = useState(false);
  const viewRef = useRef({ pan: graphPan, zoom: graphZoom });
  viewRef.current = { pan: graphPan, zoom: graphZoom };
  if (viewStateRef) viewStateRef.current = viewRef.current;   // lets the parent place new tasks in the visible area
  const panDrag = useRef(null);
  const [drag, setDrag] = useState(null);       // {id, x, y} in world coordinates
  const [wiring, setWiring] = useState(null);   // {from, armed, x, y} in world coordinates
  const [hoverEdge, setHoverEdge] = useState(null);
  const wiringRef = useRef(null);
  wiringRef.current = wiring;
  const suppressOpen = useRef(false);

  const visible = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const posOf = (task) => (drag && drag.id === task.id ? { x: drag.x, y: drag.y } : task.graphPos);

  // Screen -> world: (clientX - rect.left - graphPan.x) / graphZoom
  const toLocal = (clientX, clientY) => {
    const rect = rootRef.current.getBoundingClientRect();
    const { pan, zoom } = viewRef.current;
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
  };

  // Wheel zoom, anchored on the cursor. Native listener: React's onWheel is passive and cannot preventDefault.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const { pan, zoom } = viewRef.current;
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const next = clampZoom(zoom * Math.exp(-delta * 0.0015));
      if (next === zoom) return;
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const k = next / zoom;
      const nextPan = { x: cx - (cx - pan.x) * k, y: cy - (cy - pan.y) * k };
      viewRef.current = { pan: nextPan, zoom: next };
      setGraphZoom(next);
      setGraphPan(nextPan);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // A card that opens under its own panel moves out from below it, and the board with it.
  useEffect(() => {
    const card = openId && rootRef.current?.querySelector(`[data-graph-card][data-task-id="${CSS.escape(openId)}"]`);
    const panel = document.querySelector(".tm-drawer");
    if (!card || !panel || panel.offsetLeft < 400) return; // on a phone the panel covers everything
    const covered = card.getBoundingClientRect().right + 24 - panel.offsetLeft;
    if (covered > 0) setGraphPan((pan) => ({ ...pan, x: pan.x - covered }));
  }, [openId]);

  const resetView = () => { setGraphZoom(1); setGraphPan(home); };

  const onRootPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.("[data-graph-card], .tm-wire-hit")) return;   // cards drag themselves; wires are click targets
    if (wiringRef.current?.armed) setWiring(null);
    panDrag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: viewRef.current.pan.x, oy: viewRef.current.pan.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setPanning(true);
  };
  const onRootPointerMove = (e) => {
    const d = panDrag.current;
    if (!d || d.id !== e.pointerId) return;
    setGraphPan({ x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy });
  };
  const endPan = (e) => {
    const d = panDrag.current;
    if (!d || d.id !== e.pointerId) return;
    panDrag.current = null;
    setPanning(false);
  };

  // A wire in progress is dropped if its source task is deleted/completed/hidden meanwhile.
  useEffect(() => { if (wiring && !visible.has(wiring.from)) setWiring(null); }, [wiring, visible]);

  const validTargets = useMemo(() => {
    if (!wiring) return null;
    return new Set(tasks.filter((t) => canConnect(allTasks, edges, wiring.from, t.id).ok).map((t) => t.id));
  }, [wiring, tasks, allTasks, edges]);

  // The store validates (self-link, duplicate, cycle) and raises the toast itself, so every refusal is explained.
  const connect = (from, to) => taskActions.connect(from, to);

  // While wiring: track the cursor, finish a drag-wire on release, cancel on Escape.
  useEffect(() => {
    if (!wiring) return undefined;
    const move = (e) => setWiring((w) => (w ? { ...w, ...toLocal(e.clientX, e.clientY) } : w));
    const up = (e) => {
      const w = wiringRef.current;
      if (!w || w.armed) return;
      const moved = Math.hypot(e.clientX - w.startX, e.clientY - w.startY);
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const targetId = hit?.closest?.("[data-graph-card]")?.getAttribute("data-task-id");
      // Dropping on another task connects; dropping a dragged wire back on its own card is a refused self-link (toast).
      if (targetId && (targetId !== w.from || moved >= DRAG_THRESHOLD)) {
        // The click that follows releasing on a card must not also open its inspector (it would cover the toast).
        if (targetId === w.from) suppressOpen.current = true;
        connect(w.from, targetId);
        setWiring(null);
        return;
      }
      if (moved < DRAG_THRESHOLD && hit?.closest?.("[data-port='out']")?.closest("[data-graph-card]")?.getAttribute("data-task-id") === w.from) {
        setWiring({ ...w, armed: true });         // plain click on the output port: click-to-connect mode
      } else setWiring(null);
    };
    const key = (e) => { if (e.key === "Escape") setWiring(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(wiring), wiring?.from]);

  const startWire = (event, task) => {
    event.stopPropagation();
    event.preventDefault();
    const p = toLocal(event.clientX, event.clientY);
    setWiring({ from: task.id, armed: false, ...p, startX: event.clientX, startY: event.clientY });
  };

  const onCardPointerDown = (event, task) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (wiringRef.current?.armed) return;
    const p = toLocal(event.clientX, event.clientY);
    const pos = task.graphPos;
    suppressOpen.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.__tmDrag = { sx: event.clientX, sy: event.clientY, ox: p.x - pos.x, oy: p.y - pos.y, moved: false };
  };
  const onCardPointerMove = (event, task) => {
    const d = event.currentTarget.__tmDrag;
    if (!d) return;
    if (!d.moved && Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < DRAG_THRESHOLD) return;
    d.moved = true;
    const p = toLocal(event.clientX, event.clientY);
    setDrag({ id: task.id, x: Math.max(0, p.x - d.ox), y: Math.max(0, p.y - d.oy) });
  };
  const onCardPointerUp = (event, task) => {
    const d = event.currentTarget.__tmDrag;
    event.currentTarget.__tmDrag = null;
    const w = wiringRef.current;
    if (w?.armed) {                                // click-to-connect: this card is the target
      connect(w.from, task.id);                    // a click on its own card is refused with a toast
      setWiring(null);
      suppressOpen.current = true;
      return;
    }
    if (d?.moved) {
      suppressOpen.current = true;
      const p = toLocal(event.clientX, event.clientY);
      taskActions.moveGraph(task.id, { x: Math.max(0, p.x - d.ox), y: Math.max(0, p.y - d.oy) });
      setDrag(null);
    }
  };

  const around = useMemo(() => routeAround(edges, new Map(tasks.map((task) => [task.id, drag?.id === task.id ? drag : task.graphPos]))), [edges, tasks, drag]);
  const edgesToDraw = edges.filter((e) => visible.has(e.from) && visible.has(e.to));
  const portOut = (t) => { const p = posOf(t); return { x: p.x + GRAPH_CARD_WIDTH, y: p.y + GRAPH_CARD_HEIGHT / 2 }; };
  const portIn = (t) => { const p = posOf(t); return { x: p.x, y: p.y + GRAPH_CARD_HEIGHT / 2 }; };
  const wireFrom = wiring ? visible.get(wiring.from) : null;

  const toggleNodeDone = (task) => {
    const wasOpen = task.status !== "DONE";
    const result = taskActions.toggleDone(task.id);       // refused (with its own toast) while the task is blocked
    // An "unlocked" toast carries a Start action, so it wins over the hidden-completed hint.
    if (result?.ok && wasOpen && !showCompletedOnGraph && !result.unlocked?.length) onNotice("Done, and hidden. Turn Done back on to see it.");
  };

  // The dot grid scales and translates with the view so it feels infinite.
  const cell = GRID_SIZE * graphZoom;
  const dot = Math.min(1.6, Math.max(0.8, graphZoom));
  const gridStyle = {
    backgroundImage: `radial-gradient(var(--tm-line-strong) ${dot}px, transparent ${dot}px)`,
    backgroundSize: `${cell}px ${cell}px`,
    backgroundPosition: `${graphPan.x}px ${graphPan.y}px`,
  };

  return (
    <>
      <div className={`tm-graph-full${panning ? " is-panning" : ""}`} ref={rootRef} style={gridStyle} aria-label="Dependency graph"
        onPointerDown={onRootPointerDown} onPointerMove={onRootPointerMove} onPointerUp={endPan} onPointerCancel={endPan}>
        <div className="tm-graph-world" style={{ transform: `translate(${graphPan.x}px, ${graphPan.y}px) scale(${graphZoom})` }}>
          <svg className="tm-graph-svg" width="1" height="1">
            <defs>
              {/* Direction of a dependency: the arrowhead sits on the target's left input port (upstream ──▶ downstream). */}
              {[["tm-arrow", "tm-arrow"], ["tm-arrow-settled", "tm-arrow is-settled"], ["tm-arrow-hover", "tm-arrow is-hover"], ["tm-arrow-live", "tm-arrow is-live"]].map(([id, cls]) => (
                <marker key={id} id={id} className={cls} viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto">
                  <path d="M0.5,0.8 L9.5,5 L0.5,9.2 L2.9,5 Z" />
                </marker>
              ))}
            </defs>
            {edgesToDraw.map((edge) => {
              const from = visible.get(edge.from);
              const to = visible.get(edge.to);
              const a = portOut(from);
              const b = portIn(to);
              const d = around.get(edge.id) || bezierPath(a.x, a.y, b.x - ARROW_GAP, b.y);
              const hot = hoverEdge === edge.id;
              const settled = from.status === "DONE";
              const head = hot ? "tm-arrow-hover" : settled ? "tm-arrow-settled" : "tm-arrow";
              return (
                <g key={edge.id} data-edge-from={edge.from} data-edge-to={edge.to}>
                  <path className={`tm-wire${settled ? " is-settled" : ""}${hot ? " is-hover" : ""}`} d={d} fill="none" markerEnd={`url(#${head})`} />
                  <path className="tm-wire-hit" d={d} fill="none" onPointerEnter={() => setHoverEdge(edge.id)} onPointerLeave={() => setHoverEdge(null)}
                    onClick={() => { taskActions.removeEdge(edge.id); setHoverEdge(null); }}>
                    <title>{`${from.title} → ${to.title} · Click to remove this line`}</title>
                  </path>
                </g>
              );
            })}
            {wireFrom && (() => {
              const a = portOut(wireFrom);
              return <path className="tm-wire-live" d={bezierPath(a.x, a.y, wiring.x, wiring.y)} fill="none" markerEnd="url(#tm-arrow-live)" />;
            })()}
          </svg>
          {tasks.map((task) => {
            const p = posOf(task);
            const blockers = blockerMap.get(task.id) || NO_BLOCKERS;
            const isSource = wiring?.from === task.id;
            const valid = validTargets?.has(task.id);
            return (
              <div key={task.id} data-graph-card data-task-id={task.id}
                className={`tm-node is-p${task.priority}${blockers.length ? " is-blocked" : ""}${focusId === task.id ? " is-focused" : ""}${task.status === "DONE" ? " is-done" : ""}${drag?.id === task.id ? " is-dragging" : ""}${wiring && !isSource ? (valid ? " is-valid-target" : " is-invalid-target") : ""}`}
                style={{ left: p.x, top: p.y, width: GRAPH_CARD_WIDTH, height: GRAPH_CARD_HEIGHT }}
                onPointerDown={(e) => onCardPointerDown(e, task)} onPointerMove={(e) => onCardPointerMove(e, task)}
                onPointerUp={(e) => onCardPointerUp(e, task)} onPointerCancel={(e) => { e.currentTarget.__tmDrag = null; setDrag(null); }}
                onClick={(e) => { if (e.target.closest?.("[data-port]")) return; if (suppressOpen.current) { suppressOpen.current = false; return; } if (wiringRef.current?.armed) return; onFocus(task.id); onOpen(task.id); }}>
                <span data-port="in" className={`tm-port tm-port-in${wiring && valid ? " is-active" : ""}`} title="What must be done first arrives here" />
                <div className="tm-node-top">
                  <CheckCircle done={task.status === "DONE"} label={`Mark ${task.title} ${task.status === "DONE" ? "incomplete" : "complete"}`} onToggle={() => toggleNodeDone(task)} hint={`${PRIORITIES[task.priority].name} priority`}
                    locked={blockers.length > 0} lockedHint={`Blocked by: ${formatBlockerNames(blockers)}`} />
                  <span className="tm-node-title" title={task.title}>{task.title}</span>
                </div>
                <div className="tm-node-bottom">
                  <When task={task} />
                  {blockers.length > 0 && <BlockedPill blockers={blockers} short />}
                  <span className="tm-node-spacer" />
                  <FocusButton task={task} />
                </div>
                <span data-port="out" role="button" aria-label={`Connect from ${task.title}`}
                  className={`tm-port tm-port-out${isSource ? " is-source" : ""}`} title="Drag to the task that waits for this one"
                  onPointerDown={(e) => startWire(e, task)} />
              </div>
            );
          })}
        </div>
        {!tasks.length && <div className="tm-graph-empty">{completedCount && !showCompletedOnGraph ? "All tasks are completed (hidden)" : "No tasks in this view"}</div>}
      </div>
      <button type="button" className="tm-zoom-pill" onClick={resetView} title="Reset zoom and position" aria-label={`Zoom ${Math.round(graphZoom * 100)} percent. Reset view`}>
        {Math.round(graphZoom * 100)}%
      </button>
      <p className="tm-graph-hint">
        {wiring?.armed ? "Now click the task that waits for it. Esc stops" : "Drag from the dot on a card to the task that waits for it. Click a line to remove it"}
      </p>
    </>
  );
}
