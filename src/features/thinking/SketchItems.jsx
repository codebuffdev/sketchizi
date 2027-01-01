import { memo, useEffect, useLayoutEffect, useRef } from "react";
import {
  HIGHLIGHTER_COLORS, INK_COLORS, INK_COLORS_LIGHT, INK_WIDTHS, STICKY_COLORS, STICKY_COLOR_IDS, TEXT_FONTS, TEXT_SIZES, strokePath,
} from "./sketchLayer.js";

// Pen colours are stored as the dark-theme hex; the first ("ink") colour and its siblings swap to their light-theme
// partner at render time so a drawing stays readable after the theme changes.
export function displayInkColor(color, isDark) {
  if (isDark) {
    const i = INK_COLORS_LIGHT.indexOf(color);
    return i >= 0 ? INK_COLORS[i] : color;
  }
  const i = INK_COLORS.indexOf(color);
  return i >= 0 ? INK_COLORS_LIGHT[i] : color;
}

// ---------------------------------------------------------------------------------------------------------------------
// Ink

const Stroke = memo(function Stroke({ stroke, selected, interactive, isDark, onPointerDown }) {
  const d = strokePath(stroke.points);
  const color = stroke.kind === "highlighter" ? stroke.color : displayInkColor(stroke.color, isDark);
  return (
    <g className={`tb-ink-stroke is-${stroke.kind}${selected ? " is-selected" : ""}`} data-ink={stroke.id}>
      {selected && <path className="tb-ink-halo" d={d} strokeWidth={stroke.width + 8} />}
      <path className="tb-ink-line" d={d} stroke={color} strokeWidth={stroke.width} />
      {interactive && (
        <path className="tb-ink-hit" d={d} strokeWidth={Math.max(stroke.width, 14)} onPointerDown={(event) => onPointerDown(event, stroke.id)} />
      )}
    </g>
  );
});

