import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const STORE_KEY = "sketchizi.task-manager.v1";
const PRIORITIES = ["P0", "P1", "P2", "P3"];
const HOURS = Array.from({ length: 8 }, (_, i) => `${String(i + 9).padStart(2, "0")}:00`);
const uid = () => `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const blankTask = (title = "", extra = {}) => ({
  id: uid(), title, status: "TODO", priority: 2, tag: "", dueDate: "", timeSlot: null,
  linkedCanvas: null, focusMinutes: 0, pomodorosCompleted: 0, notes: "", subtasks: [],
  sessions: [], graphPos: { x: 36 + Math.random() * 220, y: 32 + Math.random() * 180 }, ...extra,
});
function normalizeTask(task, index = 0) {
  if (!task || typeof task !== "object" || Array.isArray(task)) return null;
  const rawPosition = task.graphPos && typeof task.graphPos === "object" ? task.graphPos : {};
  const finite = (value, fallback) => value !== null && value !== undefined && value !== ""
    && Number.isFinite(Number(value)) ? Number(value) : fallback;
  const subtasks = Array.isArray(task.subtasks) ? task.subtasks
    .filter(item => item && typeof item === "object" && !Array.isArray(item))
    .map((item, subIndex) => ({
      ...item,
      id: typeof item.id === "string" && item.id ? item.id : `subtask-${index}-${subIndex}`,
      title: typeof item.title === "string" ? item.title : "",
      done: Boolean(item.done),
    })) : [];
  const sessions = Array.isArray(task.sessions) ? task.sessions
    .filter(item => item && typeof item === "object" && !Array.isArray(item)) : [];
  const status = ["TODO", "IN_PROGRESS", "DONE"].includes(task.status) ? task.status : "TODO";
  const numericPriority = task.priority === null || task.priority === undefined || task.priority === ""
    ? NaN : Number(task.priority);
  const priority = Number.isInteger(numericPriority) && numericPriority >= 0 && numericPriority <= 3
    ? numericPriority : 2;
  return {
    ...task,
    id: typeof task.id === "string" && task.id ? task.id : `legacy-task-${index}-${uid()}`,
    title: typeof task.title === "string" ? task.title : (typeof task.text === "string" ? task.text : ""),
    status,
    priority,
    tag: typeof task.tag === "string" ? task.tag : "",
    dueDate: typeof task.dueDate === "string" ? task.dueDate : "",
    timeSlot: typeof task.timeSlot === "string" ? task.timeSlot : null,
    linkedCanvas: task.linkedCanvas && typeof task.linkedCanvas === "object" ? task.linkedCanvas : null,
    focusMinutes: finite(task.focusMinutes, 0),
    pomodorosCompleted: finite(task.pomodorosCompleted, 0),
    notes: typeof task.notes === "string" ? task.notes : "",
    subtasks,
    sessions,
    graphPos: { x: finite(rawPosition.x, 100), y: finite(rawPosition.y, 100) },
  };
}
function readStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const value = raw ? JSON.parse(raw) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return { tasks: [], edges: [] };
    const tasks = (Array.isArray(value.tasks) ? value.tasks : [])
      .map(normalizeTask).filter(Boolean);
    const taskIds = new Set(tasks.map(task => task.id));
    const edges = (Array.isArray(value.edges) ? value.edges : [])
      .filter(edge => edge && typeof edge === "object" && !Array.isArray(edge))
      .filter(edge => typeof edge.from === "string" && typeof edge.to === "string"
        && edge.from !== edge.to && taskIds.has(edge.from) && taskIds.has(edge.to))
      .map((edge, index) => ({ ...edge, id: typeof edge.id === "string" && edge.id ? edge.id : `edge-${index}` }));
    return { tasks, edges };
  } catch {
    // Corrupt JSON, blocked storage, and browser privacy restrictions all
    // degrade to an empty in-memory task store rather than blocking startup.
    return { tasks: [], edges: [] };
  }
}
function parseQuickAdd(raw, priority) {
  let title = raw;
  const p = title.match(/(?:^|\s)p([0-3])(?:\s|$)/i);
  if (p) { priority = Number(p[1]); title = title.replace(p[0], " "); }
  const tag = title.match(/#([\w-]+)/);
  title = title.replace(/#[\w-]+/g, " ");
  const lower = title.toLowerCase();
  let dueDate = "";
  if (/\btoday\b/.test(lower)) { dueDate = new Date().toISOString().slice(0, 10); title = title.replace(/\btoday\b/ig, " "); }
  if (/\btomorrow\b/.test(lower)) { const d = new Date(); d.setDate(d.getDate() + 1); dueDate = d.toISOString().slice(0, 10); title = title.replace(/\btomorrow\b/ig, " "); }
  return { title: title.replace(/\s+/g, " ").trim(), priority, tag: tag?.[1] || "", dueDate };
}
function formatTime(seconds) {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function Ring({ running, progress = 0, size = 26 }) {
  const r = 10, c = 2 * Math.PI * r;
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" opacity=".18" strokeWidth="2"/>
    <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, progress)))} transform="rotate(-90 12 12)"/>
    {running ? <path d="M9 8v8M15 8v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/> : <path d="m9 7 8 5-8 5z" fill="currentColor"/>}
  </svg>;
}

export default function TaskManager({ isActive = false, isDarkTheme = false, isZenMode = false, onToggleZen, canvasTabs = [], legacyTasks = [], onNavigateToCanvas }) {
  const initial = useMemo(readStore, []);
  const [tasks, setTasks] = useState(initial.tasks);
  const [edges, setEdges] = useState(initial.edges);
  const [view, setView] = useState("list");
  const [draft, setDraft] = useState("");
  const [quickPriority, setQuickPriority] = useState(2);
  const [priorityOpen, setPriorityOpen] = useState(false);
  const priorityMenuRef = useRef(null);
  const [focusedId, setFocusedId] = useState(null);
  const [inspectorId, setInspectorId] = useState(null);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [timeStripOpen, setTimeStripOpen] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [linkPreview, setLinkPreview] = useState(null);
  const [pipWindow, setPipWindow] = useState(null);
  const [zen, setZen] = useState(false);
  useEffect(() => { setZen(!!isZenMode); }, [isZenMode]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [graphSource, setGraphSource] = useState(null);
  const [wireDragging, setWireDragging] = useState(false);
  const [wireCursor, setWireCursor] = useState(null);
  const [wireHover, setWireHover] = useState(null);
  const [dragTask, setDragTask] = useState(null);
  const [activeTimer, setActiveTimer] = useState(null);
  const [timerMode, setTimerMode] = useState("Pomodoro");
  const [remaining, setRemaining] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [dialPos, setDialPos] = useState({ x: 8, y: 8 });
  const [dialDragging, setDialDragging] = useState(false);
  const [toast, setToast] = useState("");
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [expandedSubtasks, setExpandedSubtasks] = useState(() => new Set());
  const addRef = useRef(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const hasDraggedRef = useRef(false);
  const dialPointerStartRef = useRef(null);
  const wireJustCompletedRef = useRef(false);
  const lastTick = useRef(Date.now());
  const active = tasks.filter(t => t.status !== "DONE");
  const completed = tasks.filter(t => t.status === "DONE");
  const selected = tasks.find(t => t.id === inspectorId) || null;
  const timerTask = tasks.find(t => t.id === activeTimer) || null;
  const blockedIds = useMemo(() => new Set(edges.filter(e => tasks.find(t => t.id === e.from)?.status !== "DONE").map(e => e.to)), [edges, tasks]);
  const focusMinutes = tasks.reduce((n, t) => n + (t.focusMinutes || 0), 0);
  const updateTask = useCallback((id, patch) => setTasks(current => current.map(t => t.id === id ? { ...t, ...patch } : t)), []);
  useEffect(() => {
    try {
      const migrated = localStorage.getItem(`${STORE_KEY}.legacy-migrated`);
      if (!migrated && legacyTasks.length) {
        const oldTasks = legacyTasks.map(item => blankTask(item.text || item.title || "", {
          status: item.completed || item.section === "completed" ? "DONE" : "TODO",
        })).filter(task => task.title);
        setTasks(current => current.length ? current : oldTasks);
        localStorage.setItem(`${STORE_KEY}.legacy-migrated`, "1");
      }
    } catch { /* Private browsing: keep the in-memory task state usable. */ }
  }, [legacyTasks]);
  useEffect(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify({ tasks, edges })); } catch { setToast("Browser storage is full; export or remove older task data."); } }, [tasks, edges]);
  useEffect(() => {
    if (!timerRunning) return undefined;
    lastTick.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(1, Math.floor((now - lastTick.current) / 1000));
      lastTick.current = now;
      setRemaining(value => {
        if (timerMode === "Stopwatch") return value + delta;
        if (value <= delta) { setTimerRunning(false); return 0; }
        return value - delta;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [timerRunning, timerMode]);
  useEffect(() => {
    const onKey = e => {
      const tag = e.target?.tagName?.toLowerCase();
      const typing = ["input", "textarea", "select"].includes(tag) || e.target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCommandOpen(v => !v); return; }
      if (e.key === "Escape" && priorityOpen) { e.preventDefault(); setPriorityOpen(false); return; }
      if (e.key === "Escape" && inspectorId) { e.preventDefault(); setInspectorId(null); return; }
      if (typing || !isActive) return;
      if (e.key.toLowerCase() === "x" && focusedId) updateTask(focusedId, { status: tasks.find(t => t.id === focusedId)?.status === "DONE" ? "TODO" : "DONE" });
      if (/^[1-4]$/.test(e.key) && focusedId) updateTask(focusedId, { priority: Number(e.key) - 1 });
      if (e.key.toLowerCase() === "t" && focusedId) toggleTimer(focusedId);
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") { e.preventDefault(); const i = active.findIndex(t => t.id === focusedId); setFocusedId(active[Math.min(active.length - 1, i + 1)]?.id || active[0]?.id || null); }
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") { e.preventDefault(); const i = active.findIndex(t => t.id === focusedId); setFocusedId(active[Math.max(0, i - 1)]?.id || active[0]?.id || null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!priorityOpen) return undefined;
    const onPointerDown = event => {
      if (!priorityMenuRef.current?.contains(event.target)) setPriorityOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [priorityOpen]);
  const addTask = e => {
    e?.preventDefault?.();
    const parsed = parseQuickAdd(draft, quickPriority);
    if (!parsed.title) return;
    const task = blankTask(parsed.title, parsed);
    setTasks(v => [...v, task]); setFocusedId(task.id); setDraft(""); addRef.current?.focus();
  };
  const logSession = (taskId, mode = timerMode, seconds = mode === "Pomodoro" ? 25 * 60 : 0) => {
    if (!taskId) return;
    const duration = Math.max(0, Math.floor(seconds / 60));
    if (duration < 1) return;
    updateTask(taskId, t => t);
    setTasks(current => current.map(t => t.id !== taskId ? t : ({
      ...t, focusMinutes: (t.focusMinutes || 0) + duration,
      pomodorosCompleted: (t.pomodorosCompleted || 0) + (mode === "Pomodoro" && duration >= 25 ? 1 : 0),
      sessions: [...(t.sessions || []), { id: uid(), date: new Date().toISOString(), duration, mode }],
    })));
  };
  const pauseTimer = () => {
    if (!activeTimer) return;
    const elapsed = timerMode === "Pomodoro" ? 25 * 60 - remaining : remaining;
    if (elapsed >= 60) logSession(activeTimer, timerMode, elapsed);
    setTimerRunning(false); setActiveTimer(null);
  };
  function toggleTimer(id, mode = "Pomodoro") {
    if (activeTimer === id && timerRunning) { pauseTimer(); return; }
    if (activeTimer && activeTimer !== id) pauseTimer();
    setTimerMode(mode); setActiveTimer(id); setRemaining(mode === "Pomodoro" ? 25 * 60 : 0); setTimerRunning(true);
  }
  const openTimerWindow = async () => {
    try {
      const pip = await window.documentPictureInPicture?.requestWindow({ width: 148, height: 148 });
      if (!pip) { setToast("Picture-in-Picture is not supported in this browser."); return; }
      pip.document.body.style.cssText = "margin:0;background:transparent;overflow:hidden";
      pip.addEventListener("pagehide", () => setPipWindow(null), { once: true });
      setPipWindow(pip);
    } catch { setToast("The timer pop-out was blocked by the browser."); }
  };
  const completeTimerTask = () => {
    if (activeTimer) { const elapsed = timerMode === "Pomodoro" ? 25 * 60 - remaining : remaining; if (elapsed >= 60) logSession(activeTimer, timerMode, elapsed); updateTask(activeTimer, { status: "DONE" }); }
    setTimerRunning(false); setActiveTimer(null);
  };
  const addEdge = targetId => {
    if (!graphSource || graphSource === targetId || edges.some(e => e.from === graphSource && e.to === targetId)) { setGraphSource(null); setWireDragging(false); return; }
    setEdges(v => [...v, { id: uid(), from: graphSource, to: targetId }]); setGraphSource(null); setWireDragging(false); setWireCursor(null);
  };
  const finishGraphWire = e => {
    if (!wireDragging || !graphSource) return;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-input-task-id]")?.getAttribute("data-input-task-id");
    if (target && target !== graphSource) { wireJustCompletedRef.current = true; addEdge(target); }
    else { setWireDragging(false); setWireCursor(null); }
  };
  const setPosition = (id, x, y) => updateTask(id, { graphPos: { x: Math.max(0, x), y: Math.max(0, y) } });
  const assignSlot = slot => { if (focusedId) updateTask(focusedId, { timeSlot: tasks.find(t => t.id === focusedId)?.timeSlot === slot ? null : slot }); };
  const filteredCommands = tasks.filter(t => t.title.toLowerCase().includes(commandQuery.toLowerCase()));
  const completedPct = tasks.length ? Math.round(completed.length / tasks.length * 100) : 0;
  const handleDialPointerDown = e => {
    hasDraggedRef.current = false;
    dialPointerStartRef.current = { x: e.clientX, y: e.clientY, left: dialPos.x, top: dialPos.y, target: e.target };
    setDialDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const handleDialPointerMove = e => {
    const start = dialPointerStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!hasDraggedRef.current && Math.hypot(dx, dy) <= 4) return;
    hasDraggedRef.current = true;
    setDialPos({
      x: Math.max(8, Math.min(window.innerWidth - 180, start.left + dx)),
      y: Math.max(8, Math.min(window.innerHeight - 52, start.top + dy)),
    });
  };
  const handleDialPointerUp = () => {
    const start = dialPointerStartRef.current;
    if (!hasDraggedRef.current && !start?.target?.closest?.(".stm-orbit")) setTimerRunning(value => !value);
    dialPointerStartRef.current = null;
    setDialDragging(false);
  };
  const handleDialPointerCancel = () => {
    dialPointerStartRef.current = null;
    setDialDragging(false);
  };
  useEffect(() => {
    if (timerMode === "Pomodoro" && remaining === 0 && activeTimer && !timerRunning) {
      logSession(activeTimer, "Pomodoro", 25 * 60);
      setActiveTimer(null);
      setToast("Pomodoro complete");
    }
  }, [remaining, activeTimer, timerRunning, timerMode]);
  const page = isActive ? <main className={`sketchizi-task-manager${isDarkTheme ? " is-dark" : ""}${timerTask ? " has-active-timer" : ""}${selected ? " has-open-inspector" : ""}`}>
    <header className="stm-header">
      <div><div className="stm-eyebrow">WORKSPACE / PERSONAL</div><h1>Tasks</h1><p>{active.length} tasks left · {completed.length} completed</p></div>
      <div className="stm-header-actions">
        <button onClick={() => setTimeStripOpen(v => !v)} title="Toggle daily time blocks">▦ Time blocks</button>
      </div>
    </header>
    <div className="stm-progress"><span style={{ width: `${completedPct}%` }}/></div>
    <div className="stm-toolbar">
      <div className="stm-segment">{["list", "board", "graph"].map(v => <button key={v} className={view === v ? "active" : ""} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
      <span className="stm-muted">{tasks.length} total · {focusMinutes} focus min</span>
    </div>
    {timeStripOpen && <div className="stm-time-strip"><strong>Today</strong>{HOURS.map(slot => <button key={slot} className={tasks.some(t => t.timeSlot === slot) ? "has-task" : ""} onClick={() => assignSlot(slot)}><b>{slot}</b><small>{tasks.find(t => t.timeSlot === slot)?.title || "Assign focused task"}</small></button>)}</div>}
    <form className="stm-quick-add border border-slate-200/80 focus-within:border-slate-300" onSubmit={addTask}>
      <input ref={addRef} className="border-0 outline-none ring-0 shadow-none focus:border-0 focus:outline-none focus:ring-0 focus:shadow-none focus-visible:outline-none focus-visible:ring-0 appearance-none bg-transparent" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Add a task…  Try “Review API p1 #backend tomorrow”" aria-label="Add a task"/>
      <div className="relative shrink-0" ref={priorityMenuRef}>
        <button type="button" className={`stm-quick-priority stm-priority-p${quickPriority}`} aria-label={`Priority ${PRIORITIES[quickPriority]}`} aria-haspopup="menu" aria-expanded={priorityOpen} onClick={() => setPriorityOpen(value => !value)}>{PRIORITIES[quickPriority]}</button>
        {priorityOpen && <div role="menu" aria-label="Set task priority" className="absolute right-0 top-full mt-2 z-50 w-40 flex flex-col gap-1 p-1.5 rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {[
            { value: 0, label: "Urgent", dot: "bg-rose-500", tone: "bg-rose-50 text-rose-600 border-rose-200" },
            { value: 1, label: "High", dot: "bg-amber-500", tone: "bg-amber-50 text-amber-600 border-amber-200" },
            { value: 2, label: "Normal", dot: "bg-sky-500", tone: "bg-sky-50 text-sky-600 border-sky-200" },
            { value: 3, label: "Low", dot: "bg-slate-400", tone: "bg-slate-100 text-slate-500 border-slate-200" },
          ].map(option => <button key={option.value} type="button" role="menuitemradio" aria-checked={quickPriority === option.value} className={`stm-priority-option stm-priority-option-p${option.value} flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${option.tone}`} onClick={() => { setQuickPriority(option.value); setPriorityOpen(false); }}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${option.dot}`} />
            <span>{PRIORITIES[option.value]}</span>
            <span className="font-medium opacity-80">· {option.label}</span>
          </button>)}
        </div>}
      </div>
      <button type="submit" className="stm-quick-submit" disabled={!draft.trim()}>Add</button>
    </form>
    {view === "list" && <div className="stm-list-view">
      <div className="stm-section-label">ACTIVE TASKS <span>{active.length}</span></div>
      {active.length === 0 && <div className="stm-empty">You're all caught up. Add a task to get started.</div>}
      {active.map(task => {
        const subtasks = task.subtasks || [];
        const doneSubtasks = subtasks.filter(subtask => subtask.done).length;
        const showSubtasks = subtasks.length > 0 && (expandedSubtasks.has(task.id) || inspectorId === task.id);
        return <React.Fragment key={task.id}>
          <article
            className={`stm-task-row ${focusedId === task.id ? "focused" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={`Open details for ${task.title}`}
            onClick={() => { setFocusedId(task.id); setInspectorId(task.id); }}
            onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFocusedId(task.id); setInspectorId(task.id); } }}
          >
            <button className="stm-check" aria-label="Complete task" onClick={e => { e.stopPropagation(); updateTask(task.id, { status: "DONE" }); }}>○</button>
            <span className="stm-task-title">{task.title}</span>
            {subtasks.length > 0 && <button
              type="button"
              className="stm-subtask-count"
              aria-expanded={showSubtasks}
              aria-label={`${doneSubtasks} of ${subtasks.length} subtasks complete; toggle subtasks`}
              onClick={e => { e.stopPropagation(); setExpandedSubtasks(current => { const next = new Set(current); if (next.has(task.id)) next.delete(task.id); else next.add(task.id); return next; }); }}
            >{doneSubtasks}/{subtasks.length}</button>}
            <span className={`stm-badge p${task.priority}`}>{PRIORITIES[task.priority]}</span>
            {task.linkedCanvas && <button className="stm-canvas-link" onClick={e=>{e.stopPropagation();setLinkPreview(task);}}>∞ {canvasTabs.find(tab=>tab.id===task.linkedCanvas.tab)?.name || "Canvas node"}</button>}
            <button className={`stm-timer-button ${activeTimer === task.id && timerRunning ? "is-running" : ""}`} title="Start Pomodoro" aria-label={`Start Pomodoro for ${task.title}`} onClick={e => { e.stopPropagation(); toggleTimer(task.id); }}><Ring running={activeTimer === task.id && timerRunning} size={24}/></button>
          </article>
          {showSubtasks && <section className="stm-inline-subtasks" aria-label={`Subtasks for ${task.title}`}>
            {subtasks.map(subtask=><label className="stm-inline-subtask" key={subtask.id}>
              <input type="checkbox" checked={!!subtask.done} onClick={e=>e.stopPropagation()} onChange={e=>setTasks(current=>current.map(t=>t.id!==task.id?t:{...t,subtasks:(t.subtasks||[]).map(x=>x.id===subtask.id?{...x,done:e.target.checked}:x)}))}/>
              <span>{subtask.title}</span>
              <button type="button" onClick={e=>{e.stopPropagation();setTasks(current=>current.map(t=>t.id!==task.id?t:{...t,subtasks:(t.subtasks||[]).filter(x=>x.id!==subtask.id)}));}} aria-label="Remove subtask">×</button>
            </label>)}
          </section>}
        </React.Fragment>;
      })}
      <button className="stm-completed-toggle" onClick={() => setCompletedOpen(v => !v)}>Completed <b>{completed.length}</b><span>{completedOpen ? "−" : "+"}</span></button>
      {completedOpen && completed.map(task => <article key={task.id} className="stm-task-row is-done"><button className="stm-check checked" onClick={() => updateTask(task.id, { status: "TODO" })}>✓</button><button className="stm-task-title" onClick={() => setInspectorId(task.id)}>{task.title}</button><button className="stm-more" onClick={() => updateTask(task.id, { status: "TODO" })}>Undo</button></article>)}
    </div>}
    {view === "board" && <div className="stm-board">{[["TODO","To Do"],["IN_PROGRESS","In Progress"],["DONE","Completed"]].map(([status,label]) => <section className="stm-column" key={status} onDragOver={e => e.preventDefault()} onDrop={() => { if (dragTask) updateTask(dragTask, { status }); setDragTask(null); }}><header>{label}<b>{tasks.filter(t => t.status === status).length}</b></header>{tasks.filter(t => t.status === status).map(task => <article draggable onDragStart={() => setDragTask(task.id)} key={task.id} className="stm-board-card" onClick={() => setInspectorId(task.id)}><b>{task.title}</b><footer><span className={`stm-badge p${task.priority}`}>{PRIORITIES[task.priority]}</span>{task.tag && <span>#{task.tag}</span>}<button onClick={e => { e.stopPropagation(); toggleTimer(task.id); }}><Ring running={activeTimer === task.id && timerRunning}/></button></footer></article>)}</section>)}</div>}
    {view === "graph" && <div className="stm-graph" onPointerMove={e => { const r=e.currentTarget.getBoundingClientRect(); if(wireDragging)setWireCursor({x:e.clientX-r.left,y:e.clientY-r.top}); if(dragTask){const task=tasks.find(x=>x.id===dragTask);if(task)setPosition(task.id,e.clientX-r.left-70,e.clientY-r.top-35);} }} onPointerUp={e=>{if(wireDragging)finishGraphWire(e);setDragTask(null);}} onPointerCancel={()=>{setWireDragging(false);setWireCursor(null);setDragTask(null);}}>
      <svg className="stm-edges">{edges.map(edge=>{const a=tasks.find(t=>t.id===edge.from),b=tasks.find(t=>t.id===edge.to);if(!a||!b)return null;const x1=a.graphPos.x+150,y1=a.graphPos.y+42,x2=b.graphPos.x,y2=b.graphPos.y+42;return <path key={edge.id} d={`M ${x1} ${y1} C ${x1+70} ${y1}, ${x2-70} ${y2}, ${x2} ${y2}`} className={wireHover===edge.id?"hover":""} onPointerEnter={()=>setWireHover(edge.id)} onPointerLeave={()=>setWireHover(null)} onClick={()=>setEdges(v=>v.filter(e=>e.id!==edge.id))}/>;})}{wireDragging&&graphSource&&wireCursor&&(()=>{const source=tasks.find(t=>t.id===graphSource);if(!source)return null;const x1=source.graphPos.x+150,y1=source.graphPos.y+42;return <path className="stm-wire-preview" d={`M ${x1} ${y1} C ${x1+70} ${y1}, ${wireCursor.x-70} ${wireCursor.y}, ${wireCursor.x} ${wireCursor.y}`}/>;})()}</svg>
      {tasks.filter(t=>t.status!=="DONE").map(task=><article key={task.id} data-task-id={task.id} className={`stm-graph-node ${graphSource===task.id?"source":""} ${graphSource&&graphSource!==task.id?"link-target":""}`} style={{left:task.graphPos.x,top:task.graphPos.y}} onPointerDown={e=>{if(e.target.closest("button"))return;setDragTask(task.id);}} onClick={()=>{if(!graphSource)setInspectorId(task.id);}}>
        <button type="button" className="stm-node-input-port" data-input-task-id={task.id} aria-label={`Connect dependency to ${task.title}`} title="Dependency input" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(wireJustCompletedRef.current){wireJustCompletedRef.current=false;return;}if(graphSource&&graphSource!==task.id)addEdge(task.id);}}/>
        <button type="button" className="stm-node-output-port" aria-label={`Start dependency from ${task.title}`} title="Drag from this port, or click then choose an input port" onPointerDown={e=>{e.stopPropagation();if(graphSource&&graphSource!==task.id)return;setGraphSource(task.id);setWireDragging(true);const graph=e.currentTarget.closest(".stm-graph");const r=graph.getBoundingClientRect();setWireCursor({x:e.clientX-r.left,y:e.clientY-r.top});graph.setPointerCapture?.(e.pointerId);}} onClick={e=>{e.stopPropagation();if(wireJustCompletedRef.current){wireJustCompletedRef.current=false;return;}if(graphSource&&graphSource!==task.id)addEdge(task.id);else if(!graphSource)setGraphSource(task.id);}}/>
        <b>{task.title}</b><small>{PRIORITIES[task.priority]} · {task.tag||"Untagged"}</small><button className="stm-node-timer" onClick={e=>{e.stopPropagation();toggleTimer(task.id);}}><Ring running={activeTimer===task.id&&timerRunning}/></button></article>)}
      {graphSource&&<span className="stm-graph-hint">Drag from the right port to a left input, or click a left input to connect. <button type="button" onClick={()=>{setGraphSource(null);setWireDragging(false);setWireCursor(null);}}>Cancel</button></span>}
    </div>}
    {selected && createPortal(<div className="fixed inset-0 z-[9999] pointer-events-none" data-task-inspector-portal>
      <button type="button" className="stm-inspector-backdrop fixed inset-0 z-[9998] bg-slate-950/25 backdrop-blur-[1px] pointer-events-auto" aria-label="Close Task Inspector" onClick={() => setInspectorId(null)}/>
      <aside className={`stm-inspector open fixed top-0 right-0 bottom-0 z-[9999] w-full max-w-md bg-white dark:bg-slate-900 shadow-2xl pointer-events-auto${isDarkTheme ? " dark" : ""}`} aria-hidden={false}>

      {selected && <><header className="stm-inspector-header"><strong>Task Inspector</strong><button type="button" aria-label="Close Task Inspector" onClick={() => setInspectorId(null)}>×</button></header><div className="stm-inspector-body space-y-3.5"><label>Title<input value={selected.title} onChange={e => updateTask(selected.id,{title:e.target.value})}/></label><section className="stm-inspector-timer"><label>Timer mode<select value={timerMode} onChange={e=>setTimerMode(e.target.value)}><option>Pomodoro</option><option>Stopwatch</option></select></label><button type="button" className={`stm-timer-action ${activeTimer===selected.id&&timerRunning?"is-paused":"is-start"}`} onClick={()=>toggleTimer(selected.id,timerMode)}>{activeTimer===selected.id&&timerRunning?"Pause timer":"Start timer"}</button><p className="stm-timer-stats">{selected.focusMinutes||0} focus minutes · {selected.pomodorosCompleted||0} pomodoros</p></section><div className="stm-field-row"><label>Status<select value={selected.status} onChange={e => updateTask(selected.id,{status:e.target.value})}><option value="TODO">To Do</option><option value="IN_PROGRESS">In Progress</option><option value="DONE">Completed</option></select></label><label>Priority<select value={selected.priority} onChange={e => updateTask(selected.id,{priority:Number(e.target.value)})}>{PRIORITIES.map((p,i)=><option value={i} key={p}>{p}</option>)}</select></label></div><div className="stm-field-row"><label>Due date<input type="date" value={selected.dueDate||""} onChange={e=>updateTask(selected.id,{dueDate:e.target.value})}/></label><label>Tag<input value={selected.tag||""} onChange={e=>updateTask(selected.id,{tag:e.target.value})}/></label></div><label>Linked canvas<select value={selected.linkedCanvas?.tab||""} onChange={e=>updateTask(selected.id,{linkedCanvas:e.target.value?{tab:e.target.value,node:selected.linkedCanvas?.node||"",type:"canvas"}:null})}><option value="">Not linked</option>{canvasTabs.map(tab=><option key={tab.id} value={tab.id}>{tab.name}</option>)}</select></label><label>Canvas node<input value={selected.linkedCanvas?.node||""} placeholder="Node name or ID" onChange={e=>updateTask(selected.id,{linkedCanvas:selected.linkedCanvas?{...selected.linkedCanvas,node:e.target.value}:{tab:canvasTabs[0]?.id||"",node:e.target.value,type:"canvas"}})}/></label><label>Time block<select value={selected.timeSlot||""} onChange={e=>updateTask(selected.id,{timeSlot:e.target.value||null})}><option value="">Unassigned</option>{HOURS.map(h=><option key={h}>{h}</option>)}</select></label><label>Technical notes<textarea rows={2} value={selected.notes||""} onChange={e=>updateTask(selected.id,{notes:e.target.value})}/></label><div className="stm-subtasks"><strong>Subtasks ({(selected.subtasks||[]).filter(s=>s.done).length}/{(selected.subtasks||[]).length})</strong>{(selected.subtasks||[]).map(s=><label key={s.id}><input type="checkbox" checked={s.done} onChange={e=>setTasks(current=>current.map(t=>t.id!==selected.id?t:{...t,subtasks:(t.subtasks||[]).map(x=>x.id===s.id?{...x,done:e.target.checked}:x)}))}/><span>{s.title}</span><button type="button" className="stm-remove-link" aria-label="Remove subtask" onClick={()=>setTasks(current=>current.map(t=>t.id!==selected.id?t:{...t,subtasks:(t.subtasks||[]).filter(x=>x.id!==s.id)}))}>×</button></label>)}<form className="stm-add-subtask" onSubmit={e=>{e.preventDefault();const title=subtaskDraft.trim();if(!title)return;setTasks(current=>current.map(t=>t.id!==selected.id?t:{...t,subtasks:[...(t.subtasks||[]),{id:uid(),title,done:false}]}));setSubtaskDraft("");}}><input className="min-w-0 flex-1" value={subtaskDraft} onChange={e=>setSubtaskDraft(e.target.value)} placeholder="New subtask…" aria-label="New subtask"/><button className="shrink-0" type="submit" disabled={!subtaskDraft.trim()}>Add</button></form></div>
<div className="stm-dependencies"><strong>Task links</strong><p className="stm-muted">Choose a task that must be completed before this one.</p><select aria-label="Link prerequisite task" value="" onChange={e=>{const from=e.target.value;if(from&&from!==selected.id&&!edges.some(edge=>edge.from===from&&edge.to===selected.id))setEdges(current=>[...current,{id:uid(),from,to:selected.id}]);}}><option value="">Add dependency…</option>{tasks.filter(t=>t.id!==selected.id&&!edges.some(edge=>edge.from===t.id&&edge.to===selected.id)).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select><div className="stm-link-list"><span className="stm-link-heading">Depends on</span>{edges.filter(edge=>edge.to===selected.id).map(edge=><div key={edge.id}><span>{tasks.find(t=>t.id===edge.from)?.title||"Missing task"}</span><button type="button" className="stm-remove-link" onClick={()=>setEdges(current=>current.filter(x=>x.id!==edge.id))} aria-label="Remove dependency">×</button></div>)}{!edges.some(edge=>edge.to===selected.id)&&<small className="stm-muted">No prerequisites linked.</small>}<span className="stm-link-heading">Blocks</span>{edges.filter(edge=>edge.from===selected.id).map(edge=><div key={edge.id}><span>{tasks.find(t=>t.id===edge.to)?.title||"Missing task"}</span><button type="button" className="stm-remove-link" onClick={()=>setEdges(current=>current.filter(x=>x.id!==edge.id))} aria-label="Remove task link">×</button></div>)}{!edges.some(edge=>edge.from===selected.id)&&<small className="stm-muted">This task does not block another task.</small>}</div></div></div><footer className="stm-inspector-footer"><button type="button" className="stm-delete" onClick={()=>{setTasks(v=>v.filter(t=>t.id!==selected.id));setEdges(v=>v.filter(e=>e.from!==selected.id&&e.to!==selected.id));setInspectorId(null);}}>Delete task</button></footer></>}
      </aside>
    </div>, document.body)}
    {linkPreview && <div className="stm-modal-backdrop" onClick={()=>setLinkPreview(null)}><section className="stm-modal" onClick={e=>e.stopPropagation()}><header><h2>Canvas node preview</h2><button onClick={()=>setLinkPreview(null)}>×</button></header><p><strong>{linkPreview.linkedCanvas?.node || linkPreview.title}</strong></p><p className="stm-muted">Linked canvas: {canvasTabs.find(tab=>tab.id===linkPreview.linkedCanvas?.tab)?.name || "Canvas"}</p><p className="stm-muted">Node preview is based on the saved task link.</p><button onClick={()=>{onNavigateToCanvas?.(linkPreview.linkedCanvas?.tab);setLinkPreview(null);}}>Jump to Canvas Tab</button></section></div>}
    {showMap && <div className="stm-modal-backdrop" onClick={()=>setShowMap(false)}><section className="stm-modal" onClick={e=>e.stopPropagation()}><header><h2>Workspace execution map</h2><button onClick={()=>setShowMap(false)}>×</button></header><div className="stm-stats"><div><strong>{tasks.length}</strong><span>Total tasks</span></div><div><strong>{edges.length}</strong><span>Dependency edges</span></div><div><strong>{focusMinutes}</strong><span>Focus minutes</span></div></div></section></div>}
    {zen && <div className="stm-zen"><button className="stm-zen-close" onClick={()=>onToggleZen ? onToggleZen() : setZen(false)}><span>Exit Zen</span><kbd>Esc</kbd></button><div className="stm-zen-dial"><Ring running={timerRunning} progress={timerMode==="Pomodoro"?(25*60-remaining)/(25*60):0} size={180}/><strong>{formatTime(remaining)}</strong></div><h2>{timerTask?.title || "Ready to focus?"}</h2><div><button onClick={()=>setTimerRunning(v=>!v)}>{timerRunning?"Pause":"Start"}</button><button onClick={()=>{setRemaining(25*60);setTimerRunning(false);}}>Reset</button></div></div>}
    {commandOpen && <div className="stm-modal-backdrop" onClick={()=>setCommandOpen(false)}><section className="stm-command" onClick={e=>e.stopPropagation()}><input autoFocus placeholder="Search tasks…" value={commandQuery} onChange={e=>setCommandQuery(e.target.value)}/>{filteredCommands.map(t=><button key={t.id} onClick={()=>{setFocusedId(t.id);setInspectorId(t.id);setCommandOpen(false);}}>{t.title}<small>{PRIORITIES[t.priority]}</small></button>)}</section></div>}
    {toast && <div className="stm-toast" role="status">{toast}</div>}
  </main> : null;
  return <>{page}{pipWindow && !pipWindow.closed && createPortal(<div className="stm-pip" style={{width:116,height:116,margin:"16px auto",borderRadius:"50%",display:"grid",placeItems:"center",background:"#0f172a",color:"#f8fafc",fontFamily:"sans-serif",position:"relative"}}><button onClick={()=>setTimerRunning(v=>!v)} style={{border:0,background:"transparent",color:"inherit",fontSize:22}}>{formatTime(remaining)}</button><small style={{position:"absolute",bottom:22,maxWidth:90,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{timerTask?.title||"Focus"}</small><button onClick={completeTimerTask} style={{position:"absolute",right:4,bottom:2,border:0,borderRadius:"50%",background:"#10b981",color:"white"}}>✓</button></div>,pipWindow.document.body)}{timerTask && !zen && createPortal(<div className={`stm-floating-timer group ${isDarkTheme?"dark":""}${dialDragging ? " is-dragging" : ""}`} data-task-title={timerTask.title} style={{position:"fixed",left:`${dialPos.x}px`,top:`${dialPos.y}px`,zIndex:9990,right:"auto",bottom:"auto"}} onPointerDown={handleDialPointerDown} onPointerMove={handleDialPointerMove} onPointerUp={handleDialPointerUp} onPointerCancel={handleDialPointerCancel}><strong className="stm-floating-clock-time">{formatTime(remaining)}</strong><button type="button" className="stm-floating-clock-toggle px-3.5 py-2 rounded-full" aria-label={timerRunning?"Pause timer":"Resume timer"}><Ring running={timerRunning} size={10}/></button><div className="stm-floating-reveal max-w-0 opacity-0 overflow-hidden pointer-events-none group-hover:max-w-[260px] group-hover:opacity-100 group-hover:pointer-events-auto group-hover:ml-2 transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap"><span className="stm-floating-task-title" title={timerTask.title}>{timerTask.title}</span><button type="button" className="stm-floating-action-button w-6 h-6 shrink-0" title="Pop out timer" onClick={e=>{e.stopPropagation();openTimerWindow();}}>↗</button><button type="button" className="stm-floating-action-button w-6 h-6 shrink-0" title="Complete task" onClick={e=>{e.stopPropagation();completeTimerTask();}}>✓</button></div></div>,document.body)}</>;
}
