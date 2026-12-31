import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { focusTotals } from "./focusLog.js";
import { NO_BLOCKERS, tagsOf } from "./taskModel.js";
import { selectBlockerMap, taskStore } from "./taskStore.js";

/** Select a stable slice (primitive, or an array/object kept by reference in the store). */
export function useTaskStore(selector) {
  return useSyncExternalStore(taskStore.subscribe, () => selector(taskStore.getState()), () => selector(taskStore.getState()));
}

export const taskActions = taskStore.actions;

/** The shared blocker lookup (Map<taskId, blockers[]>) every view reads, so they always agree. */
export const useBlockerMap = () => useTaskStore(selectBlockerMap);
/** Upstream tasks still gating `taskId`; a stable empty array when it is free to start. */
export const useBlockers = (taskId) => useTaskStore((s) => selectBlockerMap(s).get(taskId) || NO_BLOCKERS);

let tagCache = { tasks: null, tags: [] };
/** The tags in use (see tagsOf). The same array until the tasks change. */
export const useTags = () => useTaskStore(({ tasks }) => {
  if (tagCache.tasks !== tasks) tagCache = { tasks, tags: tagsOf(tasks) };
  return tagCache.tags;
});

/** Minutes of focus: `{ today, week, all }`. */
export function useFocusTotals(now) {
  const tasks = useTaskStore((s) => s.tasks), past = useTaskStore((s) => s.past), meta = useTaskStore((s) => s.meta);
  return useMemo(() => focusTotals({ tasks, past, meta }, now), [tasks, past, meta, now]);
}

/** Re-renders on an interval while `enabled`; idle consumers cost nothing. */
export function useNow(enabled = true, intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [enabled, intervalMs]);
  return now;
}
