/**
 * Tiny bridge so UI outside the Todo tab (e.g. the floating timer dial) can ask the Task Manager to open a
 * task in its inspector drawer. If the Todo tab isn't mounted yet, the request waits until it mounts.
 */
export const OPEN_TASK_EVENT = "sketchizi:open-task";
let pendingTaskId = null;

export function requestOpenTask(taskId) {
  if (!taskId) return;
  pendingTaskId = String(taskId);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(OPEN_TASK_EVENT, { detail: { id: pendingTaskId } }));
}

/** Returns the waiting request (once) and clears it. */
export function consumePendingTask() {
  const id = pendingTaskId;
  pendingTaskId = null;
  return id;
}
