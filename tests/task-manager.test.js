import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const component = new URL("../src/components/app/TaskManager.jsx", import.meta.url);
const styles = new URL("../src/styles/task-manager.css", import.meta.url);
const app = new URL("../src/App.jsx", import.meta.url);

test("Task Manager is a local-first feature with no backend client dependency", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /sketchizi\.task-manager\.v1/);
  assert.match(source, /localStorage\.getItem/);
  assert.match(source, /localStorage\.setItem/);
  assert.doesNotMatch(source, /fetch\(|axios|supabase|workspaceClient/);
});

test("Task Manager exposes List, Board, and Graph views with dependency wiring", async () => {
  const source = await readFile(component, "utf8");
  for (const view of ['"list"', '"board"', '"graph"']) assert.ok(source.includes(view));
  assert.match(source, /setEdges\(v => \[\.\.\.v, \{ id: uid\(\), from: graphSource, to: targetId \}\]\)/);
  assert.match(source, /blockedIds/);
});

test("Graph view supports both drag-to-connect and click-to-connect dependency wiring", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /wireDragging/);
  assert.match(source, /document\.elementFromPoint\(e\.clientX, e\.clientY\)/);
  assert.match(source, /stm-node-output-port/);
  assert.match(source, /stm-wire-preview/);
  assert.match(source, /addEdge\(task\.id\)/);
});

test("Task Manager supports natural-language task metadata and keyboard navigation", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /p\(\[0-3\]\)/);
  assert.match(source, /#\(\[\\w-\]\+\)/);
  assert.match(source, /tomorrow/);
  assert.match(source, /metaKey \|\| e\.ctrlKey/);
  assert.match(source, /ArrowDown/);
  assert.match(source, /focusedId/);
});

test("Task Manager includes a single active focus timer and session history", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /const \[activeTimer, setActiveTimer\]/);
  assert.match(source, /sessions: \[\.\.\.\(t\.sessions \|\| \[\]\),/);
  assert.match(source, /Pomodoro/);
  assert.match(source, /Stopwatch/);
  assert.match(source, /stm-floating-timer/);
});

test("Tasks workspace mounts one persistent manager instance across canvas tabs", async () => {
  const source = await readFile(app, "utf8");
  assert.match(source, /<TaskManager/);
  assert.match(source, /isActive=\{activeWorkspaceTabId\.startsWith\("todo:"\)\}/);
  assert.doesNotMatch(source, /<TodoList items=/);
});

