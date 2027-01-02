import { MAX_RECENT_CUSTOM_COLORS } from "../../../features/navigation/recentCustomColors.js";
import useOnePanel from "../../../features/navigation/onePanel.js";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { closeOnEscape } from "../../../features/hud/popoverEscape.js";
import { createSteadySmoother } from "../../../features/canvas/mousePen.js";

/**
 * The pieces every options bar is built from (shapes, lines, pen and text), so they all look and behave the same:
 * one circle shows the color and opens all of them, what is changed most has a button, and the rest is behind the three dots.
 * A button that opens something shows the current choice; its small panel stands above it.
 * On narrow screens the groups are labelled buttons that open small sheets.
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
  const close = useCallback(() => setOpenId(null), []);
  useEffect(() => (openId ? () => onCloseRef.current?.() : undefined), [openId]); // also when another panel takes its place
  useOnePanel("tool-options", Boolean(openId), close);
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
  lineWidth: "M4 5.5h16M4 11h16v1.5H4zM4 17h16v3H4z",
  sharpCorners: "M5 19V5h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  trash: "M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7",
  chevron: "m8 10 4 4 4-4",
  dots: "M5.5 12h1M11.5 12h1M17.5 12h1",
  sliders: "M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  arrange: "M5 4v16M8 7h11M8 12h8M8 17h11",
  minus: "M6 12h12",
  plus: "M6 12h12M12 6v12",
  roundCorners: "M5 19v-6a8 8 0 0 1 8-8h6",
  pressure: "M4 18c6-1 9-10 16-12-4 5-9 12-16 12z",
  filled: "M5 5h14v14H5zM5 13l8-8M7 19 19 7M14 19l5-5",
  steady: "M3 9l2-3 2 4 2-4 2 3M13 9c3-5 5 4 8-1M3 17c5-6 9 5 18-2",
  layer: "m12 4 8 4.5-8 4.5-8-4.5zM4 14.5l8 4.5 8-4.5",
  restore: "M5 5v5h5M5.5 10a7.5 7.5 0 1 1-1 5",
  swap: "M6 8h13M15 4l4 4-4 4M18 16H5M9 12l-4 4 4 4",
  noList: "M5 6h14M5 12h14M5 18h9",
  checklist: "M4 5.5h4v4H4zM4 14.5h4v4H4zM12 7.5h8M12 16.5h8",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  heading: "M6 5v14M18 5v14M6 12h12",
  lineHeight: "M11 6h9M11 12h9M11 18h9M5 5v14M3 7l2-2 2 2M3 17l2 2 2-2",
  wrap: "M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5",
  reset: "M5 5h12M11 5 9 18M14 14l6 6M20 14l-6 6",
  markdown: "M3 6h18v12H3zM6.5 15V9l2.5 3 2.5-3v6M16.5 9v6M14.5 13l2 2 2-2",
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

/** With `anchored` the panel is a small strip centred above the button that opened it, kept inside the window. */
export function OptionsPanel({ label, className = "", anchored = false, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    const holder = panel?.offsetParent;
    const button = anchored && holder?.querySelector('[aria-haspopup="dialog"][aria-expanded="true"]');
    if (!button) return;
    const holderBox = holder.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const width = panel.offsetWidth;
    const left = Math.max(8, Math.min(buttonBox.left + buttonBox.width / 2 - width / 2, window.innerWidth - 8 - width));
    panel.style.left = `${Math.round(left - holderBox.left - holder.clientLeft)}px`;
  }, [anchored, label]);
  return <div ref={ref} className={`sk-opt-panel${anchored ? " is-anchored" : ""} ${className}`} role="dialog" aria-label={label}>{children}</div>;
}

/** An icon in the bar: an on / off option (`pressed` is a boolean) or a one-shot action. */
export function IconButton({ name, title, pressed, disabled = false, onClick, children }) {
  return (
    <button type="button" className={`sk-opt-choice has-glyph${pressed ? " is-active" : ""}`} aria-label={name} title={title || name} aria-pressed={pressed} disabled={disabled}
      onMouseDown={keepFocus} onClick={onClick}>{children}</button>
  );
}

