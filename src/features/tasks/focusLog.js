/**
 * How long somebody worked with the timer. Every stretch is saved on its task (`task.sessions`). The time of a task that is
 * deleted would go with it, so its stretches move to `past`, which is kept next to the list on this device.
 *
 * `past`: [{ id, date, duration, owner }]. `owner` is the account the list belonged to ("" when signed out). A stretch that is
 * in both places (the task came back from another device) counts once.
 */
import { localDateString, shiftDate } from "./taskModel.js";

export function normalizePast(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && typeof item.id === "string" && typeof item.date === "string" && item.duration > 0 && Number.isFinite(item.duration))
    .map(({ id, date, duration, owner }) => ({ id, date, duration, owner: typeof owner === "string" ? owner : "" }));
}

/** `past` with the time of every task that is in `before` and no longer in `after`. */
export function keepPast(past, before, after, owner) {
  if (before === after) return past;
  const alive = new Set(after.map((task) => task.id)), known = new Set(past.map((item) => item.id));
  const gone = before.filter((task) => !alive.has(task.id)).flatMap((task) => task.sessions).filter((item) => item.duration > 0 && !known.has(item.id));
  return gone.length ? [...past, ...gone.map(({ id, date, duration }) => ({ id, date, duration, owner: owner || "" }))] : past;
}

/** Minutes of focus today, this week (from Monday) and in all. */
export function focusTotals({ tasks, past = [], meta }, now = Date.now()) {
  const today = localDateString(now), monday = shiftDate(today, -((new Date(now).getDay() + 6) % 7));
  const seen = new Set(), sum = { today: 0, week: 0, all: 0 };
  const add = ({ id, date, duration }) => {
    if (seen.has(id)) return;
    seen.add(id);
    sum.all += duration;
    const at = Date.parse(date), day = Number.isFinite(at) ? localDateString(at) : "";
    if (day >= monday && day <= today) sum.week += duration;
    if (day === today) sum.today += duration;
  };
  for (const task of tasks) task.sessions.forEach(add);
  for (const item of past) if (item.owner === (meta?.owner || "")) add(item);
  return sum;
}