test("Zen Focus syncs with native Zen mode, exits with Escape, and hides duplicate timer", async () => {
  const source = await readFile(component, "utf8");
  const appSource = await readFile(app, "utf8");
  const cssSource = await readFile(styles, "utf8");
  assert.match(source, /isZenMode = false, onToggleZen/);
  assert.match(source, /timerTask && !zen/);
  assert.match(source, /onToggleZen \? onToggleZen\(\) : setZen\(false\)/);
  assert.match(appSource, /isZenMode=\{isZenMode\}/);
  assert.match(appSource, /onToggleZen=\{toggleZenMode\}/);
  assert.match(cssSource, /\.stm-zen \{ position:fixed; z-index:50;/);
  assert.match(cssSource, /\.stm-zen-close \{ position:absolute; top:64px; right:24px;/);
  assert.match(source, /<span>Exit Zen<\/span><kbd>Esc<\/kbd>/);
});

test("Task Manager has responsive and dark theme surfaces", async () => {
  const source = await readFile(styles, "utf8");
  assert.match(source, /\.sketchizi-task-manager\.is-dark/);
  assert.match(source, /@media\(max-width:760px\)/);
});

test("legacy task hydration supplies safe defaults and filters malformed records", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /function normalizeTask\(task, index = 0\)/);
  assert.match(source, /subtasks:|const subtasks = Array\.isArray\(task\.subtasks\)/);
  assert.match(source, /const sessions = Array\.isArray\(task\.sessions\)/);
  assert.match(source, /graphPos: \{ x: finite\(rawPosition\.x, 100\), y: finite\(rawPosition\.y, 100\) \}/);
  assert.match(source, /: 2;/);
  assert.match(source, /: "TODO";/);
  assert.match(source, /catch \{[\s\S]*return \{ tasks: \[\], edges: \[\] \};/);
  assert.match(source, /\.map\(normalizeTask\)\.filter\(Boolean\)/);
});

test("root auth boot gate cannot remain on the splash when auth request hangs", async () => {
  const source = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  assert.match(source, /Promise\.race\(/);
  assert.match(source, /setTimeout\(\(\) => reject\(new Error\("Authentication check timed out"\)\), 5000\)/);
  assert.match(source, /setAuth\(\{ status: "unavailable", user: null \}\)/);
  assert.match(source, /finally \{[\s\S]*clearTimeout\(timeoutId\)/);
});

test("Steel Mist task list keeps subtask details collapsed and opens inspector from the row", async () => {
  const source = await readFile(component, "utf8");
  assert.match(source, /setInspectorId\(task\.id\)/);
  assert.match(source, /className="stm-subtask-count"/);
  assert.match(source, /expandedSubtasks\.has\(task\.id\) \|\| inspectorId === task\.id/);
  assert.doesNotMatch(source, /className="stm-row-link"/);
  assert.doesNotMatch(source, /className="stm-more" onClick=.*Details/);
  assert.match(source, /className="stm-quick-submit"/);
  assert.match(source, /className="stm-quick-priority"/);
  assert.doesNotMatch(source, /Toggle daily time blocks[\s\S]*⌘ Map[\s\S]*◉ Zen/);
});

test("Graph wiring uses explicit output-to-input ports for drag and click connections", async () => {
 const source=await readFile(component,"utf8");
 assert.match(source,/data-input-task-id/);
 assert.match(source,/closest\("\[data-input-task-id\]"\)/);
 assert.match(source,/graph\.setPointerCapture\?\.\(e\.pointerId\)/);
 assert.match(source,/className="stm-wire-preview"/);
});
test("Floating clock is compact, task-labelled, and hidden during Zen", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 assert.match(source,/data-task-title=\{timerTask\.title\}/);
 assert.match(source,/timerTask && !zen/);
 assert.match(css,/\.stm-floating-timer \{ width:88px/);
 assert.match(css,/\.stm-floating-timer\[data-task-title\]::after/);
});

test("Task Inspector is a top-layer scroll drawer with a sticky header and unclipped subtask action", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 assert.match(source,/stm-inspector-backdrop/);
 assert.match(source,/Task Inspector/);
 assert.match(source,/className="min-w-0 flex-1"/);
 assert.match(source,/className="shrink-0" type="submit"/);
 assert.match(css,/\.stm-inspector-backdrop \\{[^}]*z-index:9998/);
 assert.match(css,/\.stm-inspector \\{ z-index:9999/);
 assert.match(css,/\.stm-inspector-header \{[^}]*position:sticky/);
 assert.match(css,/\.stm-inspector-body \{[^}]*overflow-y:auto[^}]*padding:16px 20px 40px/);
});
test("Floating clock timer icon is small and stacked beneath its centered time", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 assert.match(source,/stm-floating-clock-time/);
 assert.match(source,/stm-floating-clock-toggle/);
 assert.doesNotMatch(source,/<div className="stm-floating-time"><Ring running=\{timerRunning\}/);
 assert.match(css,/\.stm-floating-timer \{ right:24px; bottom:76px/);
 assert.match(css,/\.stm-floating-clock-toggle \{\s*display:flex; flex-direction:column/);
});


test("Task Inspector separates the primary timer action from the destructive footer", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 assert.ok(source.includes('className="stm-timer-action'));
 assert.ok(source.includes('className="stm-timer-stats"'));
 assert.ok(source.includes('className="stm-inspector-footer"'));
 assert.ok(source.includes('className="stm-delete"'));
 assert.match(css,/\.stm-inspector \.stm-timer-action\.is-start \{[^}]*background:#0f172a; color:#fff/);
 assert.match(css,/\.sketchizi-task-manager\.is-dark \.stm-inspector \.stm-timer-action\.is-start/);
 assert.match(css,/\.stm-inspector \.stm-timer-action\.is-paused \{[^}]*background:#ecfdf5; color:#047857/);
 assert.match(css,/\.stm-inspector-footer \.stm-delete \{[^}]*background:transparent; color:#e11d48/);
});


test("Task Inspector backdrop sits behind an opaque, interactive portal drawer", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 const portalStart=source.indexOf('data-task-inspector-portal');
 const backdrop=source.indexOf('stm-inspector-backdrop fixed inset-0 z-[9998]',portalStart);
 const panel=source.indexOf('stm-inspector open fixed top-0 right-0 bottom-0 z-[9999]',portalStart);
 assert.ok(portalStart >= 0 && backdrop > portalStart && panel > backdrop);
 assert.ok(source.includes('createPortal(<div className="fixed inset-0 z-[9999]'));
 assert.ok(source.includes('bg-slate-950/25 backdrop-blur-[1px] pointer-events-auto'));
 assert.ok(source.includes('bg-white dark:bg-slate-900 shadow-2xl pointer-events-auto'));
 assert.ok(source.includes('document.body)}'));
 assert.ok(css.includes('.stm-inspector-backdrop { position:fixed; inset:0; z-index:9998;'));
 assert.ok(css.includes('.stm-inspector { z-index:9999;'));
});
test("Task Inspector closes with Escape", async () => {
 const source=await readFile(component,"utf8");
 assert.ok(source.includes('e.key === "Escape" && inspectorId'));
 assert.ok(source.includes('setInspectorId(null)'));
});

test("Task Inspector styles form controls, prioritizes its timer, and keeps notes compact", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 const title=source.indexOf('onChange={e => updateTask(selected.id,{title:e.target.value})}/></label>');
 const timer=source.indexOf('<section className="stm-inspector-timer">');
 const status=source.indexOf('<div className="stm-field-row"><label>Status');
 assert.ok(title >= 0 && timer > title && status > timer);
 assert.ok(source.includes('className="stm-inspector-body space-y-3.5"'));
 assert.ok(source.includes('<textarea rows={2}'));
 assert.ok(css.includes('.stm-inspector input:not([type="checkbox"])'));
 assert.ok(css.includes('border-color:#94a3b8; background:#fff'));
 assert.ok(css.includes('.stm-inspector.dark input:not([type="checkbox"])'));
});

test("Task Inspector dims the left floating tool rail beneath its backdrop", async () => {
 const css=await readFile(styles,"utf8");
 assert.match(css,/body:has\\(\.stm-inspector\\.open\\) \\.sketchizi-tool-sidebar \\{ z-index:20 !important; \\}/);
});


test("Quick-add priority is a floating, vertical, color-coded P0-P3 popover", async () => {
 const source=await readFile(component,"utf8");
 const css=await readFile(styles,"utf8");
 for (const expected of [
  "const [quickPriority, setQuickPriority] = useState(2)",
  '<div className="relative shrink-0" ref={priorityMenuRef}>',
  'role="menu" aria-label="Set task priority"',
  "absolute right-0 top-full mt-2 z-50 w-40 flex flex-col gap-1 p-1.5 rounded-xl border",
  'tone: "bg-rose-50 text-rose-600 border-rose-200"',
  'tone: "bg-amber-50 text-amber-600 border-amber-200"',
  'tone: "bg-sky-50 text-sky-600 border-sky-200"',
  'tone: "bg-slate-100 text-slate-500 border-slate-200"',
  'dot: "bg-rose-500"',
  'dot: "bg-amber-500"',
  'dot: "bg-sky-500"',
  'dot: "bg-slate-400"',
  'className={`stm-quick-priority stm-priority-p${quickPriority}`}',
  'role="menuitemradio" aria-checked={quickPriority === option.value}',
  'setQuickPriority(option.value); setPriorityOpen(false)',
  'document.addEventListener("pointerdown", onPointerDown)',
  'e.key === "Escape" && priorityOpen',
  "parseQuickAdd(draft, quickPriority)",
 ]) assert.ok(source.includes(expected), `Missing quick-add priority behavior: ${expected}`);
 for (const label of ["Urgent","High","Normal","Low"]) assert.ok(source.includes(`label: "${label}"`));
 for (const tone of ["p0","p1","p2","p3"]) {
  assert.ok(css.includes(`.stm-quick-priority.stm-priority-${tone}`));
  assert.ok(css.includes(`.stm-priority-option.stm-priority-option-${tone}`));
  assert.ok(source.includes(`stm-priority-option-p${"\u0024"}{option.value}`));
 }
 assert.ok(css.includes(".stm-quick-add > .stm-quick-submit"));
 assert.ok(!css.includes(".stm-quick-add button:last-child"));
});


test("Floating Pomodoro clock is time-only at rest and reveals task/actions in one row", async () => {
 const source=await readFile(component,"utf8"),css=await readFile(styles,"utf8");
 assert.match(source,/timerTask && !zen && createPortal\\(/);
 assert.match(source,/document\\.body\\)\\}/);
 assert.match(source,/position:"fixed",left:/);
 assert.match(source,/zIndex:9990/);
 assert.match(source,/setPointerCapture\\?\\.\\(e\\.pointerId\\)/);
 assert.match(source,/Math\\.hypot\\(dx, dy\\) <= 4/);
 assert.match(source,/window\\.innerWidth - 180/);
 assert.match(source,/window\\.innerHeight - 52/);
 assert.match(source,/hasDraggedRef\\.current = false/);
 assert.match(source,/onPointerDown=\\{handleDialPointerDown\\}/);
 assert.match(source,/onPointerMove=\\{handleDialPointerMove\\}/);
 assert.match(source,/onPointerUp=\\{handleDialPointerUp\\}/);
 assert.match(source,/onPointerCancel=\\{handleDialPointerCancel\\}/);
 assert.match(source,/stm-floating-timer group/);
 assert.ok(source.includes('className="stm-floating-clock-toggle px-3.5 py-2 rounded-full"'));
 assert.ok(source.includes('stm-floating-reveal max-w-0 opacity-0 overflow-hidden pointer-events-none group-hover:max-w-[260px] group-hover:opacity-100 group-hover:pointer-events-auto group-hover:ml-2 transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap'));
 assert.ok(source.includes('className="stm-floating-action-button w-6 h-6 shrink-0"'));
 assert.match(css,/max-width:260px!important/);
 assert.match(css,/flex-direction:row!important/);
 assert.match(css,/width:24px!important/);
 assert.match(css,/height:24px!important/);
 assert.match(css,/content:none!important; display:none!important/);
});
