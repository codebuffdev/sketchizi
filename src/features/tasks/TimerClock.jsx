import { useEffect, useRef, useState } from "react";
import { onBeat } from "./steadyInterval.js";
import { showTabIcon } from "./tabIcon.js";
import { breakMinutes, timerProgress } from "./taskTimer.js";
import { playChime, readySound } from "./timerSound.js";
import { taskActions, useTaskStore } from "./useTaskStore.js";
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
    return onBeat(() => taskActions.tick());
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

/** How many steps the ring takes to fill up: a new icon every second would be one too many. */
const STEPS = 60;

/** The browser tab is the timer while it is on: its icon a ring that fills up, its name the time and the task. */
export function BrowserTitle({ title }) {
  const timer = useTaskStore((state) => state.timer);
  const task = useTaskStore((state) => state.tasks.find((item) => item.id === state.timer.taskId)?.title || "");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    return timer.running ? onBeat(() => setNow(Date.now())) : undefined;
  }, [timer]);
  const words = timerWords(timer, now), { phase } = timer;
  const on = Boolean(words) && (timer.running || phase !== "focus");
  const what = phase === "break" ? "Break" : task || title;
  const shown = on ? `${words.clock} · ${what}` : title;
  const step = on ? Math.round(timerProgress(timer, now) * STEPS) : 0;
  useEffect(() => { document.title = shown; }, [shown]);
  useEffect(() => { showTabIcon(on ? { phase, part: step / STEPS } : null); }, [on, phase, step]);
  useEffect(() => () => showTabIcon(null), []);
  return null;
}
