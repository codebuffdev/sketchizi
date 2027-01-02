import { isDialogOpen } from "../../features/hud/openDialog.js";
import { applyStylePatch, getGridFill, stripGridKeys } from "../../features/canvas/gridFill.js";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import usePresence from "../../features/hud/usePresence.js";
import { CaptureUpdateAction, FONT_FAMILY } from "@excalidraw/excalidraw";
import { strokeWidthAppStatePatch } from "../../features/canvas/strokeWidthKey.js";
import { freeDrawDisplayWidth } from "../../features/canvas/freeDrawStrokeWidth.js";
import { NOTE_COLORS, isPaperNote } from "../../features/canvas/note/noteModel.js";
import { changeNotes } from "../../features/canvas/note/noteScene.js";
import { PRESET_SHAPE_TYPE, styleElementType, styleToolTypeOf } from "../../features/canvas/presetShapes.js";
import { STAMP_COLORS, stampColorPatch, stampFillOf, stampKindOf, stampKindOfTool } from "../../features/canvas/stamps.js";
import { getStampColors, setStampColor, subscribeStampColors } from "../../features/canvas/stampColors.js";
import { normalizeToolKey } from "../../features/canvas/toolStylePresets.js";
import { TEXT_FORMAT_DEFAULTS, applyTextFormat, applyTextWrap, canChangeTextWrap, normalizeTextAlign, textWrapModeOf } from "../../features/canvas/textFormatting.js";
import { convertTextToMarkdownBox } from "../../features/canvas/markdownBox/markdownBoxScene.js";
import { measureTextBlock, wrapForContainer } from "../../features/canvas/containerAutoExpand/textMeasure.js";
import { normalizeArrowheadPatch, swapArrowheadsPatch, toUiArrowhead } from "../../features/canvas/arrowheads.js";
import { isDashboardOpen } from "../../features/workspace/dashboardOpenState.js";
import { applyDarkModeFilter } from "@excalidraw/common";
import { isHexColor } from "../../features/navigation/recentCustomColors.js";
import { useRecentCustomColors } from "../../features/navigation/useRecentCustomColors.js";
import { applyLineGeometryStyle, getLineGeometryStyle } from "../../features/canvas/lineGeometryStyle.js";
import { arrangeScene } from "../../features/canvas/arrangeScene.js";
import { commitStyleScene } from "../../features/canvas/styleOnlyUpdate.js";
import { useIconAppearance } from "../../features/icon-library/styling/useIconAppearance.js";
import { deriveIconDockState } from "../../features/icon-library/styling/iconDockState.js";
import { iconNamesOf } from "../../features/icon-library/iconFile.js";
import { ICON_RESTORE_PATCH, ICON_WIDTHS, iconColorPatch, iconWidthPatch } from "../../features/icon-library/styling/iconBarModel.js";
import TextContextDock from "./textDock/TextContextDock.jsx";
import { registerHostFonts } from "../../features/canvas/richText/hostFonts.js";
import { inertAttr } from "../../utils/inertAttribute.js";
import PhoneStyleBar, { deleteSelection } from "./phone/PhoneStyleBar.jsx";
import { TOOL_STYLE_EVENT } from "./phone/PhoneDock.jsx";
import { useOneBar } from "../../features/hud/useOneBar.js";
import { changeShapes, shapeKindOf, SHAPE_KINDS } from "../../features/canvas/changeShape.js";
import { Choices, ColorButton, ColorDot, ColorInput, DeleteButton, ICONS, IconButton, LayerButton, LayerRow, LayerStrip, LineSample, MenuButton, MoreButton, OpacityButton, OpacityRow, OpacitySlider, OptIcon, OptionsPanel, PanelButton, PanelRow, RecentColors, Separator, SteadinessSlider, keepFocus, useOptionsPanel } from "./optionsBar/optionsBarParts.jsx";
import { getSteadiness, setSteadiness } from "../../features/canvas/mousePen.js";
import { DockIcon } from "./primaryDockIcons.jsx";
import { findChild, findSlot } from "./primaryDockModel.js";
import { TOGGLE_TOOL_MENU_EVENT, useCompactOptions, useDockRow } from "./useDockLayout.js";

// Excalidraw reserves font-family ID 4 for host-provided custom fonts.
// Register Kalam on the shared enum so its renderer resolves ID 4 to Kalam.
if (FONT_FAMILY.Kalam === undefined) FONT_FAMILY.Kalam = 4;
// JetBrains Mono for the text dock (id 21).
registerHostFonts();

