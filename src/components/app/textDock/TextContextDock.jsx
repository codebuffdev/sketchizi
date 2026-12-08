import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { applyDarkModeFilter } from "@excalidraw/common";
import { TEXT_CASES, transformCase } from "../../../features/canvas/textFormatting.js";
import {
  charsFor, clearInline, elementWithBadge, elementWithChars, flagState, getBadge, normalizeColor, setColor, textOf, toggleFlag,
} from "../../../features/canvas/richText/charModel.js";
import { editorBridge, notifyRichChanged, selectionStore } from "../../../features/canvas/richText/editorStore.js";
import {
  DOCK_FONTS, DOCK_LINE_HEIGHTS, LIST_TYPES, TYPOGRAPHY_PRESETS, activePreset, applyDockFont, applyListType, applyListTypeToText,
  applyTypographyPreset, dockFontOf, listTypeOf, nearestDockLineHeight, toggleBadgeFill,
} from "../../../features/canvas/richText/textDockModel.js";
import { wrapTextToWidth } from "../../../features/canvas/richText/wrapText.js";
import { measureFor } from "../../../features/canvas/richText/paint.js";
import { measureTextBlock } from "../../../features/canvas/containerAutoExpand/textMeasure.js";
import SpectrumPicker from "./SpectrumPicker.jsx";

// Nine curated presets: ink + slate neutrals, warm and cool accents, emerald, and white for dark canvases.
export const PRESET_COLORS = Object.freeze([
  ["#1e1e1e", "Ink"], ["#64748b", "Slate"], ["#e05252", "Rose"], ["#d9820b", "Amber"], ["#10b981", "Emerald"],
  ["#0d9488", "Teal"], ["#0ea5e9", "Sky"], ["#2b79c2", "Blue"], ["#ffffff", "White"],
]);
const ALIGNS = [["left", "Align left", "M4 6h16M4 10h10M4 14h16M4 18h10"], ["center", "Align center", "M4 6h16M7 10h10M4 14h16M7 18h10"], ["right", "Align right", "M4 6h16M10 10h10M4 14h16M10 18h10"]];

const keep = (event) => { if (!(event.target instanceof Element && event.target.closest("input, textarea, select"))) event.preventDefault(); };
const shown = (color, theme) => { if (theme !== "dark") return color; try { return applyDarkModeFilter(color); } catch { return color; } };

const Icon = ({ d, size = 16, children, fill = "none" }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill={fill} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children || <path d={d} />}</svg>
);
const Hair = () => <span className="sk-td-hair" aria-hidden="true" />;
const Caret = () => <svg className="sk-td-caret" viewBox="0 0 10 6" width="8" height="5" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Pop({ open, anchor, label, className = "", children }) {
  if (!open || !anchor) return null;
  return createPortal(
    <div className={`sk-td-pop ${className}`} role="dialog" aria-label={label} style={{ left: anchor.left, bottom: anchor.bottom }} onMouseDown={keep}>{children}</div>,
    document.querySelector(".app") || document.body,
  );
}

function Btn({ pressed, label, title, disabled, onClick, className = "", children }) {
  return (
    <button type="button" className={`sk-td-btn ${pressed ? "is-on" : ""} ${className}`} aria-pressed={pressed} aria-label={label} title={title || label}
      disabled={disabled} onMouseDown={keep} onClick={onClick}>{children}</button>
  );
}

function Row({ on, onClick, disabled, children }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={Boolean(on)} className={`sk-td-row ${on ? "is-on" : ""}`} disabled={disabled} onMouseDown={keep} onClick={onClick}>{children}</button>
  );
}

function Slider({ value, onChange }) {
  const ref = useRef(null);
  const at = (event) => { const box = ref.current.getBoundingClientRect(); onChange(Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * 100)); };
  return (
    <div className="sk-td-slider" ref={ref} role="slider" aria-label="Opacity" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
      onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); at(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) at(event); }}
      onPointerUp={(event) => event.currentTarget.releasePointerCapture?.(event.pointerId)}>
      <span className="sk-td-slider-fill" style={{ width: `${value}%` }} /><span className="sk-td-slider-knob" style={{ left: `${value}%` }} />
    </div>
  );
}

