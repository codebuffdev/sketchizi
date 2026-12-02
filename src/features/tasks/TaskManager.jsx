import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TaskDrawer from "./TaskDrawer.jsx";
import { CanvasPreviewModal, CommandPalette, MapModal, Toast, ZenOverlay } from "./TaskOverlays.jsx";
import { BoardView, GraphView, ListView } from "./TaskViews.jsx";
import {
  CalendarDays, Columns3, Flag, FolderKanban, List as ListIcon, ListChecks, Clock, MapIcon, Maximize, Plus, Search, Share2, SlidersHorizontal, Sparkles,
} from "./icons.jsx";
import { extractCanvasActionItems } from "./canvasActionItems.js";
import { SMART_VIEWS, STATUSES, TIME_SLOTS, filterTasks, matchesSmartView, parseQuickAdd, summarize } from "./taskModel.js";
import { taskActions, useTaskStore } from "./useTaskStore.js";

const VIEWS = [
  { id: "list", label: "List", Icon: ListIcon },
  { id: "board", label: "Board", Icon: Columns3 },
  { id: "graph", label: "Graph", Icon: Share2 },
];
const RAIL_ICONS = { all: ListChecks, today: CalendarDays, priority: Flag, "blocked-time": Clock };
const isTypingTarget = (el) => Boolean(el?.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable='']"));

function SmartRail({ open, onHover, active, onSelect, counts }) {
  return (
    <nav className={`tm-rail${open ? " is-open" : ""}`} aria-label="Smart views"
      onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)} onFocus={() => onHover(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onHover(false); }}>
      {SMART_VIEWS.map((view) => {
        const Icon = RAIL_ICONS[view.id];
        return (
          <button key={view.id} type="button" className={`tm-rail-item${active === view.id ? " is-active" : ""}`} aria-pressed={active === view.id}
            title={view.label} onClick={() => onSelect(view.id)}>
            <Icon size={16} /><span className="tm-rail-label">{view.label}</span><em>{counts[view.id]}</em>
          </button>
        );
      })}
    </nav>
  );
}

function QuickAdd({ onAdd }) {
  const [draft, setDraft] = useState("");
  const [priority, setPriority] = useState(2);
  const inputRef = useRef(null);
  const parsed = useMemo(() => (draft.trim() ? parseQuickAdd(draft, priority) : null), [draft, priority]);
  const submit = (event) => {
    event.preventDefault();
    if (!parsed || !parsed.title) return;
    onAdd(parsed);
    setDraft("");
    inputRef.current?.focus();
  };
  return (
    <form className="tm-quickadd" onSubmit={submit}>
      <Plus size={16} className="tm-quickadd-plus" />
      <input ref={inputRef} id="tm-quickadd-input" className="tm-quickadd-input" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)}
        placeholder="Add a task…  try “Ship release p1 #infra today”" aria-label="New task" enterKeyHint="done" autoComplete="off" />
      {parsed && (parsed.tag || parsed.dueDate || /(^|\s)p[0-3](\s|$)/i.test(draft)) && (
        <span className="tm-parse-preview" aria-live="polite">
          {/(^|\s)p[0-3](\s|$)/i.test(draft) && <b>P{parsed.priority}</b>}
          {parsed.tag && <b>#{parsed.tag}</b>}
          {parsed.dueDate && <b>{parsed.dueDate}</b>}
        </span>
      )}
      <button type="button" className={`tm-pri-cycle tm-pri-${priority}`} title="Default priority (click to cycle)" aria-label={`Default priority P${priority}. Click to change`}
        onClick={() => setPriority((p) => (p + 1) % 4)}>P{priority}</button>
      <button type="submit" className="tm-btn is-primary" disabled={!parsed}>Add</button>
    </form>
  );
}

