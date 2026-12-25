import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRun, snapshot } from "./math/training.js";

const PER_TICK = { slow: 1, normal: 10, fast: 100 }; // steps in 50 ms
/** How far each tab had trained. The same settings and number of steps give the same network, so only that is kept. */
const lastSteps = new Map();

/** One training run, worked out in a worker. `enabled` is false while the tab is not on screen: then nothing runs. */
export function useTraining(tabId, settings, speed, enabled) {
  const key = JSON.stringify(settings);
  const start = useMemo(() => snapshot(createRun(JSON.parse(key))), [key]);
  const [state, setState] = useState({ key: "", picture: null }), [playing, setPlaying] = useState(false), [error, setError] = useState(""), [round, setRound] = useState(0);
  const worker = useRef(null), id = useRef(0), waiting = useRef(false);
  const picture = state.key === key ? state.picture : start;

  const stop = useCallback(() => { worker.current?.terminate(); worker.current = null; setPlaying(false); }, []);
  /** Makes the worker with this run, `step` steps on, if there is none yet. */
  const ready = useCallback((step) => {
    if (worker.current) return worker.current;
    const run = id.current += 1, made = new Worker(new URL("./training.worker.js", import.meta.url), { type: "module" });
    made.onmessage = ({ data }) => {
      if (data.id !== id.current) return;
      setState({ key, picture: data });
      lastSteps.set(tabId, { key, step: data.step });
      if (data.done) setPlaying(false);
    };
    made.onerror = (event) => { event.preventDefault?.(); setError("Training could not run in this browser. Reload the page and try again."); stop(); };
    made.postMessage({ type: "start", id: run, settings: JSON.parse(key), step });
    worker.current = made;
    return made;
  }, [key, stop, tabId]);

  // Other settings are another run; one from before this tab was left is built again.
  useEffect(() => {
    setError("");
    const last = lastSteps.get(tabId);
    if (last?.key === key && last.step > 0) ready(last.step);
    if (waiting.current) { waiting.current = false; setPlaying(true); }
    return () => { worker.current?.terminate(); worker.current = null; setPlaying(false); };
  }, [key, ready, tabId]);
  useEffect(() => {
    if (!playing) { worker.current?.postMessage({ type: "pause", id: id.current }); return; }
    ready(picture.step).postMessage({ type: "play", id: id.current, perTick: PER_TICK[speed] });
  }, [playing, speed, ready, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const pause = useCallback(() => setPlaying(false), []);
  useEffect(() => {
    if (!enabled) { pause(); return undefined; }
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [enabled, pause]);

  const reset = useCallback(() => { stop(); id.current += 1; lastSteps.delete(tabId); setState({ key: "", picture: null }); setError(""); setRound((now) => now + 1); }, [stop, tabId]);
  return {
    picture, playing, error, pause, reset,
    play: useCallback(() => setPlaying(true), []),
    step: () => { setPlaying(false); ready(picture.step).postMessage({ type: "step", id: id.current }); },
    /** Plays as soon as settings that were just changed have arrived; at once when they are the same. */
    playNext: (same) => { if (same) { reset(); setPlaying(true); } else waiting.current = true; },
  };
}
