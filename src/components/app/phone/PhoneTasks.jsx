import { useMemo, useState } from "react";
import TaskDrawer from "../../../features/tasks/TaskDrawer.jsx";
import { TaskThemeContext } from "../../../features/tasks/TaskParts.jsx";
import { PRIORITIES, formatDue, localDateString, formatMinutes, parseQuickAdd, settleDueDate, shiftDate } from "../../../features/tasks/taskModel.js";
import { taskActions, useFocusTotals, useNow, useTaskStore } from "../../../features/tasks/useTaskStore.js";
import { inDayOrder } from "../../../features/tasks/dayModel.js";
import { PhoneSegment } from "./phoneParts.jsx";

/** The open tasks in groups: [name, tasks]. What is overdue stands with today. */
export function groupTasks(tasks, by, now = Date.now()) {
  const open = tasks.filter((task) => task.status !== "DONE");
  if (by === "importance") return PRIORITIES.map(({ value, name }) => [name, inDayOrder(open.filter((task) => task.priority === value))]).filter(([, list]) => list.length);
  const today = localDateString(now), tomorrow = shiftDate(today, 1);
  const day = (task) => settleDueDate(task.dueDate, now);
  const groups = [["Today", (due) => due && due <= today], ["Tomorrow", (due) => due === tomorrow], ["Later", (due) => due > tomorrow], ["Any day", (due) => !due]];
  return groups.map(([name, fits]) => [name, inDayOrder(open.filter((task) => fits(day(task))))]).filter(([, list]) => list.length);
}

export default function PhoneTasks({ isDarkTheme, onOpenPlanner, onOpenTab }) {
  const tasks = useTaskStore((state) => state.tasks), edges = useTaskStore((state) => state.edges);
  const now = useNow(true, 60000);
  const focus = useFocusTotals(now);
  const [by, setBy] = useState("day");
  const [draft, setDraft] = useState("");
  const [openId, setOpenId] = useState(null);
  const groups = useMemo(() => groupTasks(tasks, by, now), [tasks, by, now]);
  const done = useMemo(() => tasks.filter((task) => task.status === "DONE").reverse(), [tasks]);
  const [allDone, setAllDone] = useState(false);
  const left = tasks.length - done.length, opened = tasks.find((task) => task.id === openId);
  const add = (event) => {
    event.preventDefault();
    const parsed = parseQuickAdd(draft, 2);
    if (!draft.trim() || !parsed.title) return;
    taskActions.addTask(parsed);
    setDraft("");
  };
  const row = (task) => {
    const finished = task.status === "DONE", late = !finished && task.dueDate && settleDueDate(task.dueDate, now) < localDateString(now);
    const about = [task.priority < 2 && PRIORITIES[task.priority].label, formatDue(task.dueDate, now), task.timeSlot, task.tag && `#${task.tag}`].filter(Boolean).join(" ");
    return (
      <li key={task.id} className={`ph-task${finished ? " is-done" : ""}`}>
        <button type="button" className="ph-check" role="checkbox" aria-checked={finished} aria-label={task.title} onClick={() => taskActions.toggleDone(task.id)}><i aria-hidden="true">{finished && <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</i></button>
        <button type="button" className="ph-task-name" aria-label={`Open ${task.title}`} onClick={() => setOpenId(task.id)}><span>{task.title}</span>{about && <em className={late ? "is-late" : ""}>{about}</em>}</button>
      </li>
    );
  };
  return <>
    <div className="ph-page ph-tasks">
      <h1>{left ? `${left} ${left === 1 ? "thing" : "things"} to do` : tasks.length ? "Everything is done" : "Nothing to do yet"}</h1>
      {focus.all > 0 && <p className="ph-focus-time">{formatMinutes(focus.today)} of focus today, {formatMinutes(focus.all)} in total</p>}
      {left > 0 && <PhoneSegment label="Group tasks" value={by} options={[["day", "By day"], ["importance", "By importance"]]} onChange={setBy} />}
      {groups.map(([name, list]) => <section key={name} aria-label={name}><h2>{name}</h2><ul>{list.map(row)}</ul></section>)}
      {done.length > 0 && <section aria-label="Done"><h2>Done</h2><ul>{(allDone ? done : done.slice(0, 5)).map(row)}</ul>{done.length > 5 && <button type="button" className="ph-link" onClick={() => setAllDone(!allDone)}>{allDone ? "Show fewer" : `Show all ${done.length}`}</button>}</section>}
      <button type="button" className="ph-link" onClick={onOpenPlanner}>Board, graph and timer</button>
    </div>
    <form className="ph-compose" onSubmit={add}>
      <input value={draft} maxLength={500} aria-label="New task" placeholder="Add a task, like: Ship p1 today" enterKeyHint="done" autoComplete="off" onChange={(event) => setDraft(event.target.value)} />
      <button type="submit" disabled={!draft.trim()}>Add</button>
    </form>
    {opened && <TaskThemeContext.Provider value={isDarkTheme}><div className={`tm-theme${isDarkTheme ? " is-dark" : ""}`}><TaskDrawer task={opened} tasks={tasks} edges={edges} onClose={() => setOpenId(null)} onOpenTask={setOpenId} onOpenCanvas={(link) => { setOpenId(null); onOpenTab(link.tab); }} /></div></TaskThemeContext.Provider>}
  </>;
}
