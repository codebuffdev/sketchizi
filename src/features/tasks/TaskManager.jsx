import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import TaskDrawer from "./TaskDrawer.jsx";
import { PriorityDropdown, Tag, TaskThemeContext } from "./TaskParts.jsx";
import { CanvasPreviewModal, CommandPalette, MapModal } from "./TaskOverlays.jsx";
import { BoardView, GraphView, ListView } from "./TaskViews.jsx";
import { layoutGraph } from "./graphLayout.js";
import { boardColumns, groupByDay } from "./dayModel.js";
import {
  CalendarClock, CalendarDays, Cloud, Columns3, Eye, EyeOff, Filter, Flag, List as ListIcon, ListChecks, Clock, MapIcon, Plus, Search, Share2,
} from "./icons.jsx";
import { SMART_VIEWS, STATUSES, TIME_SLOTS, filterTasks, formatDay, formatMinutes, matchesSmartView, parseQuickAdd, summarize, tagKey } from "./taskModel.js";
import { useOneBar } from "../hud/useOneBar.js";
import { taskActions, useBlockerMap, useFocusTotals, useNow, useTags, useTaskStore } from "./useTaskStore.js";
import { workToday } from "./taskTimer.js";
import { taskCloud } from "./taskCloud.js";
import { OPEN_TASK_EVENT, consumePendingTask } from "./taskNavigation.js";

const VIEWS = [
  { id: "list", label: "List", Icon: ListIcon },
  { id: "board", label: "Board", Icon: Columns3 },
  { id: "graph", label: "Graph", Icon: Share2 },
];
const RAIL_ICONS = { all: ListChecks, today: CalendarDays, priority: Flag, "blocked-time": Clock };
/** Elements that own the keyboard: text fields, and any open listbox trigger (e.g. the priority menu). */
const isTypingTarget = (el) => Boolean(el?.closest?.("input, textarea, select, [contenteditable='true'], [contenteditable=''], [aria-haspopup='listbox'][aria-expanded='true']"));

const SAVE_SIGNS = {
  saved: ["Saved", "Your tasks are saved to your account"],
  waiting: ["Waiting to save", "Kept on this device. They go to your account by themselves"],
  saving: ["Saving", "Your tasks are going to your account"],
  "too-large": ["Too big to save", "Your tasks are kept on this device only. Delete old tasks or shorten long notes"],
  refused: ["Not saved", "Your account refused this list. It is kept on this device"],
};
/** Whether the list is in the account. Nothing is shown when it is not kept there (signed out, own database). */
function SaveSign() {
  const status = useSyncExternalStore(taskCloud.subscribe, taskCloud.status);
  if (!SAVE_SIGNS[status]) return null;
  const [label, title] = SAVE_SIGNS[status];
  return <span className={`tm-save-sign is-${status}`} title={title}><Cloud size={14} />{label}</span>;
}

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

function QuickAdd({ onAdd, hint }) {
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
      <input ref={inputRef} id="tm-quickadd-input" className="tm-quickadd-input sketchizi-quick-input" value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)}
        placeholder={hint} aria-label="New task" enterKeyHint="done" autoComplete="off" />
      {parsed && (parsed.tag || parsed.dueDate || parsed.timeSlot || /(^|\s)p[0-3](\s|$)/i.test(draft)) && (
        <span className="tm-parse-preview" aria-live="polite">
          {/(^|\s)p[0-3](\s|$)/i.test(draft) && <b>P{parsed.priority}</b>}
          {parsed.tag && <b>#{parsed.tag}</b>}
          {parsed.dueDate && <b>{formatDay(parsed.dueDate)}</b>}
          {parsed.timeSlot && <b>{parsed.timeSlot}</b>}
        </span>
      )}
      {parsed && <PriorityDropdown value={priority} onChange={setPriority} label="Priority" />}
      <button type="submit" className="tm-btn is-primary" disabled={!parsed}>Add</button>
    </form>
  );
}

/** The groups in use. One click shows only that group, a second click everything again. */
function TagRow({ tags, active, onPick }) {
  const shown = tags.filter((item) => item.open || item.key === active);
  return shown.length > 0 && (
    <div className="tm-tag-row" role="group" aria-label="Tags">
      {shown.map((item) => (
        <button key={item.key} type="button" aria-pressed={item.key === active} onClick={() => onPick(item.key)}><Tag tag={item.tag} /><em>{item.open}</em></button>
      ))}
    </div>
  );
}

/** The time worked with the timer. */
function FocusTime({ count, totals: { today, week, all } }) {
  const parts = [[today, "today"], [week, "this week"], [all, "in total"]].filter(([minutes]) => minutes > 0);
  return all > 0 && (
    <p className="tm-focus-time" title="Time worked with the timer. The week starts on Monday">
      {count > 0 && <span className="is-count">{count} {count === 1 ? "pomodoro" : "pomodoros"}</span>}
      {parts.map(([minutes, word]) => <span key={word}><b>{formatMinutes(minutes)}</b> {word}</span>)}
    </p>
  );
}

