import { useEffect, useRef, useState } from "react";
import { readingTime } from "../diagram-tour/tourWords.js";
import NetIcon from "./NetworkIcons.jsx";

/** The player of "Walk me through it". `onStep(step)` shows a step on the network; it goes on by itself until someone takes over. */
export default function NetworkTour({ steps, onStep, onClose }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const step = steps[at], last = at === steps.length - 1;
  const show = useRef(onStep);
  show.current = onStep;
  useEffect(() => { show.current(steps[at]); }, [at, steps]);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setTimeout(() => { if (last) setPlaying(false); else setAt((now) => now + 1); }, readingTime(step.text) + (step.play ? 2500 : 0));
    return () => window.clearTimeout(timer);
  }, [last, playing, step]);
  const go = (index) => { setPlaying(false); setAt(Math.max(0, Math.min(steps.length - 1, index))); };
  const keys = useRef(null);
  keys.current = (event) => {
    if (event.target instanceof Element && event.target.closest("input, textarea, select")) return;
    const run = { Escape: onClose, ArrowRight: () => go(at + 1), ArrowLeft: () => go(at - 1) }[event.key];
    if (run) { event.preventDefault(); event.stopImmediatePropagation(); run(); }
  };
  useEffect(() => { const onKey = (event) => keys.current(event); document.addEventListener("keydown", onKey, true); return () => document.removeEventListener("keydown", onKey, true); }, []);
  return (
    <section className="nl-tour" aria-label="Walk me through it">
      <header><h2>{step.title}</h2><small>{at + 1} of {steps.length}</small><button type="button" className="nl-icon-btn" aria-label="End the tour" title="End the tour (Esc)" onClick={onClose}><NetIcon name="close" size={14} /></button></header>
      <p aria-live="polite">{step.text}</p>
      <footer>
        <div className="nl-tour-dots" aria-hidden="true">{steps.map((item, index) => <i key={item.title} className={index <= at ? "is-on" : ""} />)}</div>
        <button type="button" className="nl-btn" disabled={!at} onClick={() => go(at - 1)}>Back</button>
        <button type="button" className="nl-icon-btn" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={() => { if (!playing && last) setAt(0); setPlaying(!playing); }}><NetIcon name={playing ? "pause" : "play"} size={16} /></button>
        <button type="button" className="nl-btn is-main" onClick={() => (last ? onClose() : go(at + 1))}>{last ? "Done" : "Next"}</button>
      </footer>
    </section>
  );
}