/** One SVG per brush: highlighter strokes sit under text and cards (like real highlighter ink), pen strokes on top. */
export const InkLayer = memo(function InkLayer({ kind, strokes, live, selectedIds, interactive, isDark, onStrokePointerDown }) {
  const selected = new Set(selectedIds);
  const own = strokes.filter((stroke) => stroke.kind === kind);
  if (live && live.kind !== kind) live = null; // eslint-disable-line no-param-reassign
  if (!own.length && !live) return null;
  return (
    <svg className={`tb-ink is-${kind}-layer${interactive ? " is-interactive" : ""}`} width="1" height="1" aria-hidden="true">
      {own.map((stroke) => (
        <Stroke key={stroke.id} stroke={stroke} selected={selected.has(stroke.id)} interactive={interactive} isDark={isDark} onPointerDown={onStrokePointerDown} />
      ))}
      {live && live.points.length > 0 && (
        <path
          className={`tb-ink-line is-live is-${live.kind}`}
          d={strokePath(live.points)}
          stroke={live.kind === "highlighter" ? live.color : displayInkColor(live.color, isDark)}
          strokeWidth={live.width}
        />
      )}
    </svg>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Floating text and sticky notes

export const SketchText = memo(function SketchText({ item, selected, editing, interactive, actions }) {
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node || typeof ResizeObserver === "undefined") return undefined;
    const report = () => actions.measureText(item.id, node.offsetWidth, node.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [item.id, actions]);

  // Browsers fire no blur when a focused textarea is removed (Tab to the next sticky, Escape on the board, undo), so
  // the edit is also closed on unmount; otherwise the open edit gesture would swallow every later undo step.
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!editing || !inputRef.current) return undefined;
    const node = inputRef.current;
    node.focus({ preventScroll: true });
    node.setSelectionRange(node.value.length, node.value.length);
    return () => {
      if (focusedRef.current) { focusedRef.current = false; actions.endTextEdit(item.id); }
    };
  }, [editing, item.id, actions]);

  // Auto-grow the textarea to its content so the item's measured box (and box select) always match what is shown.
  useLayoutEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${node.scrollHeight}px`;
  }, [editing, item.text, item.size]);

  const isSticky = item.style === "sticky";
  const style = {
    left: item.x, top: item.y,
    ...(isSticky ? { width: item.width, minHeight: item.width, "--sticky": STICKY_COLORS[item.color] } : { fontSize: TEXT_SIZES[item.size] }),
    ...(!isSticky && item.color ? { color: item.color } : {}),
  };
  return (
    <div
      ref={rootRef}
      className={`tb-sketch-text is-${item.style} is-size-${item.size} is-font-${item.font}${selected ? " is-selected" : ""}${editing ? " is-editing" : ""}${interactive ? "" : " is-inert"}`}
      data-tbtext={item.id}
      style={style}
      onPointerDown={(event) => { if (!editing) actions.textPointerDown(event, item.id); }}
      onDoubleClick={(event) => { event.stopPropagation(); actions.editText(item.id); }}
    >
      {editing ? (
        <textarea
          ref={inputRef}
          className="tb-sketch-input"
          data-nodrag=""
          value={item.text}
          rows={1}
          spellCheck
          placeholder={isSticky ? "Idea…" : "Type…"}
          aria-label={isSticky ? "Sticky note text" : "Text"}
          onChange={(event) => actions.patchText(item.id, { text: event.target.value })}
          onFocus={() => { if (!focusedRef.current) { focusedRef.current = true; actions.beginEdit(); } }}
          onBlur={() => { if (focusedRef.current) { focusedRef.current = false; actions.endTextEdit(item.id); } }}
          onKeyDown={(event) => {
            if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key === "Enter")) {
              event.preventDefault(); event.stopPropagation(); event.currentTarget.blur();
            } else if (isSticky && event.key === "Tab") {
              // Rapid-fire brainstorming: Tab drops the next sticky beside this one (Shift+Tab: below).
              event.preventDefault(); event.stopPropagation(); actions.nextSticky(item.id, event.shiftKey ? "below" : "right");
            }
          }}
        />
      ) : (
        <div className={`tb-sketch-body${item.text ? "" : " is-empty"}`}>{item.text || (isSticky ? "Idea…" : "")}</div>
      )}
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Option bar that floats above the dock while a sketch tool is active

const Swatch = ({ color, on, label, onClick, round = true }) => (
  <button type="button" className={`tb-swatch${on ? " is-on" : ""}${round ? "" : " is-square"}`} style={{ "--sw": color }} aria-pressed={on} aria-label={label} title={label} onClick={onClick} />
);

const FontSeg = ({ value, onChange }) => (
  <div className="tb-seg" role="group" aria-label="Font">
    {Object.entries(TEXT_FONTS).map(([id, label]) => (
      <button key={id} type="button" className={`tb-font-opt is-font-${id}${value === id ? " is-on" : ""}`} aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>
    ))}
  </div>
);

const BrushSeg = ({ tool, onPick }) => (
  <div className="tb-seg" role="group" aria-label="Draw with">
    {[["pen", "Pen"], ["highlighter", "Highlighter"], ["eraser", "Eraser"]].map(([id, label]) => (
      <button key={id} type="button" className={tool === id ? "is-on" : ""} aria-pressed={tool === id} onClick={() => onPick(id)}>{label}</button>
    ))}
  </div>
);

export function SketchOptionsBar({ tool, isDark, ink, onInk, stickyColor, onStickyColor, textSize, onTextSize, textFont, onTextFont }) {
  if (tool === "pen" || tool === "highlighter") {
    const kind = tool;
    const palette = kind === "highlighter" ? HIGHLIGHTER_COLORS : INK_COLORS;
    const current = ink[kind];
    return (
      <div className="tb-sketch-options" role="toolbar" aria-label={kind === "pen" ? "Pen options" : "Highlighter options"} onPointerDown={(event) => event.stopPropagation()}>
        <BrushSeg tool={kind} onPick={(id) => onInk("tool", id)} />
        <span className="tb-dock-sep" aria-hidden="true" />
        {palette.map((color) => (
          <Swatch key={color} color={kind === "pen" ? displayInkColor(color, isDark) : color} on={current.color === color} label={`Colour ${color}`} onClick={() => onInk(kind, { color })} />
        ))}
        <span className="tb-dock-sep" aria-hidden="true" />
        {INK_WIDTHS[kind].map((width, i) => (
          <button key={width} type="button" className={`tb-width${current.width === width ? " is-on" : ""}`} aria-pressed={current.width === width}
            aria-label={["Thin", "Medium", "Thick"][i]} title={["Thin", "Medium", "Thick"][i]} onClick={() => onInk(kind, { width })}>
            <i style={{ height: Math.max(2, Math.min(14, width / (kind === "highlighter" ? 2.3 : 1))) }} />
          </button>
        ))}
      </div>
    );
  }
  if (tool === "sticky") {
    return (
      <div className="tb-sketch-options" role="toolbar" aria-label="Sticky note colour" onPointerDown={(event) => event.stopPropagation()}>
        {STICKY_COLOR_IDS.map((id) => <Swatch key={id} round={false} color={STICKY_COLORS[id]} on={stickyColor === id} label={`${id} sticky`} onClick={() => onStickyColor(id)} />)}
        <span className="tb-sketch-tip">Click to place · Tab inside a sticky adds the next one</span>
      </div>
    );
  }
  if (tool === "text") {
    return (
      <div className="tb-sketch-options" role="toolbar" aria-label="Text size" onPointerDown={(event) => event.stopPropagation()}>
        <div className="tb-seg" role="group" aria-label="Size">
          {[["s", "Small"], ["m", "Medium"], ["l", "Heading"]].map(([id, label]) => (
            <button key={id} type="button" className={textSize === id ? "is-on" : ""} aria-pressed={textSize === id} onClick={() => onTextSize(id)}>{label}</button>
          ))}
        </div>
        <FontSeg value={textFont} onChange={onTextFont} />
        <span className="tb-sketch-tip">Click anywhere to write</span>
      </div>
    );
  }
  if (tool === "eraser") {
    return (
      <div className="tb-sketch-options" role="toolbar" aria-label="Eraser" onPointerDown={(event) => event.stopPropagation()}>
        <BrushSeg tool="eraser" onPick={(id) => onInk("tool", id)} />
        <span className="tb-sketch-tip">Drag across a line to erase it</span>
      </div>
    );
  }
  return null;
}

/** Small action bar above a single selected text or sticky. */
export function SketchTextToolbar({ item, pos, onColor, onSize, onFont, onMakeCard, onDelete, icons, Icon }) {
  const isSticky = item.style === "sticky";
  return (
    <div className="tb-toolbar" style={{ left: pos.x, top: pos.y }} role="toolbar" aria-label={isSticky ? "Sticky actions" : "Text actions"} onPointerDown={(event) => event.stopPropagation()}>
      {isSticky
        ? STICKY_COLOR_IDS.map((id) => <Swatch key={id} round={false} color={STICKY_COLORS[id]} on={item.color === id} label={`${id} sticky`} onClick={() => onColor(id)} />)
        : (
          <div className="tb-seg" role="group" aria-label="Size">
            {[["s", "S"], ["m", "M"], ["l", "H"]].map(([id, label]) => (
              <button key={id} type="button" className={item.size === id ? "is-on" : ""} aria-pressed={item.size === id} title={{ s: "Small", m: "Medium", l: "Heading" }[id]} onClick={() => onSize(id)}>{label}</button>
            ))}
          </div>
        )}
      <FontSeg value={item.font} onChange={onFont} />
      <span className="tb-dock-sep" aria-hidden="true" />
      <button type="button" className="tb-tool-btn" title="Turn into a card (keeps the text; first line becomes the title)" onClick={onMakeCard}><Icon size={14}>{icons.card}</Icon><span className="dock-word">Make card</span></button>
      <button type="button" className="tb-tool-btn is-danger" aria-label="Delete" title="Delete (Del)" onClick={onDelete}><Icon size={14}>{icons.trash}</Icon></button>
    </div>
  );
}