function TimeStrip({ tasks, focusTask, onNotice }) {
  const assign = (slot) => {
    if (!focusTask) { onNotice("Select a task first (J/K or click a task)"); return; }
    taskActions.setTimeSlot(focusTask.id, focusTask.timeSlot === slot ? null : slot);
  };
  return (
    <section className="tm-strip" aria-label="Daily time blocks">
      <p className="tm-strip-hint">{focusTask ? <>Click an hour to schedule <strong>{focusTask.title}</strong></> : "Select a task, then click an hour to schedule it"}</p>
      <div className="tm-strip-slots">
        {TIME_SLOTS.map((slot) => {
          const inSlot = tasks.filter((t) => t.timeSlot === slot);
          const mine = focusTask?.timeSlot === slot;
          return (
            <button key={slot} type="button" className={`tm-slot${mine ? " is-assigned" : ""}${inSlot.length ? " has-tasks" : ""}`} onClick={() => assign(slot)}
              aria-pressed={mine} title={inSlot.map((t) => t.title).join("\n") || `Schedule at ${slot}`}>
              <span className="tm-slot-time">{slot}</span>
              <span className="tm-slot-task">{inSlot.length ? `${inSlot[0].title}${inSlot.length > 1 ? ` +${inSlot.length - 1}` : ""}` : "—"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function TaskManager({ isDarkTheme = false, canvasTabs = [], onNavigateToCanvas, getCanvasContext, legacyItems }) {
  const tasks = useTaskStore((s) => s.tasks);
  const edges = useTaskStore((s) => s.edges);
  const view = useTaskStore((s) => s.prefs.view);

  const [smartView, setSmartView] = useState("all");
  const [railHover, setRailHover] = useState(false);
  const [railPinned, setRailPinned] = useState(false);
  const [stripOpen, setStripOpen] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const [drawerId, setDrawerId] = useState(null);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [completedOpen, setCompletedOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [zenOpen, setZenOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);

  const notice = useCallback((message) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3200);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Bring over the old per-canvas Todo list once, so existing tasks aren't lost.
  useEffect(() => { taskActions.importLegacyTodos(legacyItems); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const now = Date.now();
  const visible = useMemo(() => filterTasks(tasks, smartView, now), [tasks, smartView]); // eslint-disable-line react-hooks/exhaustive-deps
  const { total, done, left, progress } = useMemo(() => summarize(tasks), [tasks]);
  const counts = useMemo(() => Object.fromEntries(SMART_VIEWS.map((v) => [v.id, tasks.filter((t) => t.status !== "DONE" && matchesSmartView(t, v.id, Date.now())).length])), [tasks]);
  const focusTask = tasks.find((t) => t.id === focusId) || null;
  const drawerTask = tasks.find((t) => t.id === drawerId) || null;

  // Keyboard navigation order mirrors what is on screen.
  const navIds = useMemo(() => {
    if (view === "board") return STATUSES.flatMap((s) => visible.filter((t) => t.status === s).map((t) => t.id));
    if (view === "graph") return visible.map((t) => t.id);
    const active = visible.filter((t) => t.status !== "DONE");
    return [...active, ...(completedOpen ? visible.filter((t) => t.status === "DONE") : [])].map((t) => t.id);
  }, [visible, view, completedOpen]);

  const stateRef = useRef({});
  stateRef.current = { navIds, focusId, drawerId, paletteOpen, mapOpen, zenOpen, preview };

  const moveFocus = useCallback((delta) => {
    const { navIds: ids, focusId: current, drawerId: openId } = stateRef.current;
    if (!ids.length) return;
    const index = ids.indexOf(current);
    const next = ids[index < 0 ? (delta > 0 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, index + delta))];
    setFocusId(next);
    if (openId) setDrawerId(next);
    requestAnimationFrame(() => document.querySelector(`[data-task-id="${CSS.escape(next)}"]`)?.scrollIntoView?.({ block: "nearest" }));
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      const s = stateRef.current;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        event.stopImmediatePropagation(); // keep the canvas command palette from also opening
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.isComposing) return;
      if (event.key === "Escape") {
        if (s.zenOpen || s.paletteOpen) return; // those handle their own Escape
        if (s.mapOpen) { setMapOpen(false); event.stopPropagation(); return; }
        if (s.preview) { setPreview(null); event.stopPropagation(); return; }
        if (s.drawerId && !isTypingTarget(event.target)) { setDrawerId(null); event.stopPropagation(); }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (s.paletteOpen || s.mapOpen || s.zenOpen || s.preview) return;
      const handled = () => { event.preventDefault(); event.stopPropagation(); };
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (key === "j" || key === "ArrowDown") { handled(); moveFocus(1); return; }
      if (key === "k" || key === "ArrowUp") { handled(); moveFocus(-1); return; }
      if (key === "Enter" && s.focusId) { handled(); setDrawerId(s.focusId); return; }
      if (!s.focusId) return;
      if (key === "x") { handled(); taskActions.toggleDone(s.focusId); return; }
      if (key === "t") { handled(); taskActions.toggleTimer(s.focusId); return; }
      if (["1", "2", "3", "4"].includes(key)) { handled(); taskActions.setPriority(s.focusId, Number(key) - 1); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [moveFocus]);

  const addTask = (parsed) => {
    const task = taskActions.addTask(parsed);
    setFocusId(task.id);
    if (!matchesSmartView(task, smartView, Date.now())) notice("Added — hidden by the current filter");
  };

  const syncFromCanvas = () => {
    const ctx = getCanvasContext?.();
    if (!ctx || !Array.isArray(ctx.elements)) { notice("The canvas isn't ready yet"); return; }
    const items = extractCanvasActionItems(ctx.elements, { tabId: ctx.tabId, existing: tasks });
    if (!items.length) { notice(ctx.elements.length ? "No new architecture nodes to turn into tasks" : "This canvas has no nodes yet"); return; }
    const created = taskActions.prependTasks(items);
    setSmartView("all");
    setFocusId(created[0].id);
    notice(`Added ${created.length} action item${created.length === 1 ? "" : "s"} from “${ctx.tabName || "canvas"}”`);
  };

  const jumpToTask = (id) => {
    const task = tasks.find((t) => t.id === id);
    setPaletteOpen(false);
    if (!task) return;
    setSmartView("all");
    if (task.status === "DONE") setCompletedOpen(true);
    setFocusId(id);
    setDrawerId(id);
  };

  const toggleExpand = useCallback((id) => setExpandedIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }), []);
  const openCanvasPreview = useCallback((link) => setPreview(link), []);
  const previewTab = preview ? canvasTabs.find((t) => t.id === preview.tab) : null;

  const emptyMessage = !tasks.length
    ? { title: "No tasks yet", body: "Type a task above and press Enter. Use p0–p3, #tag, today or tomorrow to fill in details." }
    : smartView !== "all"
      ? { title: `Nothing in ${SMART_VIEWS.find((v) => v.id === smartView).label}`, body: "Try another view from the rail on the left." }
      : { title: "You're all caught up", body: "Every task is done. Add another when you're ready." };

  const viewProps = { tasks: visible, allTasks: tasks, edges, focusId, onFocus: setFocusId, onOpen: setDrawerId, onOpenCanvas: openCanvasPreview };

  return (
    <div className={`tm-root tm-theme${isDarkTheme ? " is-dark" : ""}`}>
      <SmartRail open={railHover || railPinned} onHover={setRailHover}
        active={smartView} onSelect={setSmartView} counts={counts} />

      <main className="tm-page">
        <header className="tm-header">
          <div className="tm-title-block">
            <h1>Tasks</h1>
            <p>{left} {left === 1 ? "task" : "tasks"} left{smartView !== "all" && <> · showing {SMART_VIEWS.find((v) => v.id === smartView).label}</>}</p>
          </div>
          <div className="tm-toolbar">
            <button type="button" className={`tm-pill-btn${railPinned ? " is-active" : ""}`} onClick={() => setRailPinned((p) => !p)} aria-pressed={railPinned} aria-label="Toggle smart views" title="Smart views">
              <SlidersHorizontal size={15} />
            </button>
            <button type="button" className="tm-pill-btn" onClick={() => setPaletteOpen(true)} aria-label="Open command palette" title="Command palette">
              <Search size={14} /><kbd>⌘K</kbd>
            </button>
            <button type="button" className={`tm-pill-btn${stripOpen ? " is-active" : ""}`} onClick={() => setStripOpen((o) => !o)} aria-pressed={stripOpen} aria-label="Toggle daily time blocks" title="Daily time blocks">
              <FolderKanban size={15} />
            </button>
            <button type="button" className="tm-pill-btn is-ai" onClick={syncFromCanvas} title="Extract action items from this canvas's architecture">
              <Sparkles size={14} /><span>AI</span>
            </button>
          </div>
        </header>

        <div className="tm-switch-row">
          <div className="tm-seg" role="tablist" aria-label="Task view">
            {VIEWS.map(({ id, label, Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "is-active" : ""} onClick={() => taskActions.setView(id)}>
                <Icon size={14} />{label}
              </button>
            ))}
          </div>
          <div className="tm-progress" aria-label={`${progress}% complete`}>
            <div className="tm-progress-track"><span style={{ width: `${progress}%` }} /></div>
            <strong>{done}/{total}</strong>
          </div>
        </div>

        {stripOpen && <TimeStrip tasks={tasks} focusTask={focusTask} onNotice={notice} />}
        <QuickAdd onAdd={addTask} />

        {view === "list" && (
          <ListView {...viewProps} expandedIds={expandedIds} completedOpen={completedOpen} onToggleCompleted={() => setCompletedOpen((o) => !o)}
            onToggleExpand={toggleExpand} emptyMessage={emptyMessage} />
        )}
        {view === "board" && <BoardView {...viewProps} />}
        {view === "graph" && <GraphView {...viewProps} onNotice={notice} />}

        <p className="tm-shortcuts" aria-hidden="true"><kbd>J</kbd><kbd>K</kbd> move · <kbd>X</kbd> complete · <kbd>1</kbd>–<kbd>4</kbd> priority · <kbd>T</kbd> timer · <kbd>Enter</kbd> open</p>
      </main>

      <div className="tm-pills">
        <button type="button" className="tm-float-pill" onClick={() => setMapOpen(true)}><MapIcon size={14} />Map</button>
        <button type="button" className="tm-float-pill" onClick={() => setZenOpen(true)}><Maximize size={14} />Zen</button>
      </div>

      {drawerTask && <TaskDrawer task={drawerTask} tasks={tasks} edges={edges} onClose={() => setDrawerId(null)} onOpenCanvas={openCanvasPreview} onNotice={notice} />}
      {paletteOpen && <CommandPalette tasks={tasks} onJump={jumpToTask} onClose={() => setPaletteOpen(false)} />}
      {mapOpen && <MapModal tasks={tasks} edges={edges} onClose={() => setMapOpen(false)} />}
      {preview && (
        <CanvasPreviewModal link={preview} tabName={previewTab?.name} tabExists={Boolean(previewTab)} onClose={() => setPreview(null)}
          onJump={() => { const id = preview.tab; setPreview(null); setDrawerId(null); onNavigateToCanvas?.(id); }} />
      )}
      {zenOpen && <ZenOverlay tasks={tasks} fallbackTaskId={focusId} isDarkTheme={isDarkTheme} onClose={() => setZenOpen(false)} />}
      <Toast message={toast} />
    </div>
  );
}
