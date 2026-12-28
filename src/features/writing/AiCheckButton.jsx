import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { checkWithAi, shortProblem } from "./aiCheck.js";

/** An empty element inside the field that keeps a place for the button. */
const AI_CHECK_SLOT = "[data-ai-check-slot]";
const RESULT_MS = 6000;
const DOCK_HEIGHT = 66; // the style bar at the bottom of a canvas
const TITLE = "Sends this text to Sketchizi’s AI, which finds more than the quick check. Uses one of your AI questions.";

/** Below a text on a canvas (above it when the style bar is there), at its right end. */
function placeFor(field, width, height) {
  const box = field.getBoundingClientRect();
  const edge = 8;
  const right = Math.min(box.right, window.innerWidth);
  const fits = box.bottom + 8 + height <= window.innerHeight - DOCK_HEIGHT;
  const below = fits || box.top - 8 - height < edge ? box.bottom + 8 : box.top - 8 - height;
  return { left: Math.max(edge, Math.min(right - width, window.innerWidth - width - edge)), top: Math.max(edge, Math.min(below, window.innerHeight - height - edge)) };
}

/** "Check with AI" for the text being written. It never takes the caret. A Notebook has a place for it in its bar; on a canvas it is next to the text, and out of the way while typing. */
export default function AiCheckButton({ field, checker, hidden }) {
  const ref = useRef(null);
  const [place, setPlace] = useState(null);
  const [typing, setTyping] = useState(false);
  const [state, setState] = useState({ kind: "idle" }); // idle | busy | done | failed
  const bar = field.querySelector(AI_CHECK_SLOT);
  const current = useRef(field);
  current.current = field;

  useEffect(() => { setState({ kind: "idle" }); }, [field]);
  useEffect(() => {
    if (state.kind !== "done" && state.kind !== "failed") return undefined;
    const timer = setTimeout(() => setState({ kind: "idle" }), RESULT_MS);
    return () => clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    let timer = 0;
    const onInput = () => { setTyping(true); clearTimeout(timer); timer = setTimeout(() => setTyping(false), 900); };
    field.addEventListener("input", onInput);
    setTyping(false);
    return () => { clearTimeout(timer); field.removeEventListener("input", onInput); };
  }, [field]);

  useLayoutEffect(() => {
    if (bar) return undefined;
    let frame = 0;
    const update = () => { frame = 0; if (ref.current && field.isConnected) setPlace(placeFor(field, ref.current.offsetWidth, ref.current.offsetHeight)); };
    const later = () => { frame ||= requestAnimationFrame(update); };
    update();
    const size = new ResizeObserver(later);
    size.observe(field);
    const moved = new MutationObserver(later); // the canvas moves its editor by changing the style around it
    for (let node = field, up = 0; node && up < 3; node = node.parentElement, up += 1) moved.observe(node, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", later);
    window.addEventListener("scroll", later, true);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      moved.disconnect();
      window.removeEventListener("resize", later);
      window.removeEventListener("scroll", later, true);
    };
  }, [field, bar, state, typing]);

  const run = async () => {
    if (state.kind === "busy") return;
    setState({ kind: "busy" });
    let next;
    try {
      const result = await checker.checkWithAi(field, checkWithAi);
      next = result ? { kind: "done", ...result } : { kind: "idle" };
    } catch (error) {
      next = { kind: "failed", text: shortProblem(error) };
    }
    if (current.current === field) setState(next);
  };

  const { kind } = state;
  const label = kind === "busy" ? "Checking…"
    : kind === "failed" ? state.text
      : kind === "done" ? `${state.count ? `${state.count} found` : "No mistakes found"}${state.partial ? " in this part" : ""}${Number.isFinite(state.left) ? ` · ${state.left} left` : ""}`
        : "Check with AI";
  const title = kind === "done" && Number.isFinite(state.left) ? `${state.partial ? "A long text is checked in parts, from the line with the caret on. Press again for the next part. " : ""}${state.left} AI questions left for now.` : TITLE;
  const keepCaret = (event) => event.preventDefault();
  const button = (
    <button ref={ref} type="button" className={`sk-ai-check is-${kind}${bar ? " is-in-bar" : ""}`} title={title} aria-label={label} aria-busy={kind === "busy"} tabIndex={bar ? undefined : -1}
      style={bar ? undefined : { ...(place || { left: 0, top: 0 }), visibility: !place || hidden || (typing && kind === "idle") ? "hidden" : "visible" }}
      onMouseDown={keepCaret} onPointerDown={keepCaret} onClick={run}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4.5 11.9 10l5.6 2-5.6 2L10 19.5 8.1 14l-5.6-2 5.6-2ZM18.5 3l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9Z" fill="currentColor" /></svg>
      <span role="status">{bar && kind === "idle" ? "Check" : label}</span>
    </button>
  );
  return bar ? createPortal(button, bar) : button;
}
