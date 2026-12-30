/** Which day each task belongs to, for the List and the Board. Pure: callers pass `now`. */
import { isoDate, localDateString } from "./taskModel.js";

const asDate = (iso) => { const [year, month, day] = iso.split("-").map(Number); return new Date(year, month - 1, day); };
export const dayAndMonth = (iso) => asDate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** The day's main task (P0) first, then what has a time, then the rest in the order it was added. */
export function inDayOrder(tasks) {
  return tasks.map((task, index) => ({ task, index })).sort((a, b) =>
    Number(b.task.priority === 0) - Number(a.task.priority === 0)
    || (a.task.timeSlot || "99").localeCompare(b.task.timeSlot || "99")
    || a.index - b.index).map(({ task }) => task);
}

export const isLate = (task, now = Date.now()) => task.status !== "DONE" && isoDate(task.dueDate) !== "" && task.dueDate < localDateString(now);

/**
 * The open tasks of the List: what is late (oldest first), today, the days after (soonest first) and any day.
 * Groups without tasks are left out.
 */
export function groupByDay(tasks, now = Date.now()) {
  const today = localDateString(now);
  const dated = { late: [], today: [], next: [], any: [] };
  for (const task of tasks) {
    if (task.status === "DONE") continue;
    const date = isoDate(task.dueDate);
    dated[!date ? "any" : date < today ? "late" : date === today ? "today" : "next"].push(task);
  }
  const byDate = (list) => inDayOrder(list).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return [
    { id: "late", name: "Late", tasks: byDate(dated.late) }, { id: "today", name: "Today", tasks: inDayOrder(dated.today) },
    { id: "next", name: "Next days", tasks: byDate(dated.next) }, { id: "any", name: "Any day", tasks: inDayOrder(dated.any) },
  ].filter((group) => group.tasks.length);
}

/** The Board: each column goes by day like the List, and what waits for another task comes last. Done: the newest first. */
export function boardColumns(tasks, blockerMap, now = Date.now()) {
  const byDay = groupByDay(tasks, now).flatMap((group) => group.tasks);
  const open = [...byDay.filter((task) => !blockerMap.has(task.id)), ...byDay.filter((task) => blockerMap.has(task.id))];
  return {
    TODO: open.filter((task) => task.status === "TODO"),
    IN_PROGRESS: open.filter((task) => task.status === "IN_PROGRESS"),
    DONE: tasks.filter((task) => task.status === "DONE").sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
  };
}
