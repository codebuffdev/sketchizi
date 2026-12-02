import { useEffect, useState, useSyncExternalStore } from "react";
import { NO_BLOCKERS } from "./taskModel.js";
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