// Escape closes an open dock popover. Registered once at import time (window capture), ahead of the app and editor
// listeners that otherwise swallow Escape while a text box is being edited and left the popover stuck open.
let escapeCloser = null;
if (typeof window !== "undefined" && !window.__skTextDockEscape) {
  window.__skTextDockEscape = true;
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !escapeCloser) return;
    event.preventDefault(); event.stopImmediatePropagation(); escapeCloser();
  }, true);
}

const MIN_SIZE = 4;
const MAX_SIZE = 400;

/** Editable px readout: type any size, Enter / blur applies, Esc reverts, ↑ ↓ nudge (Shift = 4). */
function SizeInput({ value, onCommit }) {
  const [draft, setDraftState] = useState(null);
  // The ref is the synchronous truth: Esc / Enter hand focus back to the editor, which blurs this field in the same
  // tick, before React has re-rendered, and that blur must see the draft as already settled.
  const draftRef = useRef(null);
  const setDraft = (next) => { draftRef.current = next; setDraftState(next); };
  const shownValue = draft ?? String(Math.round(value));
  const give = () => editorBridge.session?.refocus();
  const settle = () => {
    const raw = draftRef.current;
    setDraft(null);
    if (raw === null) return;
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n > 0) onCommit(Math.max(MIN_SIZE, Math.min(MAX_SIZE, n)));
  };
  return (
    <span className="sk-td-size">
      <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label="Font size in pixels" title="Type a size (4–400)" value={shownValue} maxLength={3}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 3))}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") { event.preventDefault(); settle(); give(); }
          else if (event.key === "Escape") { event.preventDefault(); setDraft(null); give(); }
          else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const delta = (event.shiftKey ? 4 : 1) * (event.key === "ArrowUp" ? 1 : -1);
            const next = Math.max(MIN_SIZE, Math.min(MAX_SIZE, (Number(draftRef.current ?? Math.round(value)) || Math.round(value)) + delta));
            setDraft(String(next)); onCommit(next);
          }
        }}
        onBlur={(event) => {
          settle();
          const next = event.relatedTarget;
          // Clicking the canvas / elsewhere while editing: leave edit mode like a normal blur (focus handed back is not "elsewhere").
          if (editorBridge.session && !(next instanceof Element && next.closest(".sk-td, .sk-td-pop, .sketchizi-rich-editor"))) editorBridge.session.commit();
        }} />
      <small>px</small>
    </span>
  );
}

function useHoldRepeat(stepNow) {
  const stepRef = useRef(stepNow);
  stepRef.current = stepNow; // held +/- keeps stepping from the latest size, not the one captured on pointer-down
  const step = (delta) => stepRef.current(delta);
  const timers = useRef({});
  const stop = () => { clearTimeout(timers.current.start); clearInterval(timers.current.repeat); };
  useEffect(() => stop, []);
  return {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const delta = event.shiftKey ? 4 : 1;
      step(delta);
      timers.current.start = setTimeout(() => { timers.current.repeat = setInterval(() => step(delta), 55); }, 380);
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
  };
}

