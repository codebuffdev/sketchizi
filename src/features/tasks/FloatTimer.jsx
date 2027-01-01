import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { breakMinutes, timerProgress } from "./taskTimer.js";
import { canFloat, closeFloat, floatsOnStart, openFloat, useFloatWindow } from "./floatWindow.js";
import { timerWords } from "./timerWords.js";
import { taskActions, useTaskStore } from "./useTaskStore.js";

// The window has no styles of the app. It is as dark as the browser's strip above it in both themes, so the two look like one.
const CSS = `
* { box-sizing: border-box; margin: 0; }
body { height: 100vh; overflow: hidden; background: #202124; color: #f1f3f6; font: 500 14px/1.3 Inter, "Segoe UI", system-ui, sans-serif; user-select: none; }
.ft { display: flex; align-items: center; gap: 9px; height: 100%; padding: 0 10px 0 12px; }
img { flex: none; width: 20px; height: 20px; border-radius: 4px; }
span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
b { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
button { flex: none; display: grid; place-items: center; min-width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; background: #33363b; color: inherit; font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid #e8b64c; outline-offset: 1px; }
.is-gold { background: #e8b64c; color: #1b1405; }
.is-wide { padding: 0 11px; font-size: 13.5px; font-weight: 600; }
.on-hover { position: absolute; right: 10px; opacity: 0; }
.ft:hover .on-hover, .on-hover:focus-visible { opacity: 1; }
.ft:hover .on-hover ~ b, .on-hover:focus-visible ~ b { visibility: hidden; }
i { position: absolute; bottom: 0; left: 0; height: 3px; background: #e8b64c; }
.is-break i { background: #3fae7c; }
svg { display: block; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
`;
const Icon = ({ path }) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={path} /></svg>;
const PAUSE = "M9 6v12M15 6v12", PLAY = "M8 5.5v13L18.5 12z";

function Face({ view }) {
  const timer = useTaskStore((state) => state.timer);
  const title = useTaskStore((state) => state.tasks.find((item) => item.id === state.timer.taskId)?.title || "");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!timer.running) return undefined;
    // This window is in sight when the tab is not, so its clock is not slowed down as the tab's own is.
    const id = view.setInterval(() => { taskActions.tick(); setNow(Date.now()); }, 500);
    return () => view.clearInterval(id);
  }, [view, timer.running, timer.phase, timer.taskId]);
  const words = timerWords(timer, now);
  useEffect(() => { if (!words) closeFloat(); }, [words]);
  if (!words) return null;
  const { phase, running } = timer, ended = phase === "over" || phase === "back", hasTask = Boolean(timer.taskId);
  const toggle = () => taskActions.toggleTimer(timer.taskId);
  const text = ended ? words.state : phase === "break" ? "Break" : running ? title : words.state;
  return (
    <div className={`ft is-${phase}`} role="timer" aria-label={`${text} ${ended ? "" : words.clock}`.trim()}>
      <img src="/sketchizi-icon-48.png" alt="" />
      <span title={title}>{text}</span>
      {phase === "focus" && running && <button type="button" className="on-hover" aria-label="Pause" title="Pause" onClick={toggle}><Icon path={PAUSE} /></button>}
      {phase === "break" && hasTask && <button type="button" className="on-hover" aria-label="Back to work" title="Back to work" onClick={toggle}><Icon path={PLAY} /></button>}
      {!ended && <b>{words.clock}</b>}
      {phase === "focus" && !running && <button type="button" className="is-gold" aria-label={words.next} title={words.next} onClick={toggle}><Icon path={PLAY} /></button>}
      {phase === "over" && <button type="button" className="is-gold is-wide" onClick={() => taskActions.startBreak()}>{breakMinutes(timer)} min break</button>}
      {phase === "back" && hasTask && <button type="button" className="is-gold is-wide" aria-label="Back to work" title="Back to work" onClick={toggle}>Work</button>}
      <i style={{ width: `${(ended ? 1 : timerProgress(timer, now)) * 100}%` }} />
    </div>
  );
}

/** The timer in a small window above other tabs and programs. It opens as the timer is started, if that is wanted. */
export default function FloatTimer() {
  const timer = useTaskStore((state) => state.timer);
  const view = useFloatWindow();
  const fresh = timer.running && timer.phase === "focus" && !timer.elapsedMs ? `${timer.taskId} ${timer.startedAt}` : "";
  const seen = useRef(fresh); // one that runs already when the page opens was not started here
  useEffect(() => {
    if (fresh && fresh !== seen.current && canFloat() && floatsOnStart() && navigator.userActivation?.isActive !== false) openFloat();
    seen.current = fresh;
  }, [fresh]);
  useEffect(() => {
    if (!view) return;
    const style = view.document.createElement("style");
    style.textContent = CSS;
    view.document.head.append(style);
    view.document.title = "Timer";
    view.document.documentElement.lang = "en";
  }, [view]);
  return view ? createPortal(<Face view={view} />, view.document.body) : null;
}