/** 12:30 belongs to the 12:00 block. */
const sameHour = (time, slot) => Boolean(time) && time.slice(0, 2) === slot.slice(0, 2);

function TimeStrip({ tasks, focusTask, onNotice }) {
  const assign = (slot) => {
    if (!focusTask) { onNotice("Select a task first (J/K or click a task)"); return; }
    taskActions.setTimeSlot(focusTask.id, sameHour(focusTask.timeSlot, slot) ? null : slot);
  };
  return (
    <section className="tm-strip" aria-label="Daily time blocks">
      <p className="tm-strip-hint">{focusTask ? <>Click an hour to schedule <strong>{focusTask.title}</strong></> : "Select a task, then click an hour to schedule it"}</p>
      <div className="tm-strip-slots">
        {TIME_SLOTS.map((slot) => {
          const inSlot = tasks.filter((t) => sameHour(t.timeSlot, slot));
          const mine = sameHour(focusTask?.timeSlot, slot);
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

export default function TaskManager({ isDarkTheme = false, canvasTabs = [], onNavigateToCanvas, legacyItems }) {
  const tasks = useTaskStore((s) => s.tasks);
  const edges = useTaskStore((s) => s.edges);
  const view = useTaskStore((s) => s.prefs.view);
  const timer = useTaskStore((s) => s.timer);
  const blockerMap = useBlockerMap();   // one shared "who is blocked" lookup for List, Board and Graph

  const [smartView, setSmartView] = useState("all");
  const [pickedTag, setPickedTag] = useState("");
  const tags = useTags();
  const tagFilter = tags.some((item) => item.key === pickedTag) ? pickedTag : "";   // gone with its last task
  const pickTag = useCallback((key) => setPickedTag((current) => (current === key ? "" : key)), []);
  const [railHover, setRailHover] = useState(false);
  const [railPinned, setRailPinned] = useState(false);
  const [stripOpen, setStripOpen] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const [drawerId, setDrawerId] = useState(null);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [completedOpen, setCompletedOpen] = useState(false);
  const [showCompletedOnGraph, setShowCompletedOnGraph] = useState(true); // completed tasks stay on the graph by default
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const oneBar = useOneBar();

  // Toasts live in the store and render in TaskNoticeHost (mounted app-wide), so the same toast system serves
  // the three views and the floating timer, including "Blocked by: …" and "Start task2 →".
  const notice = useCallback((message) => taskActions.notify(message), []);

  // Bring over the old per-canvas Todo list once, so existing tasks aren't lost.
  useEffect(() => { taskActions.importLegacyTodos(legacyItems); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const now = useNow(true, 60000);   // a tab left open overnight moves on to the next day
  const visible = useMemo(() => filterTasks(tasks, smartView, now).filter((task) => !tagFilter || tagKey(task.tag) === tagFilter), [tasks, smartView, tagFilter, now]);
  const { total, done, left, progress } = useMemo(() => summarize(tasks), [tasks]);
  const counts = useMemo(() => Object.fromEntries(SMART_VIEWS.map((v) => [v.id, tasks.filter((t) => t.status !== "DONE" && matchesSmartView(t, v.id, Date.now())).length])), [tasks]);
  const focusTask = tasks.find((t) => t.id === focusId) || null;
  const drawerTask = tasks.find((t) => t.id === drawerId) || null;

  const groups = useMemo(() => groupByDay(visible, now), [visible, now]);
  const leftToday = useMemo(() => groupByDay(tasks, now).filter(({ id }) => id === "late" || id === "today").reduce((sum, group) => sum + group.tasks.length, 0), [tasks, now]);
  const { count: pomodoros } = workToday(timer, now), focus = useFocusTotals(now);
  const columns = useMemo(() => (view === "board" ? boardColumns(visible, blockerMap, now) : null), [view, visible, blockerMap, now]);

  // Keyboard navigation order mirrors what is on screen.
  const navIds = useMemo(() => {
    if (columns) return STATUSES.flatMap((s) => columns[s].map((t) => t.id));
    if (view === "graph") return [...layoutGraph(visible.filter((t) => showCompletedOnGraph || t.status !== "DONE"), edges, 0, now).places.keys()];
    return [...groups.flatMap((group) => group.tasks), ...(completedOpen ? visible.filter((t) => t.status === "DONE") : [])].map((t) => t.id);
  }, [visible, view, groups, columns, completedOpen, showCompletedOnGraph, edges, now]);

  const stateRef = useRef({});
  stateRef.current = { navIds, focusId, drawerId, paletteOpen, mapOpen, preview };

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
        if (s.paletteOpen) return; // the palette handles its own Escape
        if (s.mapOpen) { setMapOpen(false); event.stopPropagation(); return; }
        if (s.preview) { setPreview(null); event.stopPropagation(); return; }
        if (s.drawerId && !isTypingTarget(event.target)) { setDrawerId(null); event.stopPropagation(); }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      if (s.paletteOpen || s.mapOpen || s.preview) return;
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
    // Added while one group is on screen: it belongs to that group.
    const task = taskActions.addTask(tagFilter && !parsed.tag ? { ...parsed, tag: tags.find((item) => item.key === tagFilter).tag } : parsed);
    setFocusId(task.id);
    if (!matchesSmartView(task, smartView, Date.now()) || (tagFilter && tagKey(task.tag) !== tagFilter)) notice("Added — hidden by the current filter");
  };

  const jumpToTask = (id) => {
    const task = tasks.find((t) => t.id === id);
    setPaletteOpen(false);
    if (!task) return;
    setSmartView("all");
    if (tagKey(task.tag) !== tagFilter) setPickedTag("");
    if (task.status === "DONE") setCompletedOpen(true);
    setFocusId(id);
    setDrawerId(id);
  };

  // Other parts of the app (the floating timer's task pill) can ask us to open a task's inspector drawer.
  const jumpRef = useRef(jumpToTask);
  jumpRef.current = jumpToTask;
  useEffect(() => {
    const open = () => { const id = consumePendingTask(); if (id) jumpRef.current(id); };
    open();                                   // a request made while this tab was still mounting
    window.addEventListener(OPEN_TASK_EVENT, open);
    return () => window.removeEventListener(OPEN_TASK_EVENT, open);
  }, []);

  const toggleExpand = useCallback((id) => setExpandedIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }), []);
  const openCanvasPreview = useCallback((link) => setPreview(link), []);
  const previewTab = preview ? canvasTabs.find((t) => t.id === preview.tab) : null;

  const emptyMessage = !tasks.length
    ? { title: "No tasks yet", body: "Type a task above and press Enter. Use p0–p3, #tag, today, or friday 14:00 at the end to fill in details." }
    : smartView !== "all"
      ? { title: `Nothing in ${SMART_VIEWS.find((v) => v.id === smartView).label}`, body: "Try another view from the rail on the left." }
      : tagFilter ? { title: "Nothing left with this tag", body: "Click the tag again to see every task." }
      : { title: "You're all caught up", body: "Every task is done. Add another when you're ready." };

  const graphTasks = showCompletedOnGraph ? visible : visible.filter((t) => t.status !== "DONE");
  const completedOnGraphCount = visible.filter((t) => t.status === "DONE").length;
  const viewProps = { tasks: visible, allTasks: tasks, blockerMap, edges, focusId, onFocus: setFocusId, onOpen: setDrawerId, onOpenCanvas: openCanvasPreview, onPickTag: pickTag };

  const viewTabs = (
    <div className="tm-seg" role="tablist" aria-label="Task view">
      {VIEWS.map(({ id, label, Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "is-active" : ""} onClick={() => taskActions.setView(id)}>
          {!oneBar && <Icon size={14} />}{label}
        </button>
      ))}
    </div>
  );

  return (
    <TaskThemeContext.Provider value={isDarkTheme}>
    <div className={`tm-root tm-theme${drawerTask ? " has-panel" : ""}${isDarkTheme ? " is-dark" : ""}`}>
      <SmartRail open={railHover || railPinned} onHover={setRailHover}
        active={smartView} onSelect={setSmartView} counts={counts} />

      <main className={`tm-page is-${view}`}>
        <header className="tm-header">
          {oneBar ? (
            <h1 className="tm-title" role="status" aria-live="polite" aria-atomic="true">{leftToday ? `${leftToday} left today` : left ? "Nothing left today" : total ? "Everything is done" : "Nothing to do yet"}</h1>
          ) : (
            <h1
              className="tm-count-pill"
              title={smartView !== "all" ? `Tasks · showing ${SMART_VIEWS.find((v) => v.id === smartView).label}` : "Tasks"}
              aria-label="Tasks"
            >
              <ListChecks size={16} className="tm-count-pill-icon" aria-hidden="true" />
              <span className="tm-count-pill-divider" aria-hidden="true" />
              <span className="tm-count-pill-label" role="status" aria-live="polite" aria-atomic="true">{left} left</span>
            </h1>
          )}
          <SaveSign />
          <div className="tm-toolbar">
            <button type="button" className={`tm-pill-btn${railPinned ? " is-active" : ""}`} onClick={() => setRailPinned((p) => !p)} aria-pressed={railPinned} aria-label="Filters"
              title="Show smart views: All, Today, Priority, Time-Blocked">
              <Filter size={oneBar ? 18 : 14} /><span>Filters</span>{smartView !== "all" && <i className="tm-pill-dot" role="img" aria-label="Filter active" />}
            </button>
            <button type="button" className="tm-pill-btn" onClick={() => setPaletteOpen(true)} aria-label="Search tasks" title="Search tasks (Cmd/Ctrl+K)">
              <Search size={oneBar ? 18 : 14} /><kbd>⌘K</kbd>
            </button>
            <button type="button" className={`tm-pill-btn${stripOpen ? " is-active" : ""}`} onClick={() => setStripOpen((o) => !o)} aria-pressed={stripOpen} aria-label="Schedule"
              title="Show the daily time-block schedule">
              <CalendarClock size={oneBar ? 18 : 14} /><span>Schedule</span>
            </button>
            {oneBar && <button type="button" className="tm-pill-btn" onClick={() => setMapOpen(true)} aria-label="Map" title="Map: what waits for what"><MapIcon size={18} /></button>}
          </div>
          {oneBar && viewTabs}
        </header>

        {!oneBar && <div className="tm-switch-row">
          {viewTabs}
          <div className="tm-progress" aria-label={`${progress}% complete`}>
            <div className="tm-progress-track"><span style={{ width: `${progress}%` }} /></div>
            <strong>{done}/{total}</strong>
          </div>
        </div>}

        {stripOpen && <TimeStrip tasks={tasks} focusTask={focusTask} onNotice={notice} />}
        <QuickAdd onAdd={addTask} hint={oneBar ? "Add a task, like: Call Leo friday 14:00" : "Add a task…  try “Ship release p1 #infra today”"} />

        {(tags.some((item) => item.open) || tagFilter || focus.all > 0) && <div className="tm-under"><TagRow tags={tags} active={tagFilter} onPick={pickTag} /><FocusTime count={pomodoros} totals={focus} /></div>}

        {view === "list" && (
          <ListView {...viewProps} groups={groups} onOpen={(id) => setDrawerId((open) => (open === id ? null : id))} expandedIds={expandedIds} completedOpen={completedOpen} onToggleCompleted={() => setCompletedOpen((o) => !o)}
            onToggleExpand={toggleExpand} emptyMessage={emptyMessage} />
        )}
        {columns && <BoardView {...viewProps} columns={columns} />}
        {view === "graph" && (
          <GraphView {...viewProps} openId={drawerTask?.id} tasks={graphTasks} now={now} onNotice={notice} showCompletedOnGraph={showCompletedOnGraph} completedCount={completedOnGraphCount}>
            <button type="button" className={`tm-chip tm-completed-chip ${showCompletedOnGraph ? "is-visible" : "is-hidden"}`} aria-pressed={showCompletedOnGraph}
              aria-label={`Done tasks: ${completedOnGraphCount}, ${showCompletedOnGraph ? "shown on graph. Click to hide" : "hidden from graph. Click to show"}`}
              title={showCompletedOnGraph ? "Done tasks are shown. Click to hide them." : "Done tasks are hidden. Click to show them."} onClick={() => setShowCompletedOnGraph((v) => !v)}>
              {showCompletedOnGraph ? <Eye size={13} /> : <EyeOff size={13} />}Done {completedOnGraphCount}
            </button>
          </GraphView>
        )}

        {view !== "graph" && <p className="tm-shortcuts" aria-hidden="true"><kbd>J</kbd><kbd>K</kbd> move · <kbd>X</kbd> complete · <kbd>1</kbd>–<kbd>4</kbd> priority · <kbd>T</kbd> timer · <kbd>Enter</kbd> open</p>}
      </main>

      {!oneBar && <div className="tm-pills">
        <button type="button" className="tm-float-pill" onClick={() => setMapOpen(true)}><MapIcon size={14} />Map</button>
      </div>}

      {drawerTask && <TaskDrawer task={drawerTask} tasks={tasks} edges={edges} onClose={() => setDrawerId(null)} onOpenCanvas={openCanvasPreview}
        onOpenTask={(id) => { setFocusId(id); setDrawerId(id); }} />}
      {paletteOpen && <CommandPalette tasks={tasks} onJump={jumpToTask} onClose={() => setPaletteOpen(false)} />}
      {mapOpen && <MapModal tasks={tasks} edges={edges} onClose={() => setMapOpen(false)} />}
      {preview && (
        <CanvasPreviewModal link={preview} tabName={previewTab?.name} tabExists={Boolean(previewTab)} onClose={() => setPreview(null)}
          onJump={() => { const id = preview.tab; setPreview(null); setDrawerId(null); onNavigateToCanvas?.(id); }} />
      )}
    </div>
    </TaskThemeContext.Provider>
  );
}
