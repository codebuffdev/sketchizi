import React, { useEffect } from "react";
import { TaskThemeContext } from "./TaskParts.jsx";
import { Toast } from "./TaskOverlays.jsx";
import { taskActions, useTaskStore } from "./useTaskStore.js";

const PLAIN_MS = 3200;
const ACTION_MS = 7000;   // long enough to notice and click "Start"

/**
 * The one toast for the Task Manager, mounted app-wide next to the floating timer. Because it does not live
 * inside the Todo tab, notices such as "Paused task2: it now waits for task1" or the one-click
 * "Start" still appear when the user is on a canvas tab and the dial is the only task UI on screen.
 */
export default function TaskNoticeHost({ isDarkTheme = false }) {
  const notice = useTaskStore((s) => s.notice);
  const id = notice?.id;
  const hasAction = Boolean(notice?.action);
  useEffect(() => {
    if (id == null) return undefined;
    const timer = setTimeout(() => taskActions.dismissNotice(id), hasAction ? ACTION_MS : PLAIN_MS);
    return () => clearTimeout(timer);
  }, [id, hasAction]);
  if (!notice) return null;
  const run = (action) => {
    taskActions.dismissNotice(notice.id);
    if (action?.rest) taskActions.startBreak();
    if (action?.edge) taskActions.restoreEdge(action.edge);
    if (action?.dates) taskActions.restoreDates(action.dates);
    if (action?.taskId) taskActions.startTimer(action.taskId);   // still guarded: never starts a blocked task
  };
  return (
    <TaskThemeContext.Provider value={isDarkTheme}>
      <Toast message={notice.message} action={notice.action} onAction={run} />
    </TaskThemeContext.Provider>
  );
}
