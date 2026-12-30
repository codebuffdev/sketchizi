import { useEffect, useRef } from "react";
import { breakMinutes } from "./taskTimer.js";
import { playChime, readySound } from "./timerSound.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";
import { timerWords } from "./timerWords.js";

/** Later than this, nobody waits for the sound any more: the app was closed or the computer slept. */
const TOO_LATE = 5 * 60000;

/** Ends a Pomodoro and its break when the time is up, on every tab and screen, and says so. Draws nothing. */
export default function TimerClock() {
  const timer = useTaskStore((state) => state.timer);
  const event = useTaskStore((state) => state.lastEvent);
  const said = useRef(event);

  useEffect(() => {
    if (!timer.running) return undefined;
    readySound();
    taskActions.tick();
    const id = setInterval(() => taskActions.tick(), 500);
    return () => clearInterval(id);
  }, [timer.running, timer.taskId, timer.mode, timer.phase]);

  useEffect(() => {
    if (!event || event === said.current) return;
    said.current = event;
    if (Date.now() - event.at > TOO_LATE) return;
    const worked = event.type === "pomodoro-complete";
    playChime(worked);
    const message = worked ? `Time is up. Take a ${breakMinutes(timer)} minute break` : "The break is over";
    if (document.hidden && globalThis.Notification?.permission === "granted") {
      try {
        const note = new Notification(message, { body: event.title, tag: "sketchizi-timer" });
        note.onclick = () => { window.focus(); note.close(); };
      } catch { /* phones only allow this from a service worker */ }
    }
    // On a page without the timer (the start page, a presentation) a line at the foot says it.
    if (![...document.querySelectorAll(".ob-timer, .tm-dial, .tm-dial-chip")].some((node) => node.getClientRects().length)) {
      taskActions.notify(message, worked ? { label: "Start the break", rest: true } : null);
    }
  }, [event, timer]);
  return null;
}

/** The name of the browser tab, with the time left before it while the timer is on. */
export function BrowserTitle({ title }) {
  const timer = useTaskStore((state) => state.timer);
  const now = useNow(timer.running, 1000);
  const words = timerWords(timer, now);
  const shown = words && (timer.running || timer.phase !== "focus") ? `${words.clock} · ${title}` : title;
  useEffect(() => { document.title = shown; }, [shown]);
  return null;
}