// Swatches show the color as Excalidraw will actually render it: in dark mode the
// stored #1e1e1e stroke is drawn light, so the swatch must match.
const displayColorForTheme = (color, theme) => {
  if (theme !== "dark") return color;
  try { return applyDarkModeFilter(color); } catch { return color; }
};
const COLORS = ["#1e1e1e", "#7c828d", "#e05252", "#d9820b", "#3a9663", "#2b79c2", "#ffffff"];
const COLOR_NAMES = ["Black", "Gray", "Red", "Orange", "Green", "Blue", "White"];
const WIDTHS = [1, 2, 4, 6];
const LINE_STYLES = [["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]];
const FILL_STYLES = [["solid", "Solid"], ["hachure", "Hachure"], ["cross-hatch", "Cross"], ["grid", "Grid"]];
const LINE_GEOMETRIES = [
  ["straight", "Straight"],
  ["curved", "Curved"],
  ["elbow", "Elbow"],
  ["rounded-elbow", "Rounded elbow"],
];
const ROUGHNESS = [[0, "Clean"], [1, "Slight"], [2, "Rough"]];
const ARROWHEADS = [["none", "None"], ["arrow", "Arrow"], ["bar", "Bar"], ["dot", "Dot"]];
const FILL_ICONS = { solid: null, hachure: "M5 5h14v14H5zM5 12l7-7M5 19 19 5M12 19l7-7", "cross-hatch": "M5 5h14v14H5zM5 12l7-7M5 19 19 5M12 19l7-7M12 5l7 7M5 5l14 14M5 12l7 7", grid: "M5 5h14v14H5zM5 9.7h14M5 14.3h14M9.7 5v14M14.3 5v14" };
const PATH_ICONS = { straight: "M5 19 19 5", curved: "M5 19C5 9 19 15 19 5", elbow: "M5 19v-7h14V5", "rounded-elbow": "M5 19v-3a4 4 0 0 1 4-4h6a4 4 0 0 0 4-4V5" };
const HEAD_ICONS = { none: "M4 12h16", arrow: "M4 12h16M14 6l6 6-6 6", bar: "M4 12h16M20 6v12", dot: "M4 12h10M14 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0" };
const SHAPE_ICONS = { rectangle: "M4 6h16v12H4z", "rounded-rectangle": "M8 6h8a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z", ellipse: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0", diamond: "m12 3 9 9-9 9-9-9z" };
const ELBOW_CORNERS = [["elbow", "Sharp"], ["rounded-elbow", "Round"]];
/** The arrow as it is now, with both of its ends. */
const HEAD_PATHS = { arrow: "M33 3l6 5-6 5", bar: "M39 2.5v11", dot: "M34.5 8a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0" };
const ArrowSample = ({ start, end }) => (
  <svg viewBox="0 0 42 16" width="38" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={`M${start === "dot" ? 8 : 3} 8H${end === "dot" ? 34 : 39}`} />
    {HEAD_PATHS[end] && <path d={HEAD_PATHS[end]} />}{HEAD_PATHS[start] && <path d={HEAD_PATHS[start]} transform="matrix(-1 0 0 1 42 0)" />}
  </svg>
);
const SKETCH_ICONS = { 0: "M5 6.5h14v11H5z", 1: "M4.5 7C9 5.8 14 7.6 19.5 6.2c-.8 4 .7 7.5 0 11.3-5-.9-9.5 .7-15.2-.2C5.3 13.5 3.8 10.5 4.5 7z", 2: "M3 7.5 21 5.8M18.5 4.5l1 15M21 16.8 4 18.5M5.5 20 4.8 4.5M5 5.5l14 2M20 8l-2 10M19 18.5 6 16.5M7 18 6.5 7" };
const OptGlyph = ({ d, flip = false }) => (d
  ? <span className={flip ? "is-flipped" : undefined} style={{ display: "grid" }}><OptIcon d={d} /></span>
  : <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><rect x="4.5" y="4.5" width="15" height="15" rx="1.5" fill="currentColor" /></svg>);
const withIcons = (pairs, icons, flip = false) => pairs.map(([value, label]) => ({ value, label, glyph: <OptGlyph d={icons[value]} flip={flip} /> }));
const toOptions = (pairs) => pairs.map(([value, label]) => ({ value, label }));

function isNoteLikeElement(element) {
  const data = element?.customData || {};
  const type = String(element?.type || "").toLowerCase();
  return ["note", "sticky-note", "stickynote", "sticky_note"].includes(type) ||
    data.isNote === true || data.isStickyNote === true || data.stickyNote === true ||
    data.kind === "note" || data.type === "note" || data.noteId != null;
}

const sameColor = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

/** Rainbow swatch that opens the system color picker; it shows the current color when that is not a preset (`apart`: in a place of its own). */
function ColorPicker({ label, value, onChange, presets = [], recentCustomColors = [], onCommit = null, onEndSession = null, apart = false }) {
  const hasValue = isHexColor(value);
  const safeValue = hasValue ? value : (recentCustomColors[0] || "#ffffff");
  const isCustomActive = hasValue && ![...presets, ...recentCustomColors].some((preset) => sameColor(preset, value));
  const own = isCustomActive && !apart; // the picker itself shows it
  return (
    <>
      {apart && isCustomActive && <span key="own" className="sk-opt-swatch is-active" title={safeValue.toUpperCase()}><ColorDot color={safeValue} /></span>}
      <label key="pick" className={`sk-opt-swatch is-custom${own ? " is-active" : ""}`} title="Custom color (click to pick)">
        <span className={`sk-opt-dot${own ? "" : " is-rainbow"}`} style={own ? { "--sw": safeValue } : undefined} aria-hidden="true" />
        <ColorInput label={label} value={safeValue} onChange={(color) => { onChange(color); onCommit?.(color); }} onEnd={onEndSession} />
      </label>
    </>
  );
}

const ARRANGE_LAYOUTS = [
  ["horizontal", "Horizontal line", "M2 8h7v8H2zM13 8h7v8h-7zM24 8h6v8h-6z", "24px spacing"],
  ["vertical", "Vertical line", "M12 1h8v6h-8zM12 9h8v6h-8zM12 17h8v6h-8z", "24px spacing"],
  ["square", "Square grid", "M3 2h9v8H3zM20 2h9v8h-9zM3 14h9v8H3zM20 14h9v8h-9z", "Compact grid, 24px gaps"],
  ["rectangle", "Rectangle grid", "M2 2h8v8H2zM12 2h8v8h-8zM22 2h8v8h-8zM2 14h8v8H2zM12 14h8v8h-8zM22 14h8v8h-8z", "2 rows, 24px gaps"],
];
const NOTES_BY_COLOR = ["color", "By color", "M2 2h7v8H2zM2 14h7v8H2zM13 2h7v8h-7zM24 2h6v8h-6zM24 14h6v8h-6z", "One block for each color"];
const ARRANGE_EDGES = [
  ["left", "Align left", "M4 4v16M9 6h11M9 12h8M9 18h11"],
  ["centerHorizontal", "Align horizontal center", "M12 3v18M4 6h6M14 6h6M6 12h5M13 12h5M4 18h6M14 18h6"],
  ["right", "Align right", "M20 4v16M4 6h11M7 12h8M4 18h11"],
  ["top", "Align top", "M4 4h16M6 9v11M12 9v8M18 9v11"],
  ["centerVertical", "Align vertical middle", "M3 12h18M6 4v6M12 4v5M18 4v6M6 14v6M12 15v5M18 14v6"],
  ["bottom", "Align bottom", "M4 20h16M6 4v11M12 7v8M18 4v11"],
];

export default function ToolOptionsDock({ apiRef, selectedElements = [], onClearSelection, canvasRevision, canEdit = true, onToolStyleChange = null, dockToolId = null }) {
  useEffect(() => {
    // Warm the host-provided font so canvas text measurement uses Kalam immediately.
    document.fonts?.load('16px "Kalam"', "Kalam").catch(() => {});
  }, []);
  const [customTool, setCustomTool] = useState(null);
  const [steadiness, setSteadinessShown] = useState(getSteadiness);
  const [shapeColorTarget, setShapeColorTarget] = useState("stroke");
  const { recentCustomColors, commitRecent, endPickSession } = useRecentCustomColors();
  const colorPickerProps = { presets: COLORS, recentCustomColors, onCommit: (color) => commitRecent(color, COLORS), onEndSession: endPickSession };
  const dockRef = useRef(null);
  const { openId, toggle: togglePanel, close: closePanel } = useOptionsPanel(dockRef);
  const [openIconBar, setOpenIconBar] = useState(null); // the icons whose full bar was asked for
  const compact = useCompactOptions();
  const isRow = useDockRow();
  const isPhone = !useOneBar();
  const [phoneOpen, setPhoneOpen] = useState(false); // phones: the options of the armed tool, or More of what is selected
  useEffect(() => {
    if (!isPhone) return undefined;
    const toggle = () => setPhoneOpen((open) => !open);
    window.addEventListener(TOOL_STYLE_EVENT, toggle);
    return () => window.removeEventListener(TOOL_STYLE_EVENT, toggle);
  }, [isPhone]);
  useEffect(() => {
    const handleCustomTool = (event) => {
      const tool = String(event.detail?.tool || "").toLowerCase();
      if (["bucketfill", "autoshape", "note", "sticky-note", "stickynote", "notes", "highlighter", "area-mask", "areamask"].includes(tool)) setCustomTool(tool);
    };
    const clearCustomTool = (event) => {
      if (event.target?.closest?.(".sketchizi-radial-wheel button, .App-toolbar button, .App-toolbar [role='button']")) setCustomTool(null);
    };
    const clearOnEvent = () => setCustomTool(null);
    window.addEventListener("sketchizi:activate-tool", handleCustomTool);
    window.addEventListener("sketchizi:clear-custom-tool", clearOnEvent);
    window.addEventListener("click", clearCustomTool, true);
    return () => {
      window.removeEventListener("sketchizi:clear-custom-tool", clearOnEvent);
      window.removeEventListener("sketchizi:activate-tool", handleCustomTool);
      window.removeEventListener("click", clearCustomTool, true);
    };
  }, []);

  useEffect(() => {
    const handleEscapeToPrimaryDock = (event) => {
      if (event.key !== "Escape") return;
      if (isDashboardOpen()) return; // the Dashboard covers the canvas and handles its own Escape
      if (document.querySelector(".app.is-thinking-active, .app.is-network-active")) return; // these tabs handle their own Escape
      if (document.querySelector(".sk-frame-jump, .sk-slides")) return; // the open slides closes first
      if (document.querySelector(".app.is-zen-mode")) return; // Escape leaves Zen mode (useSketchiziEscape)
      if (document.querySelector('.auth-account-trigger[aria-expanded="true"]')) return;
      const target = event.target;
      // Open dock menus and panels close first (popoverEscape.js). Never steal Escape from
      // editable controls (the Markdown tab's text blocks are contenteditable, so `.mdt-root` is listed:
      // without it the "/" menu, find bar and callout picker could never be closed with Escape). The Primary Dock palette uses role="dialog", but
      // Escape there must still clear the element selection and restore the
      // full dock; treating every dialog as protected swallowed that action.
      if (target?.closest?.(
        "input, textarea, select, [contenteditable='true'], [contenteditable=''], .mdt-root, .ncc, [role='menu'], .canvas-tabs-bar:has(.canvas-tabs-closed-menu)",
      )) return;
      // While a text element is being edited, Escape belongs to the editor: it commits the text and leaves edit mode.
      // Free text nodes are edited in a contenteditable rich editor (not a textarea), so the guard above is not
      // enough on its own; swallowing Escape here left the editor open, and Delete / Ctrl+Z then acted on the text.
      const liveState = apiRef?.current?.getAppState?.();
      if (target?.isContentEditable || liveState?.editingTextElement) return;
      // A line or arrow being placed point by point: Excalidraw finishes it on Escape. Switching tools first left it
      // half drawn, and the canvas stuck in that gesture.
      if (liveState?.multiElement || liveState?.newElement) return;

      // With nothing selected and no tool in hand there is nothing to clear: swallowing the key then only kept
      // open menus and panels from ever seeing it.
      const picked = (ids) => Object.values(ids || {}).some(Boolean);
      if (liveState && !customTool && liveState.activeTool?.type === "selection" && !picked(liveState.selectedElementIds) && !picked(liveState.selectedGroupIds) && !liveState.selectedLinearElement && !liveState.editingGroupId) return;

      if (isDialogOpen()) return; // the key is for the dialog

      // Capture Escape before Excalidraw consumes it so selection is cleared consistently.
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      setCustomTool(null);
      onClearSelection?.();
      apiRef?.current?.updateScene?.({
        appState: {
          activeTool: { type: "selection" },
          selectedElementIds: {},
          selectedGroupIds: {},
          selectedLinearElement: null,
        },
      });
    };
    window.addEventListener("keydown", handleEscapeToPrimaryDock, true);
    return () => window.removeEventListener("keydown", handleEscapeToPrimaryDock, true);
  }, [apiRef, onClearSelection, customTool]);

  const appState = apiRef?.current?.getAppState?.() || {};
  const selectedFromProps = selectedElements.filter((element) => element && !element.isDeleted && !element.deleted);
  const liveSelectedIds = Object.entries(appState.selectedElementIds || {})
    .filter(([, active]) => active)
    .map(([id]) => id);
  // Prefer the live Excalidraw selection when React's selectedElements prop
  // has not caught up yet (common immediately after clicking a text element).
  const liveSelected = (apiRef?.current?.getSceneElements?.() || []).filter((element) =>
    liveSelectedIds.includes(element.id) && !element.isDeleted && !element.deleted,
  );
  // Excalidraw's live selection is authoritative; React props can still refer
  // to the previous selection for one render after a click.
  const everySelected = liveSelected.length ? liveSelected : selectedFromProps;
  // An icon and the name under it are selected together. The options are those of the icon; the name keeps its look.
  const iconNames = iconNamesOf(everySelected);
  const selected = iconNames.length ? everySelected.filter((element) => !iconNames.includes(element)) : everySelected;
  const selectionKey = selected.map((element) => element.id).sort().join("|");
  const iconAppearance = useIconAppearance({ apiRef, selectedElements: selected, canvasRevision });
  const hasIcons = iconAppearance.icons.length > 0;
  // With icons and shapes selected, the bar is the one of the first shape; its color and opacity go to the icons too.
  const lead = (hasIcons && selected.find((element) => element.type !== "image")) || selected[0];
  const previousSelectionKeyRef = useRef(selectionKey);
  const activeTool = String(styleToolTypeOf(appState.activeTool)).toLowerCase();
  // Another selection has other options: an open panel would show controls for something no longer selected.
  useEffect(() => {
    if (previousSelectionKeyRef.current === selectionKey) return;
    previousSelectionKeyRef.current = selectionKey;
    closePanel();
    setPhoneOpen(false);
    setOpenIconBar(null);
  }, [selectionKey, closePanel]);
  const editingTextElement = appState.editingTextElement?.type === "text" ? appState.editingTextElement : null;
  const selectionType = lead ? styleElementType(lead) : editingTextElement?.type || null;
  const tool = customTool === "bucketfill" ? "bucket-fill"
    : customTool === "autoshape" || activeTool === "autoshape" ? "draw-to-shape"
      : ["note", "sticky-note", "stickynote", "notes"].includes(customTool) ? "text"
        : ["highlighter", "area-mask", "areamask"].includes(customTool) ? customTool
          : activeTool;
  const previousToolRef = useRef(tool);
  useEffect(() => {
    if (previousToolRef.current === tool) return;
    previousToolRef.current = tool;
    closePanel();
    setPhoneOpen(false);
  }, [tool, closePanel]);
  const isNote = selected.length > 0 && selected.every(isNoteLikeElement);
  // A stamp is a few shapes that belong together: one color for all of it, and none of the options of a single shape.
  const stampColors = useSyncExternalStore(subscribeStampColors, getStampColors);
  const armedStamp = selected.length || customTool ? null : stampKindOfTool(appState.activeTool);
  const isStamp = selected.length ? selected.every(stampKindOf) : Boolean(armedStamp);
  const type = isNote ? "stickynote" : isStamp ? "stamp" : selectionType || tool;
  const isShape = ["rectangle", "diamond", "ellipse", PRESET_SHAPE_TYPE].includes(type);
  const isLine = ["line", "arrow"].includes(type);
  const isDraw = ["freedraw", "draw"].includes(type);
  const isText = type === "text";
  const isFill = ["bucket-fill", "highlighter", "area-mask", "areamask"].includes(type);
  const isHighlighter = ["highlighter", "area-mask", "areamask"].includes(type);
  const isLaser = ["laser", "ephemeral", "ephemeral-stroke"].includes(type);
  const isAutoShape = type === "draw-to-shape";
  const supported = isShape || isLine || isDraw || isText || isFill || isAutoShape || isLaser || isNote || isStamp;
  const isSelection = selected.length > 0 || Boolean(isText && editingTextElement?.id);
  const isMousePenTool = isDraw && !isSelection && dockToolId === "mouse-pen";
  // A System Design card draws itself, so stroke and fill would change nothing. Its own bar has its settings.
  const isDesignPart = isSelection && selected.length === 1 && Boolean(selected[0]?.customData?.sketchiziSystemDesign);
  const { iconOnlySelection, isVisible: hasOptions } = deriveIconDockState({
    selected, isSelection, supported, canEdit, hasTargets: hasIcons,
  });
  const isVisible = hasOptions && !isDesignPart;
  const dockPresence = usePresence(isVisible, 150);
  // Icons are mostly selected to be moved: their bar starts as one button, and opens for this selection when asked.
  const iconBarClosed = iconOnlySelection && openIconBar !== selectionKey;
  const wasIconBarClosedRef = useRef(false);
  if (isVisible) wasIconBarClosedRef.current = iconBarClosed;
  // Text gets its own slim capsule (see textDock/TextContextDock.jsx); every other tool keeps the generic groups.
  const textDockMode = isText && !iconOnlySelection;
  const first = lead || editingTextElement;

  const current = (elementKey, appKey, fallback) => isSelection
    ? (first?.[elementKey] ?? fallback)
    : (appState[appKey] ?? fallback);
  // Arrowheads are legitimately null ("none"): only an *undefined* value falls
  // back to the default, otherwise an explicit "None" would flip back to Arrow.
  const currentArrowhead = (elementKey, appKey, fallback) => {
    const value = isSelection ? first?.[elementKey] : appState[appKey];
    return toUiArrowhead(value === undefined ? fallback : value);
  };
  const strokeColor = iconOnlySelection ? iconAppearance.color : String(current("strokeColor", "currentItemStrokeColor", "#1e1e1e")).toLowerCase();
  const gridFill = isSelection ? getGridFill(first) : null;
  const fillColor = gridFill ? gridFill.color.toLowerCase() : String(current("backgroundColor", "currentItemBackgroundColor", "transparent")).toLowerCase();
  const strokeWidth = iconOnlySelection ? iconAppearance.width : isSelection && first?.type === "freedraw" ? freeDrawDisplayWidth(first.strokeWidth) : Number(current("strokeWidth", "currentItemStrokeWidth", 2)) || 1;
  const strokeStyle = current("strokeStyle", "currentItemStrokeStyle", "solid");
  const fillStyle = gridFill ? "grid" : current("fillStyle", "currentItemFillStyle", "solid");
  const opacity = Number(current("opacity", "currentItemOpacity", 100));
  const fontSize = Number(current("fontSize", "currentItemFontSize", 20));
  const textAlign = normalizeTextAlign(current("textAlign", "currentItemTextAlign", "left"));
  // Spacing and reset act on existing text only; alignment also sets the default for the next text.
  const hasTextTarget = isText && (selected.some((element) => element.type === "text") || Boolean(editingTextElement?.id));
  // Wrap and Markdown conversion act on free text only: container-bound text is sized by its container.
  const wrapTargets = selected.filter(canChangeTextWrap);
  const textWrap = textWrapModeOf(wrapTargets[0]);
  const canConvertToMarkdown = isSelection && !editingTextElement && selected.length === 1
    && canChangeTextWrap(selected[0]) && Boolean(String(selected[0].originalText ?? selected[0].text ?? "").trim());
  const lineGeometry = isLine ? (isSelection ? getLineGeometryStyle(first) : (appState.currentItemLineGeometry || "straight")) : "straight";
  const pressure = current("pressure", "currentItemPressure", true) !== false;
  const roughness = Number(current("roughness", "currentItemRoughness", 1));
  // Which remembered tool presets an edit belongs to. While a drawing tool is
  // active that is the tool itself; while elements are selected it is each
  // selected element type, so the next shape of that type inherits the look.
  // Custom modes (notes, bucket fill, highlighter, draw-to-shape) never write
  // into the standard tool presets.
  const getStylePresetTargets = () => {
    if (customTool || isStamp) return [];
    if (isSelection) {
      // Sticky notes carry their own palette; keep it out of the Text preset.
      const types = selected.filter((element) => !isNoteLikeElement(element)).map(styleElementType);
      if (editingTextElement?.type && !isNoteLikeElement(editingTextElement)) types.push(editingTextElement.type);
      return [...new Set(types.map(normalizeToolKey).filter(Boolean))];
    }
    const key = normalizeToolKey(tool);
    return key ? [key] : [];
  };
  const rememberStyle = (stylePatch, targets = getStylePresetTargets()) => {
    if (typeof onToolStyleChange !== "function" || !targets.length) return;
    onToolStyleChange(targets, stylePatch);
  };

  const update = (rawPatch) => {
    const api = apiRef?.current;
    if (!api) return;
    // "dot" -> the value the Excalidraw renderer actually draws as a circle.
    const patch = normalizeArrowheadPatch(rawPatch);
    if (!isSelection) {
      const effectiveToolPatch = { ...patch };
      if ("backgroundColor" in patch && patch.backgroundColor !== "transparent" && !("fillStyle" in patch) && isShape && fillColor === "transparent") {
        effectiveToolPatch.fillStyle = "solid";
      }
      const appStatePatch = {};
      const mapping = {
        strokeColor: "currentItemStrokeColor",
        backgroundColor: "currentItemBackgroundColor",
        strokeWidth: "currentItemStrokeWidth",
        strokeStyle: "currentItemStrokeStyle",
        fillStyle: "currentItemFillStyle",
        opacity: "currentItemOpacity",
        fontSize: "currentItemFontSize",
        fontFamily: "currentItemFontFamily",
        pressure: "currentItemPressure",
        roughness: "currentItemRoughness",
        startArrowhead: "currentItemStartArrowhead",
        endArrowhead: "currentItemEndArrowhead",
        roundness: "currentItemRoundness",
      };
      Object.entries(effectiveToolPatch).forEach(([key, value]) => {
        if (key === "strokeWidth") Object.assign(appStatePatch, strokeWidthAppStatePatch(value));
        // Excalidraw's appState stores "round" | "sharp"; elements store {type} | null.
        else if (key === "roundness") appStatePatch.currentItemRoundness = value ? "round" : "sharp";
        else if (mapping[key]) appStatePatch[mapping[key]] = value;
      });
      if (Object.keys(appStatePatch).length) api.updateScene({ appState: appStatePatch });
      rememberStyle(effectiveToolPatch);
      return;
    }
    // Read selection from Excalidraw at the moment of the click as well as
    // from React props. The props can lag one render behind a just-made text
    // selection, which otherwise makes a font choice silently update nothing.
    const liveAppState = api.getAppState?.() || {};
    const ids = new Set(selected.map((element) => element.id));
    Object.entries(liveAppState.selectedElementIds || {}).forEach(([id, active]) => {
      if (active) ids.add(id);
    });
    const activeEditingText = liveAppState.editingTextElement?.type === "text"
      ? liveAppState.editingTextElement
      : editingTextElement;
    if (isText && activeEditingText?.id) ids.add(activeEditingText.id);
    // Icons are pictures: their color is changed in the artwork, below. Their names keep the look they have.
    if (hasIcons) [...iconAppearance.icons, ...iconNames].forEach(({ id }) => ids.delete(id));
    const now = Date.now();
    const effectivePatch = { ...patch };
    if ("backgroundColor" in effectivePatch && effectivePatch.backgroundColor !== "transparent" && !("fillStyle" in effectivePatch) && isShape && fillColor === "transparent") {
      effectivePatch.fillStyle = "solid";
    }
    if (hasIcons && ("strokeColor" in effectivePatch || "opacity" in effectivePatch)) {
      const { strokeColor: color, opacity: value } = effectivePatch;
      iconAppearance.apply({
        kind: Object.keys(effectivePatch).join(),
        patch: () => ({ ...(color ? iconColorPatch(color) : null), ...(value === undefined ? null : { opacity: value }) }),
        others: { ids, transform: (element) => applyStylePatch(element, effectivePatch) }, // one undo step for all
      });
      rememberStyle(effectivePatch);
      return;
    }
    const elements = api.getSceneElements?.() || [];
    const next = elements.map((element) => ids.has(element.id)
      ? { ...(applyStylePatch(element, effectivePatch)), version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now }
      : element);
    const arrowheadAppState = {};
    if ("startArrowhead" in effectivePatch) arrowheadAppState.currentItemStartArrowhead = effectivePatch.startArrowhead;
    if ("endArrowhead" in effectivePatch) arrowheadAppState.currentItemEndArrowhead = effectivePatch.endArrowhead;
    commitStyleScene(api, {
      elements: next,
      patchKeys: Object.keys(effectivePatch),
      ...(Object.keys(arrowheadAppState).length ? { appState: arrowheadAppState } : {}),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      neverCapture: CaptureUpdateAction.NEVER,
    });
    rememberStyle(stripGridKeys(effectivePatch));
  };


  const swapArrowheadEnds = () => {
    const api = apiRef?.current;
    if (!api) return;
    if (!isSelection) {
      const live = api.getAppState?.() || {};
      update(swapArrowheadsPatch(live.currentItemStartArrowhead ?? null, live.currentItemEndArrowhead ?? null));
      return;
    }
    const liveState = api.getAppState?.() || {};
    const ids = new Set(selected.map((element) => element.id));
    Object.entries(liveState.selectedElementIds || {}).forEach(([id, active]) => { if (active) ids.add(id); });
    const now = Date.now();
    let swappedFirst = null;
    const next = (api.getSceneElements?.() || []).map((element) => {
      if (!ids.has(element.id) || element.type !== "arrow") return element;
      const patch = swapArrowheadsPatch(element.startArrowhead, element.endArrowhead);
      if (!swappedFirst) swappedFirst = patch;
      return { ...element, ...patch, version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now };
    });
    if (!swappedFirst) return;
    // Keep the "next arrow" defaults in step with what the user just did.
    api.updateScene({
      elements: next,
      appState: { currentItemStartArrowhead: swappedFirst.startArrowhead, currentItemEndArrowhead: swappedFirst.endArrowhead },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    rememberStyle(swappedFirst);
  };

  // Which text elements an edit applies to: live Excalidraw selection first, then the React
  // props, plus the text element currently open in the editor.
  const resolveTextTargets = () => {
    const api = apiRef?.current;
    if (!api) return null;
    const liveState = api.getAppState?.() || {};
    const liveIds = Object.entries(liveState.selectedElementIds || {}).filter(([, active]) => active).map(([id]) => id);
    const propTextIds = selectedFromProps.filter((element) => element.type === "text").map((element) => element.id);
    const targetIds = new Set(liveIds.length ? liveIds : propTextIds);
    const editingId = liveState.editingTextElement?.type === "text" ? liveState.editingTextElement.id : editingTextElement?.id;
    if (editingId) targetIds.add(editingId);
    const elements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    const targets = elements.filter((element) => targetIds.has(element.id) && element.type === "text" && !element.isDeleted && !element.deleted);
    return { api, elements, targets };
  };

  // One path for every text-element edit (alignment, spacing, reset, case, wrap): only text elements change,
  // geometry follows the change (see textFormatting.js), and a transform that changes nothing creates no
  // undo entry. `transform(element) -> element` must return the same reference when it is a no-op.
  const mapTextTargets = (transform) => {
    const resolved = resolveTextTargets();
    if (!resolved) return false;
    const { api, elements, targets } = resolved;
    if (!targets.length) return false;
    const targetIds = new Set(targets.map((element) => element.id));
    const now = Date.now();
    let changed = false;
    const nextElements = elements.map((element) => {
      if (!targetIds.has(element.id)) return element;
      const patched = transform(element);
      if (patched === element) return element;
      changed = true;
      return { ...patched, version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now };
    });
    if (changed) api.updateScene({ elements: nextElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    return true;
  };
  const updateTextFormat = (patch, remember = {}) => {
    const rememberTargets = customTool ? [] : ["text"];
    if (!mapTextTargets((element) => applyTextFormat(element, patch, { measure: measureTextBlock }))) {
      // No text selected: set the default for the next text object.
      const api = apiRef?.current;
      if (api && "textAlign" in patch) api.updateScene({ appState: { currentItemTextAlign: normalizeTextAlign(patch.textAlign) } });
    }
    if (Object.keys(remember).length) rememberStyle(remember, rememberTargets);
  };
  const resetTextFormatting = () => updateTextFormat(TEXT_FORMAT_DEFAULTS);
  const updateTextWrap = (mode) => { mapTextTargets((element) => applyTextWrap(element, mode, { measure: measureTextBlock })); };
  const convertToMarkdownBox = async () => {
    const api = apiRef?.current;
    const target = selected[0];
    if (!api || !target) return;
    try {
      await convertTextToMarkdownBox(api, target, { theme: appState.theme === "dark" ? "dark" : "light" });
    } catch (error) {
      console.error("Convert to Markdown box failed", error);
    }
  };

  const updateLineGeometry = (value) => {
    const api = apiRef?.current;
    if (!api) return;
    if (!isSelection) {
      api.updateScene({ appState: { currentItemLineGeometry: value } });
      rememberStyle({ lineGeometry: value });
      return;
    }
    const lineSelection = selected.filter((element) => ["line", "arrow"].includes(element.type));
    const ids = new Set(lineSelection.map((element) => element.id));
    if (!ids.size) return;
    const elements = api.getSceneElements?.() || [];
    api.updateScene({
      elements: elements.map((element) => ids.has(element.id) ? applyLineGeometryStyle(element, value) : element),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    rememberStyle({ lineGeometry: value }, customTool ? [] : [...new Set(lineSelection.map((element) => element.type))]);
  };

  const moveLayers = (direction) => {
    const api = apiRef?.current;
    if (!api) return;
    const elements = api.getSceneElements?.() || [];
    const selectedIds = new Set(
      Object.entries(api.getAppState?.()?.selectedElementIds || {})
        .filter(([, isSelected]) => isSelected)
        .map(([id]) => id),
    );
    selected.forEach((element) => selectedIds.add(element.id));
    if (editingTextElement?.id) selectedIds.add(editingTextElement.id);
    if (!selectedIds.size) return;

    // Excalidraw determines stacking order from each element's fractional
    // `index`, not from its position in the elements array. Reorder the
    // elements, then redistribute the existing ordered index values.
    const orderedElements = [...elements].sort((a, b) =>
      (a.index ?? "") < (b.index ?? "") ? -1 : (a.index ?? "") > (b.index ?? "") ? 1 : 0,
    );
    const selectedLayerElements = orderedElements.filter((element) => selectedIds.has(element.id));
    const otherLayerElements = orderedElements.filter((element) => !selectedIds.has(element.id));
    let reordered = orderedElements;
    if (direction === "front") reordered = [...otherLayerElements, ...selectedLayerElements];
    if (direction === "back") reordered = [...selectedLayerElements, ...otherLayerElements];
    if (direction === "forward") {
      reordered = [...orderedElements];
      for (let index = reordered.length - 2; index >= 0; index -= 1) {
        if (selectedIds.has(reordered[index].id) && !selectedIds.has(reordered[index + 1].id)) {
          [reordered[index], reordered[index + 1]] = [reordered[index + 1], reordered[index]];
        }
      }
    }
    if (direction === "backward") {
      reordered = [...orderedElements];
      for (let index = 1; index < reordered.length; index += 1) {
        if (selectedIds.has(reordered[index].id) && !selectedIds.has(reordered[index - 1].id)) {
          [reordered[index], reordered[index - 1]] = [reordered[index - 1], reordered[index]];
        }
      }
    }

    const indexSlots = orderedElements.map((element) => element.index);
    const changed = reordered.some((element, index) => element.id !== orderedElements[index]?.id);
    if (changed) {
      const now = Date.now();
      const nextElements = reordered.map((element, index) => ({
        ...element,
        index: indexSlots[index],
        version: (Number(element.version) || 0) + 1,
        versionNonce: Math.floor(Math.random() * 2147483647),
        updated: now,
      }));
      api.updateScene({ elements: nextElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    }
  };


  const shapeKinds = isSelection && selected.length > 0 ? selected.map(shapeKindOf) : [];
  const shapeKind = shapeKinds.length && shapeKinds.every(Boolean) ? (shapeKinds.every((kind) => kind === shapeKinds[0]) ? shapeKinds[0] : "mixed") : null;
  const changeShape = (kind) => {
    const api = apiRef?.current;
    const elements = api && changeShapes(api.getSceneElementsIncludingDeleted(), new Set(selected.map(({ id }) => id)), kind, { measure: measureTextBlock, wrap: wrapForContainer });
    if (elements) api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  };

  const arrangeSelection = (layout) => {
    // Reads the selection and scene at click time; dock props can be one render stale.
    arrangeScene(apiRef?.current, layout);
    closePanel();
  };

  const title = useMemo(() => {
    if (isSelection) return selected.length > 1 ? `${selected.length} selected` : (iconOnlySelection ? "Icon" : isNote ? "Sticky note" : isStamp ? "Stamp" : (first?.type || "Object"));
    return isStamp ? "Stamp" : ({ rectangle: "Rectangle", diamond: "Diamond", ellipse: "Ellipse", line: "Line", arrow: "Arrow", freedraw: "Pen", text: "Text", "bucket-fill": "Bucket fill", "draw-to-shape": "Draw to shape", [PRESET_SHAPE_TYPE]: "Shape" })[tool] || "";
  }, [isSelection, selected.length, first?.type, tool, iconOnlySelection, isNote, isStamp]);

  if (!isVisible && !dockPresence.mounted) return null;

  const isBucket = isFill && !isHighlighter;
  const showCorners = type === "rectangle" || type === "diamond";
  const showStrokeStyle = isShape || isLine;
  const showStrokeWidth = iconOnlySelection ? iconAppearance.width != null : !isStamp && !isText && !isLaser && !isBucket && !isNote;
  const activeRoundness = isSelection ? Boolean(first?.roundness) : appState.currentItemRoundness === "round";
  const hasLayerTarget = Boolean(selected.length || editingTextElement?.id || Object.values(appState.selectedElementIds || {}).some(Boolean));
  const opacityValue = Math.round(Math.max(0, Math.min(100, Number.isFinite(opacity) ? opacity : 100)));

  /* ---------------------------------------------------------------- color */
  const filling = isBucket || isNote || (isShape && shapeColorTarget === "fill");
  const targetColor = isStamp ? String(armedStamp ? stampColors[armedStamp] : selected.map(stampFillOf).find(Boolean) || "").toLowerCase() : filling ? fillColor : strokeColor;
  const setStampFill = (color) => {
    setStampColor(armedStamp ? [armedStamp] : selected.map(stampKindOf), color); // for the next one
    if (armedStamp) return;
    const ids = new Set(selected.map(({ id }) => id));
    const now = Date.now();
    commitStyleScene(apiRef.current, {
      elements: apiRef.current.getSceneElements().map((element) => (ids.has(element.id)
        ? { ...element, ...stampColorPatch(element, color), version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now } : element)),
      patchKeys: ["strokeColor", "backgroundColor"], captureUpdate: CaptureUpdateAction.IMMEDIATELY, neverCapture: CaptureUpdateAction.NEVER,
    });
  };
  const setTargetColor = (color) => {
    if (isStamp) { setStampFill(color); return; }
    const papers = isNote ? selected.filter(isPaperNote) : [];
    if (!papers.length || papers.length < selected.length) update(filling ? { backgroundColor: color } : { strokeColor: color });
    if (papers.length) changeNotes(apiRef.current, papers.map(({ id }) => id), () => ({ color }));
    if (isNote) apiRef.current?.updateScene({ appState: { currentItemStickynoteBackgroundColor: color }, captureUpdate: CaptureUpdateAction.NEVER }); // for the next note
  };
  const swatches = isStamp ? STAMP_COLORS : isNote ? NOTE_COLORS : COLORS.map((color, index) => [color, COLOR_NAMES[index]]);
  const presetColors = swatches.map(([color]) => color);
  const onCanvas = (color) => ((filling && !isNote) || (isNote && isPaperNote(first)) ? color : displayColorForTheme(color, appState.theme)); // as it looks in this theme
  const onLine = (color) => displayColorForTheme(color, appState.theme);
  const kindOfColor = isStamp ? "stamp" : isNote ? "note" : iconOnlySelection ? "icon" : filling ? "fill" : "stroke";
  const colorGroup = isStamp ? "Stamp color" : isNote ? "Note color" : iconOnlySelection ? "Icon color" : filling ? "Fill color" : "Stroke color";
  const presetSwatches = <>
    {filling && !isBucket && !isNote && (
      <button type="button" className={`sk-opt-swatch${fillColor === "transparent" ? " is-active" : ""}`} aria-label="No fill" title="No fill" aria-pressed={fillColor === "transparent"} onMouseDown={keepFocus} onClick={() => setTargetColor("transparent")}>
        <span className="sk-opt-dot is-none" aria-hidden="true" />
      </button>
    )}
    {swatches.map(([color, colorName]) => {
      const name = `${colorName} ${kindOfColor}`;
      return (
        <button key={color} type="button" className={`sk-opt-swatch${targetColor === color ? " is-active" : ""}`} aria-pressed={targetColor === color} aria-label={name} title={name} onMouseDown={keepFocus} onClick={() => setTargetColor(color)}>
          <ColorDot color={onCanvas(color)} />
        </button>
      );
    })}
  </>;
  const ownColors = <>
    <RecentColors plain={compact} colors={recentCustomColors} kind={isStamp ? "stroke" : kindOfColor} activeColor={targetColor} shown={["stroke", "icon", "stamp"].includes(kindOfColor) ? (color) => displayColorForTheme(color, appState.theme) : undefined} onPick={setTargetColor} />
    <ColorPicker label={`Custom ${kindOfColor} color`} value={targetColor} onChange={setTargetColor} {...colorPickerProps} presets={presetColors} apart={!compact} />
  </>;
  const restoreButton = iconOnlySelection && iconAppearance.canRestore && <IconButton name="Original colors" onClick={() => iconAppearance.apply({ kind: "restore", patch: () => ICON_RESTORE_PATCH })}><OptIcon d={ICONS.restore} /></IconButton>;
  const colorControls = (
    <>
      {isShape && compact && !(isPhone && isSelection) && <Choices label="Color applies to" value={shapeColorTarget} onChange={setShapeColorTarget} options={[{ value: "stroke", label: "Stroke" }, { value: "fill", label: "Fill" }]} />}
      <div className="sk-opt-swatches" role="group" aria-label={colorGroup}>{presetSwatches}{ownColors}</div>
      {restoreButton}
    </>
  );
  // Wide screens: all of it opens from the one color circle of the bar, and stays open while colors are tried.
  const palette = !compact && (
    <>
      {isShape && <Choices label="Color applies to" className="is-segment" value={shapeColorTarget} onChange={setShapeColorTarget} options={[{ value: "stroke", label: "Line" }, { value: "fill", label: "Fill" }]} />}
      <div className="sk-opt-swatches" role="group" aria-label={colorGroup}>{presetSwatches}</div>
      <div className="sk-opt-own"><span aria-hidden="true">Your colours</span><div className="sk-opt-swatches">{ownColors}{restoreButton}</div></div>
      {!armedStamp && <div className="sk-opt-own"><span aria-hidden="true">Opacity</span><OpacitySlider value={opacityValue} onChange={(value) => update({ opacity: value })} /></div>}
    </>
  );
  const showColor = !iconOnlySelection || iconAppearance.canRecolor;
  const named = !compact && (isShape || isLine || isDraw);

  /* ---------------------------------------------------------------- mouse pen */
  const steadySlider = <SteadinessSlider value={steadiness} onChange={(value) => { setSteadiness(value); setSteadinessShown(getSteadiness()); }} />;

  /* ---------------------------------------------------------------- width and line style */
  const widthSet = iconOnlySelection ? ICON_WIDTHS : WIDTHS;
  const widths = widthSet.includes(strokeWidth) ? widthSet : [...widthSet, strokeWidth];
  const widthUnit = iconOnlySelection ? "" : "px"; // an icon's lines grow with the icon
  const setWidth = (width) => (iconOnlySelection
    ? iconAppearance.apply({ kind: "width", patch: (style, data) => iconWidthPatch(style, data, width) })
    : update({ strokeWidth: width }));
  const widthControls = <Choices label={isDraw ? "Stroke width / thinning preset" : "Stroke width"} value={strokeWidth} onChange={(value) => setWidth(Number(value))}
    options={widths.map((width) => ({ value: width, label: `${width}${widthUnit}`, name: `Width ${width}${widthUnit}`, glyph: <LineSample width={width} length={compact ? 46 : 26} />, showLabel: compact }))} />;
  const styleControls = <Choices label="Stroke style" value={strokeStyle} onChange={(value) => update({ strokeStyle: value })}
    options={LINE_STYLES.map(([value, label]) => ({ value, label, name: `${label} line`, glyph: <LineSample dash={value} length={compact ? 60 : 32} />, showLabel: compact }))} />;

  /* ---------------------------------------------------------------- the other options */
  // Picking a pattern for a shape without a fill would change nothing visible, so the pattern takes the stroke color.
  const setFillStyle = (value) => update(fillColor === "transparent" ? { fillStyle: value, backgroundColor: strokeColor } : { fillStyle: value });
  const setArrowhead = (key) => (value) => update({ [key]: value === "none" ? null : value });
  const fillStyles = FILL_STYLES.filter(([value]) => (isSelection && type !== PRESET_SHAPE_TYPE) || value !== "grid");
  const shownFillStyle = fillColor === "transparent" ? null : fillStyle;
  const setCorners = (round) => update({ roundness: round ? { type: 3 } : null });
  const toggleHighlighterFill = (on) => update({ backgroundColor: !on ? "transparent" : fillColor === "transparent" ? "#ffffff" : fillColor });
  const startHead = currentArrowhead("startArrowhead", "currentItemStartArrowhead", null) || "none";
  const endHead = currentArrowhead("endArrowhead", "currentItemEndArrowhead", "arrow") || "none";

  // Wide screens: what is changed most has a button in the bar, the rest sits behind the three dots.
  const showRoughness = isShape || isLine;
  const roughnessIcons = <Choices label="Sketchiness" value={roughness} onChange={(value) => update({ roughness: Number(value) })} options={withIcons(ROUGHNESS, SKETCH_ICONS)} />;
  const headChoices = (key, label, value, flip) => <Choices label={label} value={value} onChange={setArrowhead(key)} options={withIcons(ARROWHEADS, HEAD_ICONS, flip).map((option) => ({ ...option, name: `${label}: ${option.label}` }))} />;
  const isElbow = lineGeometry === "elbow" || lineGeometry === "rounded-elbow";
  const opens = (id) => ({ open: openId === id, onClick: () => togglePanel(id) });
  const kindControls = !compact && (
    <>
      {shapeKind && <Choices label="Shape" className="is-group" value={shapeKind} onChange={changeShape} options={withIcons(SHAPE_KINDS, SHAPE_ICONS)} />}
      {isLine && <Choices label="Path" className="is-group" value={isElbow ? "elbow" : lineGeometry} onChange={(value) => { if (value !== "elbow" || !isElbow) updateLineGeometry(value); }} options={withIcons(LINE_GEOMETRIES.slice(0, 3), PATH_ICONS)} />}
      {type === "arrow" && <MenuButton name={`Arrowheads: ${startHead} to ${endHead}`} className="is-wide" {...opens("heads")}><ArrowSample start={startHead} end={endHead} /><OptIcon d={ICONS.chevron} size={14} /></MenuButton>}
    </>
  );
  const inlineControls = !compact && (
    <>
      {isHighlighter && <IconButton name="Filled" pressed={fillColor !== "transparent"} onClick={() => toggleHighlighterFill(fillColor === "transparent")}><OptIcon d={ICONS.filled} /></IconButton>}
      {showStrokeWidth && <MenuButton name={`Width: ${strokeWidth}${widthUnit}`} {...opens("width")}><OptIcon d={ICONS.lineWidth} /></MenuButton>}
      {isMousePenTool && <MenuButton name={`Steadiness: ${steadiness}%`} {...opens("steady")}><OptIcon d={ICONS.steady} /></MenuButton>}
      {!showColor && !armedStamp && <OpacityButton value={opacityValue} {...opens("opacity")} />}
      {hasLayerTarget && <LayerButton {...opens("layer")} />}
    </>
  );
  const moreRows = named && (
    <>
      {showStrokeStyle && <PanelRow label="Line style">{styleControls}</PanelRow>}
      {showCorners && !String(shapeKind).endsWith("rectangle") && <PanelRow label="Corners"><Choices label="Round corners" value={activeRoundness ? "round" : "sharp"} onChange={(value) => setCorners(value === "round")} options={withIcons([["sharp", "Sharp"], ["round", "Round"]], { sharp: ICONS.sharpCorners, round: ICONS.roundCorners })} /></PanelRow>}
      {isLine && isElbow && <PanelRow label="Corners"><Choices label="Elbow corners" value={lineGeometry} onChange={updateLineGeometry} options={withIcons(ELBOW_CORNERS, PATH_ICONS)} /></PanelRow>}
      {isShape && <PanelRow label="Fill pattern"><Choices label="Fill style" value={shownFillStyle} onChange={setFillStyle} options={withIcons(fillStyles, FILL_ICONS)} /></PanelRow>}
      {showRoughness && <PanelRow label="Sketchiness">{roughnessIcons}</PanelRow>}
      {isDraw && <PanelRow label="Pen pressure"><Choices label="Pen pressure" value={pressure ? "on" : "off"} onChange={(value) => update({ pressure: value === "on" })} options={[{ value: "on", label: "On", title: "Thicker when you press harder" }, { value: "off", label: "Off" }]} /></PanelRow>}
    </>
  );
  const arrowheadRows = type === "arrow" && (
    <>
      <PanelRow label="Start">{headChoices("startArrowhead", "Start arrowhead", startHead, true)}</PanelRow>
      <PanelRow label="End">{headChoices("endArrowhead", "End arrowhead", endHead, false)}</PanelRow>
      <PanelRow label="Direction"><Choices label="Arrow direction" onChange={swapArrowheadEnds} options={[{ value: "swap", label: "Swap ends", name: "Swap ends: start and end arrowheads", glyph: <OptIcon d={ICONS.swap} />, showLabel: true }]} /></PanelRow>
    </>
  );

  // Narrow screens: the same options as labelled rows of the Details sheet.
  const detailRows = compact && (
    <>
      {isShape && <PanelRow label="Fill style"><Choices label="Fill style" value={shownFillStyle} onChange={setFillStyle} options={toOptions(fillStyles)} /></PanelRow>}
      {isHighlighter && <PanelRow label="Fill"><Choices label="Fill" value={fillColor === "transparent" ? "none" : "solid"} onChange={(value) => toggleHighlighterFill(value === "solid")} options={[{ value: "none", label: "No fill" }, { value: "solid", label: "Filled" }]} /></PanelRow>}
      {showCorners && <PanelRow label="Corners"><Choices label="Corners" value={activeRoundness ? "round" : "sharp"} onChange={(value) => setCorners(value === "round")} options={[{ value: "sharp", label: "Sharp" }, { value: "round", label: "Round" }]} /></PanelRow>}
      {isLine && <PanelRow label="Path"><Choices label="Line routing" value={lineGeometry} onChange={updateLineGeometry} options={toOptions(LINE_GEOMETRIES)} /></PanelRow>}
      {type === "arrow" && <>
        <PanelRow label="Start"><Choices label="Start arrowhead" value={startHead} onChange={setArrowhead("startArrowhead")} options={toOptions(ARROWHEADS)} /></PanelRow>
        <PanelRow label="End"><Choices label="End arrowhead" value={endHead} onChange={setArrowhead("endArrowhead")} options={toOptions(ARROWHEADS)} /></PanelRow>
        <PanelRow label="Direction"><Choices label="Arrow direction" onChange={swapArrowheadEnds} options={[{ value: "swap", label: "Swap ends", name: "Swap ends: start and end arrowheads" }]} /></PanelRow>
      </>}
      {isMousePenTool && <PanelRow label="Steadiness">{steadySlider}</PanelRow>}
      {isDraw && <PanelRow label="Pressure"><Choices label="Pen pressure" value={pressure ? "on" : "off"} onChange={(value) => update({ pressure: value === "on" })} options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]} /></PanelRow>}
      {(isShape || isLine) && <PanelRow label="Sketchiness"><Choices label="Sketchiness" value={roughness} onChange={(value) => update({ roughness: Number(value) })} options={toOptions(ROUGHNESS)} /></PanelRow>}
      {hasLayerTarget && <LayerRow onMove={moveLayers} />}
      <OpacityRow value={opacityValue} onChange={(value) => update({ opacity: value })} />
    </>
  );

  /* ---------------------------------------------------------------- align & arrange (2 or more selected) */
  // Notes joined by arrows are still notes: an arrow follows the note it holds on to.
  const loose = selected.filter((element) => !element.startBinding && !element.endBinding);
  const tidiesNotes = loose.length >= 2 && loose.every(isNoteLikeElement);
  const layouts = tidiesNotes ? [NOTES_BY_COLOR, ...ARRANGE_LAYOUTS] : ARRANGE_LAYOUTS;
  const arrangeRows = (
    <>
      <PanelRow label="Align"><Choices label="Edge and center align" onChange={arrangeSelection} options={ARRANGE_EDGES.map(([value, label, d]) => ({ value, label, glyph: <OptIcon d={d} /> }))} /></PanelRow>
      <PanelRow label={tidiesNotes ? "Tidy up" : "Arrange"}><Choices label="Smart layouts" className="is-layouts" onChange={arrangeSelection} options={layouts.map(([value, label, d, hint]) => ({
        value, label, title: `${label}: ${hint}`, showLabel: true,
        glyph: <svg viewBox="0 0 32 24" width="26" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>,
      }))} /></PanelRow>
    </>
  );
  const isOneStamp = isStamp && selected.filter(stampFillOf).length === 1; // its parts stay where they are
  const arrangeButton = selected.length >= 2 && !isOneStamp && (
    compact || iconBarClosed
      ? <PanelButton label={tidiesNotes ? "Tidy" : "Align"} name="Align & Arrange" open={openId === "arrange"} stacked={compact} onClick={() => togglePanel("arrange")}><OptIcon d={ICONS.arrange} /></PanelButton>
      : <MenuButton name="Align & Arrange" open={openId === "arrange"} onClick={() => togglePanel("arrange")}><OptIcon d={ICONS.arrange} /></MenuButton>
  );

  // Phones: the kinds of the armed tool (rectangle, ellipse...) are also one tap away here, next to its style.
  const armedChild = isRow && !isSelection ? findChild(dockToolId) : null;
  const armedSlot = armedChild ? findSlot(armedChild.slotId) : null;
  const kindButton = armedSlot && armedSlot.tools.length > 1 && !isStamp && (
    <button type="button" className="sk-opt-open is-stacked" data-toggles-tool-menu aria-label={`${armedSlot.label}: ${armedChild.label}. Choose another kind`} aria-haspopup="true"
      onClick={() => { closePanel(); window.dispatchEvent(new CustomEvent(TOGGLE_TOOL_MENU_EVENT)); }}>
      <span className="sk-opt-open-glyph"><DockIcon name={armedChild.id} /></span><span>{armedSlot.id === "shapes" ? "Shape" : armedSlot.label}</span>
    </button>
  );

  const PANELS = {
    color: ["Color", compact ? colorControls : palette, compact ? "is-color" : "is-palette"],
    width: ["Width", widthControls, compact ? "is-samples" : "is-strip"],
    style: ["Line style", styleControls, compact ? "is-samples" : "is-strip"],
    arrange: ["Align & Arrange", arrangeRows, ""],
    more: ["More options", compact ? detailRows : moreRows, compact ? "" : "is-rows"],
    // Wide screens: one small panel per option, above its button.
    heads: ["Arrowheads", arrowheadRows, "is-rows"],
    steady: isMousePenTool && ["Steadiness", steadySlider, "is-strip"],
    opacity: ["Opacity", <OpacitySlider value={opacityValue} onChange={(value) => update({ opacity: value })} />, "is-strip"],
    layer: ["Layer order", <LayerStrip onMove={moveLayers} />, "is-strip"],
  };
  const [panelLabel, panelContent, panelClass] = PANELS[openId] || [];
  const openFullIconBar = (event) => {
    setOpenIconBar(selectionKey);
    if (compact || showColor) togglePanel(showColor ? "color" : "more");
    // By keyboard: the button that was pressed is gone, so the focus moves on to what it opened.
    if (event.detail === 0) requestAnimationFrame(() => dockRef.current?.querySelector(".sk-opt-swatch.is-active, .sk-opt-bar button")?.focus());
  };
  const colorSample = targetColor === "transparent" ? <span className="sk-opt-dot is-none" aria-hidden="true" />
    : targetColor ? <ColorDot color={onCanvas(targetColor)} />
      : <span className="sk-opt-dot is-rainbow" aria-hidden="true" />; // an icon in several colors of its own
  const iconBarButton = compact
    ? <PanelButton label={showColor ? "Color" : "Details"} open={false} stacked onClick={openFullIconBar}>{showColor ? colorSample : <OptIcon d={ICONS.sliders} />}</PanelButton>
    : <IconButton name={showColor ? "Icon color" : "More options"} onClick={openFullIconBar}>{showColor ? colorSample : <OptIcon d={ICONS.sliders} />}</IconButton>;
  const detailsButton = (
    <PanelButton label="Details" name="More options" open={openId === "more"} stacked onClick={() => togglePanel("more")}><OptIcon d={ICONS.sliders} /></PanelButton>
  );

  const textDock = textDockMode && (
    <TextContextDock
      apiRef={apiRef} theme={appState.theme} hasTextTarget={hasTextTarget} compact={compact} defaultFontFamily={appState.currentItemFontFamily}
      textElement={first?.type === "text" ? first : null}
      strokeColor={strokeColor} opacity={opacity} fontSize={fontSize} textAlign={textAlign}
      update={update} updateTextFormat={updateTextFormat} mapTextTargets={mapTextTargets}
      moveLayers={moveLayers} layerDisabled={!hasLayerTarget} resetTextFormatting={resetTextFormatting}
      textWrap={textWrap} onTextWrap={wrapTargets.length ? updateTextWrap : null}
      recentCustomColors={recentCustomColors} onCommitColor={colorPickerProps.onCommit} onEndColorSession={endPickSession}
      canConvertToMarkdown={canConvertToMarkdown} convertToMarkdownBox={convertToMarkdownBox} rememberStyle={rememberStyle}
    />
  );
  if (isPhone && canEdit && !isDesignPart && (everySelected.length > 0 || isSelection)) {
    const done = () => { document.activeElement?.blur?.(); onClearSelection?.(); };
    const known = isVisible && !textDockMode;
    return (
      <PhoneStyleBar
        label={known ? `${title} options` : textDockMode ? "Text options" : "Selection"}
        target={shapeColorTarget} onTarget={known && isShape ? setShapeColorTarget : null}
        middle={textDockMode && <div ref={dockRef} className="ph-text-dock sketchizi-tool-options-dock is-open is-compact is-text-dock">{textDock}</div>}
        colours={known && showColor ? colorControls : null}
        more={(known || selected.length >= 2) && <>
          {known && <>
            {showStrokeWidth && <PanelRow label="Width">{widthControls}</PanelRow>}
            {showStrokeStyle && <PanelRow label="Line style">{styleControls}</PanelRow>}
          </>}
          {arrangeButton && arrangeRows}
          {known && detailRows}
        </>}
        moreOpen={phoneOpen} onMore={() => setPhoneOpen(!phoneOpen)}
        onDelete={() => deleteSelection(apiRef.current)} onDone={done}
      />
    );
  }

  return (
    <div
      ref={dockRef}
      className={`sketchizi-tool-options-dock${isPhone && !phoneOpen ? " is-put-away" : ""}${isVisible ? " is-open" : " is-collapsed"}${textDockMode ? " is-text-dock" : ""}${compact ? " is-compact" : ""}${wasIconBarClosedRef.current ? " is-icon-dot" : ""}`}
      role="toolbar"
      aria-label={`${title} options`}
      data-tool={type}
      aria-hidden={!isVisible}
      inert={inertAttr(!isVisible)}
      onMouseDown={keepFocus}
    >
      {textDockMode ? textDock : <>
        {/* The panel sits outside the bar: the bar may scroll sideways, and would clip it. */}
        {openId && panelContent && <OptionsPanel label={panelLabel} className={panelClass} anchored={!compact}>{panelContent}</OptionsPanel>}
        <div className="sk-opt-bar">
        {iconBarClosed ? <>
          {iconBarButton}
          {arrangeButton}
        </> : compact ? <>
          {kindButton}
          {showColor && <PanelButton label="Color" open={openId === "color"} stacked onClick={() => togglePanel("color")}>
            {colorSample}
          </PanelButton>}
          {showStrokeWidth && <PanelButton label="Width" name={`Width: ${strokeWidth}${widthUnit}`} open={openId === "width"} stacked onClick={() => togglePanel("width")}><LineSample width={strokeWidth} length={30} /></PanelButton>}
          {showStrokeStyle && <PanelButton label="Style" name={`Line style: ${strokeStyle}`} open={openId === "style"} stacked onClick={() => togglePanel("style")}><LineSample dash={strokeStyle} length={30} /></PanelButton>}
          {arrangeButton}
          {!armedStamp && detailsButton}
        </> : <>
          {showColor && <ColorButton name={isStamp || isNote || iconOnlySelection ? colorGroup : isShape ? "Line and fill color" : "Color"} {...opens("color")}
            line={isShape ? onLine(strokeColor) : targetColor === "transparent" ? "transparent" : targetColor && onCanvas(targetColor)} fill={isShape ? (fillColor === "transparent" ? fillColor : onLine(fillColor)) : undefined} />}
          {kindControls}
          {showColor && !armedStamp && <Separator />}
          {inlineControls}
          {arrangeButton}
          {selected.length > 0 && <DeleteButton onClick={() => deleteSelection(apiRef.current)} />}
          {named && <MoreButton {...opens("more")} />}
        </>}
        </div>
      </>}
    </div>
  );
}