/** An icon in the bar that opens an anchored strip. */
export function MenuButton({ name, open, onClick, children, className = "" }) {
  return (
    <button type="button" className={`sk-opt-choice sk-opt-menu has-glyph${open ? " is-active" : ""} ${className}`} aria-label={name} title={name} aria-haspopup="dialog" aria-expanded={open}
      onMouseDown={keepFocus} onClick={onClick}>{children}</button>
  );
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

const LAYER_ICONS = { back: "M12 5v10M8 11l4 4 4-4M6 19h12", backward: "M12 5v14M7 14l5 5 5-5", forward: "M12 19V5M7 10l5-5 5 5", front: "M12 19V9M8 13l4-4 4 4M6 5h12" };
const LAYER_MOVES = [
  { value: "back", label: "Bottom", name: "Bottom: send to back" },
  { value: "backward", label: "Down", name: "Down: send backward" },
  { value: "forward", label: "Up", name: "Up: bring forward" },
  { value: "front", label: "Top", name: "Top: bring to front" },
];
export const LayerStrip = ({ onMove }) => <Choices label="Layer order" options={LAYER_MOVES.map((move) => ({ ...move, glyph: <OptIcon d={LAYER_ICONS[move.value]} /> }))} onChange={onMove} />;
/** The one color button of a bar: a ring in the line's color around the fill, or a plain circle. */
export const ColorButton = ({ name, open, onClick, line, fill }) => (
  <button type="button" className={`sk-opt-choice sk-opt-colour has-glyph${open ? " is-active" : ""}`} aria-label={name} title={name} aria-haspopup="dialog" aria-expanded={open} onMouseDown={keepFocus} onClick={onClick}>
    {!line ? <span className="sk-opt-dot is-rainbow" aria-hidden="true" />
      : fill === undefined ? <ColorDot color={line} /> : <span className="sk-opt-dot is-ring" style={{ "--sw": line, "--fill": fill }} aria-hidden="true" />}
  </button>
);
export const LayerButton = ({ open, onClick }) => <MenuButton name="Layer order" open={open} onClick={onClick}><OptIcon d={ICONS.layer} /></MenuButton>;
export const DeleteButton = ({ onClick }) => <IconButton name="Delete" title="Delete (Del)" onClick={onClick}><OptIcon d={ICONS.trash} /></IconButton>;
export const MoreButton = ({ open, onClick }) => <MenuButton name="More style options" open={open} onClick={onClick}><OptIcon d={ICONS.dots} /></MenuButton>;
export const LayerRow = ({ onMove }) => <PanelRow label="Layer"><Choices label="Layer order" options={LAYER_MOVES} onChange={onMove} /></PanelRow>;

/** A slider that never takes the focus from the text editor when dragged; the arrow keys work once it has the focus. */
function PercentSlider({ name, value, onChange, children }) {
  const ref = useRef(null);
  const clamp = (next) => Math.round(Math.min(100, Math.max(0, next)));
  const at = (event) => {
    const box = ref.current.getBoundingClientRect();
    const next = clamp(((event.clientX - box.left) / box.width) * 100);
    if (next !== value) onChange(next);
  };
  return (
    <div className="sk-opt-opacity" title={name}>
      {children}
      <div className="sk-opt-slider" ref={ref} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${value}%`}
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
    </div>
  );
}
export const OpacitySlider = (props) => <PercentSlider name="Opacity" {...props} />;
/** Half of the circle is always solid, the other half as strong as the opacity. */
const OpacityIcon = ({ value }) => (
  <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
    <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" opacity={value / 100 * 0.55} />
    <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);
export const OpacityButton = ({ value, open, onClick }) => <MenuButton name={`Opacity: ${value}%`} open={open} onClick={onClick}><OpacityIcon value={value} /></MenuButton>;
export const OpacityRow = (props) => <PanelRow label="Opacity"><OpacitySlider {...props} /></PanelRow>;

/** A shaky line as the Mouse Pen would draw it at this strength: the real steadying, at real size. */
function SteadySample({ value }) {
  const smoother = createSteadySmoother(value);
  for (let x = 0; x <= 104; x += 2) smoother.push({ x: x + 4, y: 15 + 7 * Math.sin(x / 17) + 2.6 * Math.sin(x / 2.6) + 2.4 * Math.sin(x / 5.3), pressure: 0.5 });
  return <svg width="112" height="30" viewBox="0 0 112 30" aria-hidden="true"><polyline points={smoother.points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export const SteadinessSlider = ({ value, onChange }) => <PercentSlider name="Steadiness" value={value} onChange={onChange}><SteadySample value={value} /></PercentSlider>;

/** The colour picker of the system. `onEnd`: it closed. */
export function ColorInput({ label, value, onChange, onEnd }) {
  const ref = useRef(null);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  useEffect(() => { // React's onChange is the `input` event: every shade on the way
    const input = ref.current, end = () => endRef.current?.();
    input.addEventListener("change", end);
    return () => input.removeEventListener("change", end);
  }, []);
  return <input ref={ref} type="color" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} onPointerDown={onEnd} onBlur={onEnd} />;
}

/** The colours picked last. `shown`: the colour as it looks here. `plain`: only the colours, without a group around them. */
export function RecentColors({ colors, kind, activeColor, shown = (color) => color, onPick, plain = false }) {
  const spot = (color, index) => {
    if (!color) return null;
    const active = String(activeColor || "").toLowerCase() === color;
    return (
      <button key={color} type="button" className={`sk-opt-swatch${plain ? "" : " is-recent"}${active ? " is-active" : ""}`}
        aria-label={`Recent custom ${kind} color ${color}`} aria-pressed={active} title={`Recent colour ${color.toUpperCase()}`} onMouseDown={keepFocus} onClick={(event) => onPick(color, event)}>
        <span className="sk-opt-dot" style={{ "--sw": shown(color) }} aria-hidden="true" />
      </button>
    );
  };
  const spots = Array.from({ length: MAX_RECENT_CUSTOM_COLORS }, (_, index) => spot(colors[index], index));
  return plain ? spots : <div className="sk-opt-recent" role="group" aria-label="Recent colours">{spots}</div>;
}
