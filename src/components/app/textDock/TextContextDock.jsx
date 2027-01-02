import { useOneBar } from "../../../features/hud/useOneBar.js";
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { applyDarkModeFilter } from "@excalidraw/common";
import { alignListInBox, listInBox } from "../../../features/canvas/listInBox.js";
import { TEXT_CASES, TEXT_WRAP_MODES, transformCase } from "../../../features/canvas/textFormatting.js";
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
import { deleteSelection } from "../phone/PhoneStyleBar.jsx";
import SpectrumPicker from "./SpectrumPicker.jsx";
import { Choices, ColorButton, ColorDot, DeleteButton, ICONS, IconButton, LayerButton, LayerRow, LayerStrip, MenuButton, MoreButton, OpacityRow, OpacitySlider, OptIcon, OptionsPanel, PanelButton, PanelRow, RecentColors, Separator, keepFocus, useOptionsPanel } from "../optionsBar/optionsBarParts.jsx";

// Nine curated presets: ink + slate neutrals, warm and cool accents, emerald, and white for dark canvases.
export const PRESET_COLORS = Object.freeze([
  ["#1e1e1e", "Ink"], ["#64748b", "Slate"], ["#e05252", "Rose"], ["#d9820b", "Amber"], ["#10b981", "Emerald"],
  ["#0d9488", "Teal"], ["#0ea5e9", "Sky"], ["#2b79c2", "Blue"], ["#ffffff", "White"],
]);
const ALIGNS = [["left", "Align left", "M4 6h16M4 10h10M4 14h16M4 18h10"], ["center", "Align center", "M4 6h16M7 10h10M4 14h16M7 18h10"], ["right", "Align right", "M4 6h16M10 10h10M4 14h16M10 18h10"]];