export default function TextContextDock({
  apiRef, theme, hasTextTarget, textElement, strokeColor, opacity, fontSize, textAlign,
  update: updateProp, updateTextFormat: updateTextFormatProp, mapTextTargets: mapTextTargetsProp, moveLayers, layerDisabled, resetTextFormatting,
  recentCustomColors = [], onCommitColor, onEndColorSession, canConvertToMarkdown, convertToMarkdownBox, rememberStyle,
}) {
  const sel = useSyncExternalStore(selectionStore.subscribe, selectionStore.get, selectionStore.get);
  const session = sel.editing ? editorBridge.session : null;
  const rangeMode = Boolean(session && sel.start !== sel.end);
  const [openId, setOpenId] = useState(null);
  const [anchor, setAnchor] = useState(null);
  const [colorTarget, setColorTarget] = useState("text");
  const triggerRefs = useRef({});

  // The parent only re-renders on its own schedule after a style change, so the dock re-reads the scene itself:
  // every action below forces a render (now and after the next frame) and the readouts come from the live node.
  const [, rerender] = useReducer((n) => n + 1, 0);
  const refresh = useCallback(() => { rerender(); requestAnimationFrame(() => rerender()); }, []);
  const update = (patch) => { updateProp(patch); refresh(); };
  const updateTextFormat = (...args) => { updateTextFormatProp(...args); refresh(); };
  const mapTextTargets = (...args) => { const handled = mapTextTargetsProp(...args); refresh(); return handled; };

  // Always read the node from the scene: runs and badge change without the parent re-rendering.
  const live = (() => {
    const id = textElement?.id;
    if (!id) return textElement || null;
    const found = apiRef?.current?.getSceneElementsIncludingDeleted?.().find((element) => element.id === id);
    return found || textElement;
  })();
  const liveSize = Number(live?.fontSize) > 0 ? Number(live.fontSize) : fontSize;
  const liveOpacity = Number.isFinite(Number(live?.opacity)) && live ? Number(live.opacity) : opacity;
  const liveAlign = live?.textAlign || textAlign;
  const base = normalizeColor(live?.strokeColor || strokeColor) || "#1e1e1e";
  const badge = live ? getBadge(live) : null;
  const text = live ? textOf(live) : "";
  const chars = live ? (session ? session.getChars() : charsFor(live)) : [];
  const strikeAll = session ? session.flagState("strike") === "all" : live ? flagState(chars, 0, text.length, "strike") === "all" && text.length > 0 : false;
  const activeColor = (rangeMode ? session.colorState(base) : base) || null;
  const preset = live ? activePreset(live) : null;
  const font = live ? dockFontOf(live) : null;
  const lineHeight = nearestDockLineHeight(live?.lineHeight);
  const listType = listTypeOf(text);
  const target = hasTextTarget && Boolean(live);

  /* ---------------- popovers */

  const close = useCallback(() => { setOpenId(null); onEndColorSession?.(); }, [onEndColorSession]);
  const toggle = (id) => {
    if (openId === id) return close();
    const rect = triggerRefs.current[id]?.getBoundingClientRect();
    if (rect) setAnchor({ left: Math.max(8, Math.min(window.innerWidth - 8, rect.left + rect.width / 2)), bottom: window.innerHeight - rect.top + 12 });
    setOpenId(id);
  };
  useEffect(() => {
    if (!openId) return undefined;
    const onDown = (event) => { if (!event.target.closest?.(".sk-td-pop, .sk-td-trigger")) close(); };
    escapeCloser = close;
    document.addEventListener("pointerdown", onDown, true);
    return () => { document.removeEventListener("pointerdown", onDown, true); if (escapeCloser === close) escapeCloser = null; };
  }, [openId, close]);
  const trig = (id) => ({ ref: (node) => { triggerRefs.current[id] = node; }, "aria-haspopup": "dialog", "aria-expanded": openId === id, onClick: () => toggle(id) });

  /* ---------------- actions */

  const wrap = (value, element) => wrapTextToWidth(value, element.width, measureFor(element));

  // Text color. Block mode recolors the whole node (and clears per-range colors so it really is one color);
  // Range mode colors only the highlighted characters.
  const pickTextColor = (color) => {
    if (rangeMode) { session.applyColor(color); return; }
    if (session) session.applyColor(null, { whole: true });
    else if (target) mapTextTargets((element) => elementWithChars(element, setColor(charsFor(element), 0, textOf(element).length, "")));
    update({ strokeColor: color });
  };
  const pickBadge = (color) => { if (target) { mapTextTargets((element) => toggleBadgeFill(element, color)); notifyRichChanged(); } };
  const swatchClick = (event, color) => { if (event.altKey) pickBadge(color); else pickTextColor(color); };

  const toggleStrike = () => {
    if (session) { session.toggleMark("strike", { whole: !rangeMode }); return; }
    mapTextTargets((element) => {
      const length = textOf(element).length;
      return length ? elementWithChars(element, toggleFlag(charsFor(element), 0, length, "strike").chars) : element;
    });
  };

  const reset = () => {
    if (rangeMode) { session.clearFormatting({ whole: false }); return; }
    if (session) session.clearFormatting({ whole: true });
    resetTextFormatting();
    mapTextTargets((element) => {
      const cleared = elementWithBadge(element, null);
      const length = textOf(cleared).length;
      const next = session || !length ? cleared : elementWithChars(cleared, clearInline(charsFor(cleared), 0, length));
      const data = { ...(next.customData || {}) };
      delete data.fontWeight; delete data.markdownHeading;
      return { ...next, customData: Object.keys(data).length ? data : undefined };
    });
    notifyRichChanged();
  };

  const setPreset = (id) => {
    const found = TYPOGRAPHY_PRESETS.find((item) => item.id === id);
    if (!found) return;
    if (!mapTextTargets((element) => applyTypographyPreset(element, id, { measure: measureTextBlock }))) {
      update({ fontSize: found.fontSize, ...(found.fontFamily ? { fontFamily: found.fontFamily } : {}) });
    }
    notifyRichChanged();
  };
  const setFont = (id) => {
    const found = DOCK_FONTS.find((item) => item.id === id);
    if (!found) return;
    if (!mapTextTargets((element) => applyDockFont(element, id, { measure: measureTextBlock }))) update({ fontFamily: found.fontFamily });
    else rememberStyle?.({ fontFamily: found.fontFamily }, ["text"]);
  };

  const setListType = (type) => {
    if (session) {
      const { start, end } = session.getRange();
      const result = rangeMode ? applyListTypeToText(session.getText(), session.getChars(), type, start, end) : applyListTypeToText(session.getText(), session.getChars(), type);
      if (result) session.replaceModel(result.text, result.chars);
      return;
    }
    mapTextTargets((element) => applyListType(element, type, { measure: measureTextBlock, wrap }));
  };

  const setCase = (mode) => {
    if (session) {
      const value = transformCase(session.getText(), mode);
      session.replaceModel(value, value.length === session.getText().length ? session.getChars() : new Array(value.length).fill({}));
      return;
    }
    mapTextTargets((element) => {
      const original = textOf(element);
      const next = transformCase(original, mode);
      if (next === original) return element;
      const sameLength = next.length === original.length;
      const grown = { ...element, text: transformCase(element.text, mode), originalText: next };
      return sameLength ? grown : elementWithChars(grown, new Array(next.length).fill({}), next);
    });
  };

  const stepSize = (delta, sign) => update({ fontSize: Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(liveSize) + sign * delta)) });
  const dec = useHoldRepeat((delta) => stepSize(delta, -1));
  const inc = useHoldRepeat((delta) => stepSize(delta, 1));

  const spectrumValue = colorTarget === "badge" ? (badge?.color || "#34d399") : (activeColor || base);
  const onSpectrum = (color) => (colorTarget === "badge" ? (target && mapTextTargets((element) => elementWithBadge(element, color))) : pickTextColor(color));
  const spectrumActive = !PRESET_COLORS.some(([c]) => c === activeColor) && !rangeMode;


  return (
    <div className="sk-td" data-mode={rangeMode ? "range" : "block"}>
      {rangeMode && <span className="sk-td-selection" role="status"><i aria-hidden="true" />Selection</span>}

      {/* 1. color swatches */}
      <div className="sk-td-swatches" role="group" aria-label="Text color">
        {PRESET_COLORS.map(([color, name]) => {
          const isText = normalizeColor(activeColor) === color;
          const isBadge = badge?.color === color;
          return (
            <button key={color} type="button" className={`sk-td-swatch${isText ? " is-on" : ""}${isBadge ? " is-badge" : ""}${color === "#ffffff" ? " is-white" : ""}`}
              style={{ "--sw": shown(color, theme) }} aria-label={`${name} text color`} aria-pressed={isText}
              title={`${name} · Alt+click for badge fill${rangeMode ? " · applies to the selection" : ""}`} onMouseDown={keep} onClick={(event) => swatchClick(event, color)} />
          );
        })}
        <button type="button" className={`sk-td-swatch sk-td-spectrum-btn sk-td-trigger${openId === "color" ? " is-open" : ""}${spectrumActive ? " is-on" : ""}`}
          aria-label="Custom color" title="Spectrum · Text | Badge fill" onMouseDown={keep} {...trig("color")} />
      </div>
      <Pop open={openId === "color"} anchor={anchor} label="Custom color" className="sk-td-pop-color">
        <div className="sk-td-seg" role="radiogroup" aria-label="Color target">
          <button type="button" role="radio" aria-checked={colorTarget === "text"} className={colorTarget === "text" ? "is-on" : ""} onMouseDown={keep} onClick={() => setColorTarget("text")}>Text</button>
          <button type="button" role="radio" aria-checked={colorTarget === "badge"} className={colorTarget === "badge" ? "is-on" : ""} onMouseDown={keep} onClick={() => setColorTarget("badge")} disabled={!target}>Badge Fill</button>
        </div>
        <SpectrumPicker value={spectrumValue} onChange={onSpectrum} onCommit={(color) => onCommitColor?.(color)} recent={recentCustomColors} />
        {badge && <button type="button" className="sk-td-link" onMouseDown={keep} onClick={() => { mapTextTargets((element) => elementWithBadge(element, null)); notifyRichChanged(); }}>Remove badge fill</button>}
      </Pop>

      <Hair />

      {/* 2. typography */}
      <button type="button" className={`sk-td-type sk-td-trigger${openId === "type" ? " is-open" : ""}`} aria-label="Typography" title="Typography" onMouseDown={keep} {...trig("type")}>
        <span className="sk-td-aa">Aa</span><Caret />
      </button>
      <Pop open={openId === "type"} anchor={anchor} label="Typography" className="sk-td-pop-type">
        <div className="sk-td-pop-title">Presets</div>
        {TYPOGRAPHY_PRESETS.map((item) => (
          <Row key={item.id} on={preset?.id === item.id} onClick={() => setPreset(item.id)}>
            <span className={`sk-td-preset sk-td-preset-${item.id}`}>{item.label}</span><em>{item.fontSize}px</em>
          </Row>
        ))}
        <div className="sk-td-pop-rule" />
        <div className="sk-td-pop-title">Font</div>
        {DOCK_FONTS.map((item) => (
          <Row key={item.id} on={font?.id === item.id} onClick={() => setFont(item.id)}><span style={{ fontFamily: item.css }}>{item.label}</span></Row>
        ))}
      </Pop>

      {/* 3. size stepper */}
      <div className="sk-td-stepper" role="group" aria-label="Font size">
        <button type="button" aria-label="Decrease font size" disabled={liveSize <= MIN_SIZE} onMouseDown={keep} {...dec}>−</button>
        <SizeInput value={liveSize} onCommit={(size) => update({ fontSize: size })} />
        <button type="button" aria-label="Increase font size" disabled={liveSize >= MAX_SIZE} onMouseDown={keep} {...inc}>+</button>
      </div>

      {/* 4. inline format: strikethrough only (Bold and Code live on shortcuts and markdown) */}
      <Hair />
      <Btn pressed={strikeAll} disabled={!target} label="Strikethrough" title={`Strikethrough (${/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘⇧X" : "Ctrl+Shift+X"})${rangeMode ? " · selection only" : ""}`} onClick={toggleStrike}>
        <s className="sk-td-s">S</s>
      </Btn>
      <Hair />

      {/* 5. alignment + spacing */}
      <div className="sk-td-aligns" role="group" aria-label="Alignment">
        {ALIGNS.map(([value, label, path]) => (
          <Btn key={value} pressed={liveAlign === value} label={label} onClick={() => updateTextFormat({ textAlign: value }, { textAlign: value })}><Icon d={path} /></Btn>
        ))}
      </div>
      <button type="button" className={`sk-td-menu sk-td-trigger${openId === "para" ? " is-open" : ""}`} aria-label="Line height and lists" title="Line height & lists" onMouseDown={keep} {...trig("para")}>
        <Icon d="M4 7h16M4 12h16M4 17h10" /><Caret />
      </button>
      <Pop open={openId === "para"} anchor={anchor} label="Line height and lists" className="sk-td-pop-para">
        <div className="sk-td-pop-title">Line height</div>
        <div className="sk-td-chips">{DOCK_LINE_HEIGHTS.map((value) => (
          <button key={value} type="button" className={lineHeight === value ? "is-on" : ""} aria-pressed={lineHeight === value} onMouseDown={keep} onClick={() => updateTextFormat({ lineHeight: value })}>{value}</button>
        ))}</div>
        <div className="sk-td-pop-title">List type</div>
        <div className="sk-td-chips">{LIST_TYPES.map(([value, label]) => (
          <button key={value} type="button" className={listType === value ? "is-on" : ""} aria-pressed={listType === value} disabled={!target} onMouseDown={keep} onClick={() => setListType(value)}>{label}</button>
        ))}</div>
        <div className="sk-td-pop-rule" />
        <div className="sk-td-pop-title">Text</div>
        <div className="sk-td-chips">{TEXT_CASES.map(([value, label]) => (
          <button key={value} type="button" disabled={!target} onMouseDown={keep} onClick={() => setCase(value)}>{label}</button>
        ))}</div>
        <button type="button" className="sk-td-link" disabled={!canConvertToMarkdown} onMouseDown={keep} onClick={convertToMarkdownBox}>Convert to Markdown box</button>
      </Pop>

      <Hair />

      {/* 6. reset + layer order */}
      <Btn label={rangeMode ? "Clear formatting on selection" : "Reset formatting"} title={rangeMode ? "Clear formatting on selection" : "Reset formatting"} onClick={reset}><Icon d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" /></Btn>
      <button type="button" className={`sk-td-btn sk-td-trigger${openId === "layer" ? " is-open" : ""}`} aria-label="Layer order" title="Layer order" disabled={layerDisabled} onMouseDown={keep} {...trig("layer")}>
        <Icon><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></Icon>
      </button>
      <Pop open={openId === "layer"} anchor={anchor} label="Layer order" className="sk-td-pop-layer">
        {[["front", "Bring to front", "⇧"], ["forward", "Bring forward", "↑"], ["backward", "Send backward", "↓"], ["back", "Send to back", "⇩"]].map(([dir, label, glyph]) => (
          <button key={dir} type="button" className="sk-td-row" role="menuitem" onMouseDown={keep} onClick={() => { moveLayers(dir); close(); }}><span className="sk-td-glyph">{glyph}</span>{label}</button>
        ))}
      </Pop>

      <Hair />

      {/* 7. opacity */}
      <button type="button" className={`sk-td-opacity sk-td-trigger${openId === "opacity" ? " is-open" : ""}`} aria-label={`Opacity ${Math.round(liveOpacity)}%`} title="Opacity" onMouseDown={keep} {...trig("opacity")}>
        <Icon d="M12 3.5c-2.8 3.6-5.5 6.6-5.5 9.6a5.5 5.5 0 0 0 11 0c0-3-2.7-6-5.5-9.6Z" /><span>{Math.round(liveOpacity)}%</span>
      </button>
      <Pop open={openId === "opacity"} anchor={anchor} label="Opacity" className="sk-td-pop-opacity">
        <Slider value={Math.round(liveOpacity)} onChange={(value) => update({ opacity: value })} />
        <div className="sk-td-chips">{[25, 50, 75, 100].map((value) => (
          <button key={value} type="button" className={Math.round(liveOpacity) === value ? "is-on" : ""} onMouseDown={keep} onClick={() => update({ opacity: value })}>{value}%</button>
        ))}</div>
      </Pop>
    </div>
  );
}
