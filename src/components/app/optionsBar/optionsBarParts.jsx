import { useCallback, useEffect, useRef, useState } from "react";
import { closeOnEscape } from "../../../features/hud/popoverEscape.js";

/**
 * The pieces every options bar is built from (shapes, lines, pen and text), so they all look and behave the same:
 * visible choices instead of dropdowns, one "More" panel of labelled rows, and small sheets on narrow screens.
 */

/**
 * Pressing a control leaves the focus where it was: on the canvas, so Delete and Ctrl+Z keep acting on the drawing, or in
 * the text being edited, where a blur would end editing and drop the highlighted range.
 */
export const keepFocus = (event) => {
  if (event.target instanceof Element && event.target.closest("input, select, textarea")) return;
  event.preventDefault();
};

/** One open panel per bar. It closes on a press outside the bar and on Escape. */
export function useOptionsPanel(rootRef, onClose = null) {
  const [openId, setOpenId] = useState(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(() => { setOpenId(null); onCloseRef.current?.(); }, []);
  const toggle = (id) => (openId === id ? close() : setOpenId(id));
  useEffect(() => {
    if (!openId) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) close(); };
    const releaseEscape = closeOnEscape(() => {
      // Someone using the keyboard inside the panel goes back to the button that opened it.
      if (document.activeElement?.closest?.(".sk-opt-panel")) rootRef.current?.querySelector('[aria-haspopup="dialog"][aria-expanded="true"]')?.focus();
      close();
    });
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => { document.removeEventListener("pointerdown", onPointerDown, true); releaseEscape(); };
  }, [openId, close, rootRef]);
  return { openId, toggle, close };
}

export const OptIcon = ({ d, size = 19 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
export const ICONS = Object.freeze({
  sliders: "M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  arrange: "M5 4v16M8 7h11M8 12h8M8 17h11",
  minus: "M6 12h12",
  plus: "M6 12h12M12 6v12",
});

const DASHES = { solid: undefined, dashed: "7 6", dotted: "0.1 6" };
/** A sample of the line itself: its thickness, or its dash pattern. */
export const LineSample = ({ width = 2, dash = "solid", length = 26 }) => (
  <svg width={length} height="16" viewBox={`0 0 ${length} 16`} aria-hidden="true">
    <path d={`M4 8H${length - 4}`} stroke="currentColor" strokeWidth={Math.max(1, Math.min(9, width))} strokeDasharray={DASHES[dash]} strokeLinecap="round" fill="none" />
  </svg>
);

export const Separator = () => <span className="sk-opt-sep" aria-hidden="true" />;

/** A set of visible choices. `value` may be undefined for one-shot actions (text case, layer order). */
export function Choices({ label, options, value, onChange, disabled = false, className = "" }) {
  return (
    <div className={`sk-opt-choices ${className}`} role="group" aria-label={label}>
      {options.map((option) => {
        const active = value !== undefined && String(option.value) === String(value);
        const name = option.name || option.label;
        return (
          <button key={String(option.value)} type="button" className={`sk-opt-choice${active ? " is-active" : ""}${option.glyph ? " has-glyph" : ""}`}
            aria-label={name} title={option.title || name} aria-pressed={value === undefined ? undefined : active} disabled={disabled || option.disabled}
            style={option.style} onMouseDown={keepFocus} onClick={() => onChange(option.value)}>
            {option.glyph}{option.label && (!option.glyph || option.showLabel) ? <span>{option.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function PanelRow({ label, children }) {
  return <div className="sk-opt-row"><span className="sk-opt-row-label" aria-hidden="true">{label}</span><div className="sk-opt-row-body">{children}</div></div>;
}

export function OptionsPanel({ label, className = "", children }) {
  return <div className={`sk-opt-panel ${className}`} role="dialog" aria-label={label}>{children}</div>;
}

/** The button that opens a panel. On narrow screens every group of the bar is one of these, with its name underneath. */
export function PanelButton({ label, name, open, onClick, stacked = false, className = "", children, ...rest }) {
  return (
    <button type="button" className={`sk-opt-open${stacked ? " is-stacked" : ""}${open ? " is-open" : ""} ${className}`} aria-label={name || label} title={name || label}
      aria-haspopup="dialog" aria-expanded={open} onMouseDown={keepFocus} onClick={onClick} {...rest}>
      <span className="sk-opt-open-glyph">{children}</span><span>{label}</span>
    </button>
  );
}

export const ColorDot = ({ color }) => <span className="sk-opt-dot" style={{ "--sw": color }} aria-hidden="true" />;

const LAYER_MOVES = [
  { value: "back", label: "Bottom", name: "Bottom: send to back" },
  { value: "backward", label: "Down", name: "Down: send backward" },
  { value: "forward", label: "Up", name: "Up: bring forward" },
  { value: "front", label: "Top", name: "Top: bring to front" },
];
export const LayerRow = ({ onMove }) => <PanelRow label="Layer"><Choices label="Layer order" options={LAYER_MOVES} onChange={onMove} /></PanelRow>;

/** A slider that never takes the focus from the text editor when dragged; the arrow keys work once it has the focus. */
export function OpacityRow({ value, onChange }) {
  const ref = useRef(null);
  const clamp = (next) => Math.round(Math.min(100, Math.max(0, next)));
  const at = (event) => {
    const box = ref.current.getBoundingClientRect();
    const next = clamp(((event.clientX - box.left) / box.width) * 100);
    if (next !== value) onChange(next);
  };
  return (
    <PanelRow label="Opacity">
      <div className="sk-opt-slider" ref={ref} role="slider" tabIndex={0} aria-label="Opacity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${value}%`}
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); at(event); }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) at(event); }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          const next = { ArrowRight: value + step, ArrowUp: value + step, ArrowLeft: value - step, ArrowDown: value - step, Home: 0, End: 100 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          onChange(clamp(next));
        }}>
        <span className="sk-opt-slider-fill" style={{ width: `${value}%` }} /><span className="sk-opt-slider-knob" style={{ left: `${value}%` }} />
      </div>
      <span className="sk-opt-value">{value}%</span>
    </PanelRow>
  );
}