const shown = (color, theme) => { if (theme !== "dark") return color; try { return applyDarkModeFilter(color); } catch { return color; } };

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
          if (editorBridge.session && !(next instanceof Element && next.closest(".sk-td, .sketchizi-rich-editor"))) editorBridge.session.commit();
        }} />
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
  recentCustomColors = [], onCommitColor, onEndColorSession, canConvertToMarkdown, convertToMarkdownBox, rememberStyle, compact = false, defaultFontFamily = null, textWrap = null, onTextWrap = null,
}) {
  const sel = useSyncExternalStore(selectionStore.subscribe, selectionStore.get, selectionStore.get);
  const session = sel.editing ? editorBridge.session : null;
  const rangeMode = Boolean(session && sel.start !== sel.end);
  const isPhone = !useOneBar();
  const rootRef = useRef(null);
  const { openId, toggle, close } = useOptionsPanel(rootRef, onEndColorSession);
  const [colorTarget, setColorTarget] = useState("text");
  const [mixing, setMixing] = useState(false); // the field for a colour of one's own is open in the colours
  useEffect(() => { if (openId !== "color") { setMixing(false); setColorTarget("text"); } }, [openId]);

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
  const font = dockFontOf(live || { fontFamily: defaultFontFamily });
  const lineHeight = nearestDockLineHeight(live?.lineHeight);
  const listType = listTypeOf(text);
  const target = hasTextTarget && Boolean(live);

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
      if (!result) return;
      session.replaceModel(result.text, result.chars);
      const api = apiRef?.current;
      if (type !== "none") alignListInBox(api, api?.getSceneElementsIncludingDeleted?.().find((element) => element.id === api.getAppState().editingTextElement?.id));
      notifyRichChanged();
      return;
    }
    const elements = new Map((apiRef?.current?.getSceneElements?.() || []).map((element) => [element.id, element]));
    mapTextTargets((element) => {
      const next = applyListType(element, type, { measure: measureTextBlock, wrap });
      return type !== "none" && next !== element ? listInBox(next, elements) : next;
    });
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
  const spectrumActive = !PRESET_COLORS.some(([c]) => c === activeColor) && !recentCustomColors.includes(activeColor) && !rangeMode;
  const clearBadge = () => { mapTextTargets((element) => elementWithBadge(element, null)); notifyRichChanged(); };
  const strikeKeys = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘⇧X" : "Ctrl+Shift+X";
  const resetLabel = rangeMode ? "Clear formatting on selection" : "Reset formatting";

  /* ---------------- controls: in the bar on wide screens, in small sheets on narrow ones */

  const presetSwatches = PRESET_COLORS.map(([color, name]) => {
    const isText = normalizeColor(activeColor) === color;
    return (
      <button key={color} type="button" className={`sk-opt-swatch${isText ? " is-active" : ""}${badge?.color === color ? " is-badge" : ""}`}
        aria-label={`${name} text color`} aria-pressed={isText} title={`${name} · Alt+click for badge fill${rangeMode ? " · applies to the selection" : ""}`}
        onMouseDown={keepFocus} onClick={(event) => swatchClick(event, color)}><ColorDot color={shown(color, theme)} /></button>
    );
  });
  const recents = !isPhone && <RecentColors plain={compact} colors={recentCustomColors} kind="text" activeColor={activeColor} shown={(color) => shown(color, theme)} onPick={(color, event) => swatchClick(event, color)} />;
  const swatches = compact && <div className="sk-opt-swatches" role="group" aria-label="Text color">{presetSwatches}{recents}</div>;
  const spectrum = (
    <div className="sk-td-color">
      <Choices label="Color target" value={colorTarget} onChange={setColorTarget} options={[{ value: "text", label: "Text" }, { value: "badge", label: "Badge fill", disabled: !target }]} />
      <SpectrumPicker value={spectrumValue} onChange={onSpectrum} onCommit={(color) => onCommitColor?.(color)} recent={isPhone ? recentCustomColors : []} />
      {badge && <button type="button" className="sk-opt-choice" onMouseDown={keepFocus} onClick={clearBadge}><span>Remove badge fill</span></button>}
    </div>
  );
  const opacitySlider = <OpacitySlider value={Math.round(liveOpacity)} onChange={(value) => update({ opacity: value })} />;
  // Wide screens: all of it opens from the one color circle of the bar.
  const palette = !compact && (
    <>
      <div className="sk-opt-swatches" role="group" aria-label="Text color">{presetSwatches}</div>
      <div className="sk-opt-own"><span aria-hidden="true">Your colours</span><div className="sk-opt-swatches">{recents}
        <button type="button" className={`sk-opt-swatch is-custom${spectrumActive ? " is-active" : ""}`} aria-label="Custom color" title="Custom color and badge fill" aria-expanded={mixing}
          onMouseDown={keepFocus} onClick={() => { if (mixing) onEndColorSession?.(); setMixing(!mixing); }}><span className="sk-opt-dot is-rainbow" aria-hidden="true" /></button>
      </div></div>
      {mixing && spectrum}
      <div className="sk-opt-own"><span aria-hidden="true">Opacity</span>{opacitySlider}</div>
    </>
  );
  const stepper = (
    <div className="sk-td-stepper" role="group" aria-label="Font size">
      <button type="button" aria-label="Decrease font size" title="Smaller" disabled={liveSize <= MIN_SIZE} onMouseDown={keepFocus} {...dec}><OptIcon d={ICONS.minus} size={16} /></button>
      <SizeInput value={liveSize} onCommit={(size) => update({ fontSize: size })} />
      <button type="button" aria-label="Increase font size" title="Larger" disabled={liveSize >= MAX_SIZE} onMouseDown={keepFocus} {...inc}><OptIcon d={ICONS.plus} size={16} /></button>
    </div>
  );
  const presetOptions = TYPOGRAPHY_PRESETS.map((item) => ({ value: item.id, label: item.label, title: `${item.label}: ${item.fontSize}px` }));
  const presets = <Choices label="Text presets" value={preset?.id ?? null} onChange={setPreset} options={presetOptions} />;
  const aligns = <Choices label="Alignment" value={liveAlign} onChange={(value) => updateTextFormat({ textAlign: value }, { textAlign: value })}
    options={ALIGNS.map(([value, label, d]) => ({ value, name: label, label: label.replace("Align ", ""), glyph: <OptIcon d={d} />, showLabel: compact }))} />;

  const strikeTitle = `Strikethrough (${strikeKeys})${rangeMode ? " · selection only" : ""}`;
  const fontOptions = DOCK_FONTS.map((item) => ({ value: item.id, label: item.label, style: { fontFamily: item.css } }));
  const spacingOptions = DOCK_LINE_HEIGHTS.map((value) => ({ value, label: String(value) }));
  const pairs = (list) => list.map(([value, label]) => ({ value, label }));
  const LIST_ICONS = { none: ICONS.noList, bullets: ICONS.list, checklist: ICONS.checklist };
  const CASE_GLYPHS = { upper: "AA", lower: "aa", title: "Aa" };
  const spacing = <Choices label="Line height" value={lineHeight} onChange={(value) => updateTextFormat({ lineHeight: value })} options={spacingOptions.map((option) => ({ ...option, title: `Line height ${option.label}` }))} />;

  const listChoices = <Choices label="List type" value={listType} onChange={setListType} options={LIST_TYPES.map(([value, label]) => ({ value, label: label === "None" ? "No list" : label, glyph: <OptIcon d={LIST_ICONS[value]} /> }))} />;
  const caseChoices = <Choices label="Text case" onChange={setCase} options={TEXT_CASES.map(([value, label]) => ({ value, label, glyph: <span className="sk-td-glyph">{CASE_GLYPHS[value]}</span> }))} />;

  // Wide screens: what is changed most has a button in the bar, the rest sits behind the three dots.
  const opens = (id) => ({ open: openId === id, onClick: () => toggle(id) });
  const inlineControls = !compact && (
    <>
      <MenuButton name={`Font: ${font?.label || "other"}`} className="sk-td-font is-wide" {...opens("font")}><span style={{ fontFamily: font?.css }}>{font?.label || "Font"}</span><OptIcon d={ICONS.chevron} size={14} /></MenuButton>
      <Separator />
      <MenuButton name={`Text style: ${preset?.label || "custom"}`} {...opens("style")}><OptIcon d={ICONS.heading} /></MenuButton>
      <MenuButton name={`Alignment: ${liveAlign}`} {...opens("align")}><OptIcon d={(ALIGNS.find(([value]) => value === liveAlign) || ALIGNS[0])[2]} /></MenuButton>
      {target && <MenuButton name={`List: ${listType || "none"}`} {...opens("list")}><OptIcon d={ICONS.list} /></MenuButton>}
      <Separator />
      {!layerDisabled && <LayerButton {...opens("layer")} />}
      {target && <DeleteButton onClick={() => deleteSelection(apiRef?.current)} />}
      <MoreButton {...opens("more")} />
    </>
  );
  const moreRows = !compact && (
    <>
      <PanelRow label="Line height">{spacing}</PanelRow>
      {target && <PanelRow label="Letters">{caseChoices}</PanelRow>}
      <PanelRow label="Format">
        <div className="sk-opt-choices" role="group" aria-label="Format">
          {target && <IconButton name="Strikethrough" title={strikeTitle} pressed={strikeAll} onClick={toggleStrike}><s className="sk-td-glyph">S</s></IconButton>}
          {onTextWrap && <IconButton name="Fixed width" title="Fixed width: wrap the text at the box" pressed={textWrap === "fixed"} onClick={() => onTextWrap(textWrap === "fixed" ? "auto" : "fixed")}><OptIcon d={ICONS.wrap} /></IconButton>}
          {canConvertToMarkdown && <IconButton name="Convert to Markdown box" onClick={convertToMarkdownBox}><OptIcon d={ICONS.markdown} /></IconButton>}
          <IconButton name={resetLabel} onClick={reset}><OptIcon d={ICONS.reset} /></IconButton>
        </div>
      </PanelRow>
    </>
  );

  // Narrow screens: the same options as labelled rows of the Details sheet.
  const details = compact && (
    <>
      <PanelRow label="Font"><Choices label="Font" value={font?.id ?? null} onChange={setFont} options={fontOptions} /></PanelRow>
      <PanelRow label="Spacing"><Choices label="Line height" value={lineHeight} onChange={(value) => updateTextFormat({ lineHeight: value })} options={spacingOptions} /></PanelRow>
      <PanelRow label="List"><Choices label="List type" value={listType} disabled={!target} onChange={setListType} options={pairs(LIST_TYPES)} /></PanelRow>
      <PanelRow label="Case"><Choices label="Text case" disabled={!target} onChange={setCase} options={pairs(TEXT_CASES)} /></PanelRow>
      {onTextWrap && <PanelRow label="Width"><Choices label="Text wrap" value={textWrap} onChange={onTextWrap} options={pairs(TEXT_WRAP_MODES)} /></PanelRow>}
      <PanelRow label="Format">
        <div className="sk-opt-choices" role="group" aria-label="Format">
          <button type="button" className={`sk-opt-choice${strikeAll ? " is-active" : ""}`} aria-label="Strikethrough" aria-pressed={strikeAll} disabled={!target} title={strikeTitle} onMouseDown={keepFocus} onClick={toggleStrike}><s>Strike</s></button>
          <button type="button" className="sk-opt-choice" aria-label={resetLabel} title={resetLabel} onMouseDown={keepFocus} onClick={reset}><span>Reset</span></button>
          <button type="button" className="sk-opt-choice" aria-label="Convert to Markdown box" title="Convert to Markdown box" disabled={!canConvertToMarkdown} onMouseDown={keepFocus} onClick={convertToMarkdownBox}><span>To Markdown</span></button>
        </div>
      </PanelRow>
      {!layerDisabled && <LayerRow onMove={moveLayers} />}
      <OpacityRow value={Math.round(liveOpacity)} onChange={(value) => update({ opacity: value })} />
    </>
  );
  const PANELS = {
    color: compact ? ["Custom color", <>{swatches}{spectrum}</>, "is-spectrum"] : ["Text color", palette, "is-palette"],
    size: ["Text size", <>{stepper}{presets}</>, "is-samples"],
    align: ["Alignment", aligns, compact ? "is-samples" : "is-strip"],
    more: ["More options", compact ? details : moreRows, compact ? "" : "is-rows"],
    style: ["Text style", presets, "is-strip"],
    list: ["List", listChoices, "is-strip"],
    font: ["Font", <Choices label="Font" value={font?.id ?? null} onChange={(id) => { setFont(id); close(); }} options={fontOptions} />, "is-strip is-column"],
    layer: ["Layer order", <LayerStrip onMove={moveLayers} />, "is-strip"],
  };
  const [panelLabel, panelContent, panelClass] = PANELS[openId] || [];
  const detailsButton = <PanelButton label="Details" name="More options" open={openId === "more"} stacked onClick={() => toggle("more")}><OptIcon d={ICONS.sliders} /></PanelButton>;

  return (
    <div className="sk-td" ref={rootRef} data-mode={rangeMode ? "range" : "block"}>
      {rangeMode && !openId && <span className="sk-td-selection" role="status"><i aria-hidden="true" />Selection</span>}
      {openId && panelContent && <OptionsPanel label={panelLabel} className={panelClass} anchored={!compact}>{panelContent}</OptionsPanel>}
      <div className="sk-opt-bar">
        {compact ? <>
          <PanelButton label="Color" name="Text color" open={openId === "color"} stacked onClick={() => toggle("color")}><ColorDot color={shown(activeColor || base, theme)} /></PanelButton>
          <PanelButton label="Size" name={`Text size: ${Math.round(liveSize)}px`} open={openId === "size"} stacked onClick={() => toggle("size")}><b>{Math.round(liveSize)}</b></PanelButton>
          <PanelButton label="Align" name="Alignment" open={openId === "align"} stacked onClick={() => toggle("align")}><OptIcon d={(ALIGNS.find(([value]) => value === liveAlign) || ALIGNS[0])[2]} /></PanelButton>
          {detailsButton}
        </> : <><ColorButton name="Text color" {...opens("color")} line={shown(activeColor || base, theme)} />{stepper}{inlineControls}</>}
      </div>
    </div>
  );
}
