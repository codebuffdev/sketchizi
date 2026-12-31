import useOnePanel, { closeOpenPanels } from "../../features/navigation/onePanel.js";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { strokeWidthAppStatePatch } from "../../features/canvas/strokeWidthKey.js";
import { focusVisibleCanvas } from "../../features/canvas/presetShapeInsertion.js";
import { dockToolIdOf } from "../../features/canvas/presetShapes.js";
import { isStickyNote } from "../../features/canvas/stickyNoteFlow.js";
import { applyConnectorVariant, selectedConnectors } from "../../features/canvas/connectorVariant.js";
import { stampLook } from "../../features/canvas/stampPlacement.js";
import { getStampColors, subscribeStampColors } from "../../features/canvas/stampColors.js";
import { DockGlyph, DockIcon, DockInk, dockSample, dockStamp, plateSample } from "./primaryDockIcons.jsx";
import { isMousePen, setMousePen } from "../../features/canvas/mousePen.js";
import {
  HIGHLIGHTER_DEFAULTS,
  MAX_PINNED,
  activeDockSlotId,
  armedIdOfChild,
  dockLayoutSlots,
  findChild,
  findSlot,
  isGroupedSlot,
  isMoreChild,
  isPersistentTool,
  resolveActiveChild,
  resolveSelectToggle,
  sectionBreakAfter,
  togglePin,
  tooltipLabelWithShortcuts,
  tooltipShortcutText,
  variantChildIdForElement,
} from "./primaryDockModel.js";
import { loadDockPreferences, saveDockPreferences } from "./dockPreferences.js";
import {
  ariaKeyShortcuts,
  createShortcutKeydownHandler,
  detectPlatform,
  installShortcutListener,
  shortcutLabelsForTool,
} from "../../features/commands/keyboardShortcutRegistry.js";
import { INSERT_IMAGE_EVENT } from "../../features/canvas/imageImport/imageImportModel.js";
import PhoneDock from "./phone/PhoneDock.jsx";
import { useOneBar } from "../../features/hud/useOneBar.js";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { inertAttr } from "../../utils/inertAttribute.js";
import { TOGGLE_TOOL_MENU_EVENT, useDockRow } from "./useDockLayout.js";

const TOOLTIP_DELAY_MS = 180;
// A menu keeps this distance from the bottom of the window, so it never covers the options bar.
const MENU_BOTTOM_CLEARANCE = 70;
const MENU_TOP_CLEARANCE = 12;
// Touch / pen long-press on a menu tool pins it (mouse + keyboard use the context menu).
const LONG_PRESS_PIN_MS = 550;
// Icons per row in a menu without names (Shapes).
const ICON_COLUMNS = 5;
const MENU_TITLES = { selection: "Select", hand: "Move and present", shapes: "Shapes", connectors: "Arrows", line: "Lines", freehand: "Pens", review: "Comment and stamps" };
const PIN_NOTE_MS = 2200;
const CUSTOM_TOOLS = ["bucketfill", "autoshape", "highlighter", "codeblock", "markdownbox", "table", "commentpin"];
// Armed for one click on the canvas; their layer disarms them.
const CLICK_TO_PLACE_TOOLS = ["codeblock", "markdownbox", "table", "commentpin"];
/** Single-letter shortcut shown beside a tool's name in the menus, e.g. Rectangle -> "R". */
function dockKeyLabel(child, platform) {
  if (!child) return "";
  if (child.keyHint && /^[A-Z]$/i.test(child.keyHint)) return child.keyHint.toUpperCase();
  if (child.tool === "freedraw" && child.kind === "tool") return (child.id === "mouse-pen") === isMousePen() ? "P" : ""; // P is the pen used last
  return shortcutLabelsForTool(child.id, platform).find((label) => /^[A-Z]$/i.test(label)) || "";
}

function activateTool({ child, root, apiRef }) {
  const api = apiRef.current;
  if (child.tool === "image") {
    // The canvas's role-aware image import owns the picker (size limits + shrink prompt).
    if (!window.dispatchEvent(new CustomEvent(INSERT_IMAGE_EVENT, { cancelable: true }))) return;
    const imageButton = root?.querySelector('.excalidraw [data-testid="toolbar-image"], .excalidraw button[aria-label*="image" i]');
    if (imageButton instanceof HTMLElement) imageButton.click();
    else api?.setActiveTool?.({ type: "image" });
    return;
  }
  api?.setActiveTool?.({ type: child.tool });
}

export default function PrimaryDock({
  rootRef,
  apiRef,
  selectedElements = [],
  canEdit = true,
  isDarkTheme = false,
  canvasRevision = 0,
  nativeMenuOpen = false,
  onToolStyleChange = null,
  onOpenTodoTab = null,
  onActiveToolChange = null,
  onOpenIcons = null,
  iconsOpen = false,
  onOpenLayers = null,
}) {
  const [activeTool, setActiveTool] = useState(() => dockToolIdOf(apiRef.current?.getAppState?.()?.activeTool));
  const [customTool, setCustomTool] = useState(null);
  // Personal dock state survives reloads: the variant each slot remembers, pinned favourites, the tool last picked
  // from More, and whether the user folded the dock.
  const [initialPrefs] = useState(() => loadDockPreferences());
  // The dock stays open until the user hides it (chevron or "\"). The phone row has no folded form.
  const [expanded, setExpanded] = useState(!initialPrefs.folded);
  const isRow = useDockRow();
  const isPhone = !useOneBar();
  const showAll = expanded || isRow;
  const [moreTool, setMoreTool] = useState(initialPrefs.moreTool);
  const [slotMemory, setSlotMemory] = useState(initialPrefs.slotMemory);
  const [pins, setPins] = useState(initialPrefs.pins);
  const [pinNote, setPinNote] = useState(null);
  const [openSlotId, setOpenSlotId] = useState(null);
  const [menuTop, setMenuTop] = useState(null);
  const [tooltip, setTooltip] = useState(null);

  const navRef = useRef(null);
  const customToolRef = useRef(null);
  const highlighterSavedRef = useRef(null);
  const tooltipTimerRef = useRef(null);
  const pinNoteTimerRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressedIdRef = useRef(null);
  const menuRef = useRef(null);
  const openSlotRef = useRef(null);
  const slotButtonRefs = useRef({});
  const firstSlotButtonRef = useRef(null);

  openSlotRef.current = openSlotId;
  customToolRef.current = customTool;

  useEffect(() => {
    const nextTool = apiRef.current?.getAppState?.()?.activeTool;
    if (nextTool?.type) setActiveTool(dockToolIdOf(nextTool));
  }, [apiRef, canvasRevision]);

  // The dock is on the screen a moment before the canvas has loaded, and loading puts the tool back to Select. A tool
  // picked in that moment waits, and is taken once the canvas is ready.
  const isCanvasLoading = () => apiRef.current?.getAppState?.()?.isLoading !== false;
  const waitingChildRef = useRef(null);
  const runChildRef = useRef(null);
  useEffect(() => {
    const child = waitingChildRef.current;
    if (!child || isCanvasLoading()) return;
    waitingChildRef.current = null;
    runChildRef.current(child);
  }, [apiRef, canvasRevision]);

  /* ---------------------------------------------------------------- highlighter */
  const restoreHighlighter = () => {
    const saved = highlighterSavedRef.current;
    highlighterSavedRef.current = null;
    if (!saved) return;
    apiRef.current?.updateScene?.({ appState: { currentItemStrokeColor: saved.strokeColor, currentItemOpacity: saved.opacity, ...strokeWidthAppStatePatch(saved.strokeWidth) } });
  };

  // Leaving freedraw by any route (shortcut, native toolbar) ends highlighter mode.
  useEffect(() => {
    if (customTool === "highlighter" && activeTool !== "freedraw") {
      setCustomTool(null);
      restoreHighlighter();
      window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    }
  }, [activeTool, customTool]);

  useEffect(() => {
    const syncCustomTool = (event) => {
      const tool = String(event.detail?.tool || "").toLowerCase();
      if (!CUSTOM_TOOLS.includes(tool)) return;
      // Another custom tool (e.g. "C" for Code Block) taking over ends highlighter mode cleanly.
      if (customToolRef.current === "highlighter" && tool !== "highlighter") restoreHighlighter();
      setCustomTool(tool);
    };
    const clearCustomTool = (event) => {
      // Highlighter is a persistent drawing mode; canvas clicks must not end it.
      if (customToolRef.current === "highlighter") return;
      if (!event.target?.closest?.(".sketchizi-tool-sidebar button, .ph-hint, .sketchizi-tool-options-dock")) setCustomTool(null);
    };
    // These layers disarm themselves after placing something (or on Esc).
    const clearPlacedTool = () => { if (CLICK_TO_PLACE_TOOLS.includes(customToolRef.current)) setCustomTool(null); };
    window.addEventListener("sketchizi:activate-tool", syncCustomTool);
    window.addEventListener("sketchizi:clear-custom-tool", clearPlacedTool);
    window.addEventListener("click", clearCustomTool, true);
    return () => {
      window.removeEventListener("sketchizi:activate-tool", syncCustomTool);
      window.removeEventListener("sketchizi:clear-custom-tool", clearPlacedTool);
      window.removeEventListener("click", clearCustomTool, true);
    };
  }, []);

  /* ---------------------------------------------------------------- timers */
  const clearTimer = (ref) => { if (ref.current) window.clearTimeout(ref.current); ref.current = null; };
  useEffect(() => () => {
    [tooltipTimerRef, pinNoteTimerRef, longPressTimerRef].forEach(clearTimer);
  }, []);

  useEffect(() => { saveDockPreferences({ slotMemory, pins, recents: [], moreTool, folded: !expanded }); }, [slotMemory, pins, moreTool, expanded]);

  /* ---------------------------------------------------------------- selection-derived presentation */
  const appState = apiRef.current?.getAppState?.() || {};
  const selectedIds = Object.entries(appState.selectedElementIds || {})
    .filter(([, isSelected]) => isSelected)
    .map(([id]) => id);
  const liveSelectedElements = (apiRef.current?.getSceneElements?.() || []).filter((element) =>
    selectedIds.includes(element.id) && element && !element.isDeleted && !element.deleted,
  );
  const hasLiveSelectionState = appState.selectedElementIds && typeof appState.selectedElementIds === "object";
  const selected = hasLiveSelectionState
    ? liveSelectedElements
    : selectedElements.filter((element) => element && !element.isDeleted && !element.deleted);
  // Older notes are rectangles, and so is the box behind a System Design card, which no drawing tool made.
  const toolTypeOf = (element) => (isStickyNote(element) ? "stickynote" : element.customData?.sketchiziSystemDesign ? null : element.type);
  const selectedType = selected.length > 0 && selected.every((element) => toolTypeOf(element) === toolTypeOf(selected[0]))
    ? toolTypeOf(selected[0])
    : null;
  const selectedRounded = selectedType === "rectangle" && Boolean(selected[0]?.roundness);

  // The slot icon mirrors a selected element's variant (dashed arrow, connector line ...), not just the last-used one.
  const selectedVariantId = selectedType ? variantChildIdForElement(selected[0]) : null;

  const activeChild = resolveActiveChild({ activeToolType: activeTool, customTool, selectedType, selectedRounded, selectedVariantId, slotMemory: { ...slotMemory, freehand: isMousePen() ? "mouse-pen" : "pen" } }); // a highlighter in use is known by customTool
  const activeId = customTool || activeTool;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const pillChild = activeChild || findChild("select");
  const renderSlots = dockLayoutSlots({ pins, moreTool, compact: isRow });
  const activeSlotId = activeDockSlotId(renderSlots, activeChild);

  const activeChildId = activeChild?.id || null;
  useEffect(() => { onActiveToolChange?.(activeChildId); }, [activeChildId, onActiveToolChange]);

  /* ---------------------------------------------------------------- menus */
  const selectionKey = selected.map((element) => element.id).sort().join("|");
  const closeMenu = useCallback(() => setOpenSlotId(null), []);
  useOnePanel("tool-menu", Boolean(openSlotId), closeMenu);
  const openMenu = (slotId) => {
    clearTimer(tooltipTimerRef);
    setTooltip(null);
    setMenuTop(null);
    setOpenSlotId(slotId);
  };

  // A keyboard shortcut or a new selection makes an open menu stale. A click that arms a tool AND opens its menu is
  // not stale: openForRef remembers the tool the menu was opened with.
  const openForRef = useRef(null);
  useEffect(() => {
    if (openSlotRef.current && openForRef.current !== activeId) closeMenu();
  }, [activeId, closeMenu]);
  const previousSelectionKeyRef = useRef(selectionKey);
  useEffect(() => {
    if (previousSelectionKeyRef.current === selectionKey) return;
    previousSelectionKeyRef.current = selectionKey;
    if (selectionKey) closeMenu(); // arming a drawing tool empties the selection; that must not close its menu
  }, [selectionKey, closeMenu]);

  // The menu hangs beside its button, moved up as far as needed to stay above the options bar.
  useLayoutEffect(() => {
    if (!openSlotId || isRow) return undefined;
    const place = () => {
      const button = slotButtonRefs.current[openSlotId];
      const menu = menuRef.current;
      const nav = navRef.current;
      if (!button || !menu || !nav) return;
      const lowest = window.innerHeight - MENU_BOTTOM_CLEARANCE - menu.offsetHeight;
      const top = Math.max(MENU_TOP_CLEARANCE, Math.min(button.getBoundingClientRect().top, lowest));
      setMenuTop(Math.round(top - nav.getBoundingClientRect().top - nav.clientTop));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [openSlotId, isRow]);

  // An open menu closes on a press anywhere else, and on Escape (focus returns to its button).
  useEffect(() => {
    if (!openSlotId) return undefined;
    const onPointerDown = (event) => {
      if (navRef.current?.contains(event.target) || event.target?.closest?.("[data-toggles-tool-menu]")) return;
      closeMenu();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    const releaseEscape = closeOnEscape(() => {
      const slotId = openSlotRef.current;
      closeMenu();
      window.requestAnimationFrame(() => slotButtonRefs.current[slotId]?.focus());
    });
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      releaseEscape();
    };
  }, [openSlotId, closeMenu]);

  // Phone options bar: its "Shape" / "Arrow" / "Pen" button opens the menu of the tool in use.
  const activeSlotIdRef = useRef(activeSlotId);
  activeSlotIdRef.current = activeSlotId;
  useEffect(() => {
    if (isPhone) return undefined; // PhoneDock listens
    const toggle = () => {
      const slotId = activeSlotIdRef.current;
      openForRef.current = activeIdRef.current;
      setOpenSlotId((current) => (current === slotId ? null : slotId));
    };
    window.addEventListener(TOGGLE_TOOL_MENU_EVENT, toggle);
    return () => window.removeEventListener(TOGGLE_TOOL_MENU_EVENT, toggle);
  }, [isPhone]);

  /* ---------------------------------------------------------------- show / hide all tools */
  const toggleExpanded = useCallback(() => {
    closeMenu();
    clearTimer(tooltipTimerRef);
    setTooltip(null);
    setExpanded((value) => !value);
  }, [closeMenu]);
  const handleExpandClick = () => {
    toggleExpanded();
    window.requestAnimationFrame(() => firstSlotButtonRef.current?.focus());
  };

  // "\" shows or hides the tools (ignored while typing or with modifiers).
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "\\" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) return;
      event.preventDefault();
      toggleExpanded();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleExpanded]);

  /* ---------------------------------------------------------------- change a drawn arrow / line */
  // Pressing the Arrow button arms the tool, which empties the selection. The arrows that were selected are kept here, so
  // a type picked in the menu that opens changes them. Drawing straight away still draws a new arrow.
  const [retype, setRetype] = useState(null);
  const liveConnectors = () => {
    const found = selectedConnectors(apiRef.current?.getSceneElements?.(), apiRef.current?.getAppState?.());
    if (!found) return null;
    const first = apiRef.current.getSceneElements().find((element) => element.id === found.ids[0]);
    return { ...found, variantId: variantChildIdForElement(first) };
  };
  useEffect(() => { if (selectionKey) setRetype(null); }, [selectionKey]);
  useEffect(() => { if (!openSlotId && !isRow) setRetype(null); }, [openSlotId, isRow]); // a phone opens the menu with a second tap
  useEffect(() => { if (retype && activeId !== retype.type && activeId !== "selection") setRetype(null); }, [activeId, retype]);

  /** True when `child` changed the selected arrows / lines; false when it should be armed for drawing as usual. */
  const retypeSelection = (child) => {
    const api = apiRef.current;
    const target = liveConnectors() || retype;
    if (!api || !target || child.kind !== "tool" || child.tool !== target.type || !child.record) return false;
    const ids = new Set(target.ids);
    const targets = (api.getSceneElements?.() || []).filter((element) => ids.has(element.id));
    // Picking the type it already has means "draw another one".
    if (!targets.length || targets.every((element) => variantChildIdForElement(element) === child.id)) return false;
    onToolStyleChange?.(child.record.targets, child.record.patch, { syncAppState: true });
    api.setActiveTool?.({ type: "selection" });
    api.updateScene?.({
      elements: api.getSceneElementsIncludingDeleted().map((element) => (ids.has(element.id) ? applyConnectorVariant(element, child.record.patch) : element)),
      appState: { selectedElementIds: Object.fromEntries(targets.map((element) => [element.id, true])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    setActiveTool("selection");
    setCustomTool(null);
    setRetype(null);
    return true;
  };

  /* ---------------------------------------------------------------- activation */
  const runChild = (child) => {
    if (isCanvasLoading() && child.kind !== "action") { waitingChildRef.current = child; return; }
    // Leaving the highlighter for anything else restores the previous style.
    if (customToolRef.current === "highlighter" && child.kind !== "highlighter") {
      restoreHighlighter();
      setCustomTool(null);
      window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    }
    // Switching away from an armed Code Block, Markdown box, Table or Comment tool disarms it.
    if (CLICK_TO_PLACE_TOOLS.includes(customToolRef.current) && child.tool !== customToolRef.current) {
      setCustomTool(null);
      window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    }
    const api = apiRef.current;
    if (child.kind === "action") {
      if (child.action === "todo") onOpenTodoTab?.();
      return;
    }
    if (child.kind === "insert") {
      window.dispatchEvent(new CustomEvent(child.event));
      return;
    }
    if (child.kind === "custom") {
      window.dispatchEvent(new CustomEvent("sketchizi:activate-tool", { detail: { tool: child.tool } }));
      setCustomTool(child.tool);
      return;
    }
    if (child.kind === "preset" || child.kind === "stamp") {
      // Armed like every shape: the drag (presetShapeDrawing.js) or click (stampPlacement.js) on the canvas creates it.
      const customType = armedIdOfChild(child);
      api?.setActiveTool?.({ type: "custom", customType });
      api?.setCursor?.("crosshair");
      setActiveTool(customType);
      setCustomTool(null);
      return;
    }
    if (child.kind === "highlighter") {
      if (customToolRef.current !== "highlighter") {
        const state = api?.getAppState?.() || {};
        highlighterSavedRef.current = {
          strokeColor: state.currentItemStrokeColor || "#1e1e1e",
          opacity: state.currentItemOpacity ?? 100,
          strokeWidth: state.currentItemStrokeWidth ?? 2,
        };
      }
      api?.setActiveTool?.({ type: "freedraw" });
      api?.updateScene?.({ appState: { currentItemStrokeColor: HIGHLIGHTER_DEFAULTS.strokeColor, currentItemOpacity: HIGHLIGHTER_DEFAULTS.opacity, ...strokeWidthAppStatePatch(HIGHLIGHTER_DEFAULTS.strokeWidth) } });
      window.dispatchEvent(new CustomEvent("sketchizi:activate-tool", { detail: { tool: "highlighter" } }));
      setActiveTool("freedraw");
      setCustomTool("highlighter");
      return;
    }
    // Variants (sharp vs rounded rectangle, arrow flavours) are recorded into the
    // per-canvas tool presets. The preset controller re-applies the remembered
    // style on every tool switch, so writing currentItem* directly would be undone.
    if (child.record && typeof onToolStyleChange === "function") {
      onToolStyleChange(child.record.targets, child.record.patch, { syncAppState: true });
    }
    if (child.tool === "freedraw") setMousePen(child.id === "mouse-pen");
    activateTool({ child, root: rootRef.current, apiRef });
    setActiveTool(child.tool);
    setCustomTool(null);
  };
  runChildRef.current = runChild;

  const rememberChild = (child) => {
    setSlotMemory((memory) => (memory[child.slotId] === child.id ? memory : { ...memory, [child.slotId]: child.id }));
    if (isMoreChild(child)) setMoreTool(child.id);
  };

  /* ---------------------------------------------------------------- pinned favourites */
  const flashPinNote = (message) => {
    clearTimer(pinNoteTimerRef);
    setPinNote(message);
    if (message) pinNoteTimerRef.current = window.setTimeout(() => { pinNoteTimerRef.current = null; setPinNote(null); }, PIN_NOTE_MS);
  };
  const togglePinChild = (child) => {
    const result = togglePin(pins, child.id);
    setPins(result.pins);
    if (result.reason === "limit") flashPinNote(`Pin limit reached (${MAX_PINNED}). Right-click a pinned tool to unpin it.`);
    else if (result.pinned) flashPinNote(`Pinned ${child.label} to the dock`);
    else if (!result.reason) flashPinNote(`Unpinned ${child.label}`);
  };
  const cancelLongPress = () => clearTimer(longPressTimerRef);
  const startLongPress = (child, event) => {
    if (event.pointerType === "mouse") return;
    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressedIdRef.current = child.id;
      togglePinChild(child);
    }, LONG_PRESS_PIN_MS);
  };

  const chooseChild = (child, event) => {
    if (!isPhone) closeOpenPanels(); // the icon library, say
    rememberChild(child);
    if (!retypeSelection(child)) runChild(child);
    closeMenu();
    if (child.kind === "insert") return; // the list has the focus now
    // The canvas takes the focus back, so Delete, arrow keys, Space and Ctrl+Z act on the drawing and not on the dock
    // button. Someone moving through the dock with the keyboard stays in it.
    const fromKeyboard = event?.detail === 0;
    const slotId = openSlotRef.current;
    window.requestAnimationFrame(() => {
      if (fromKeyboard) (slotButtonRefs.current[slotId] || slotButtonRefs.current.more)?.focus();
      else focusVisibleCanvas();
    });
  };

  // Keyboard shortcuts take the exact same runChild path as a click, and never move the focus.
  const chooseChildFromKeyboard = (child) => {
    if (!isPhone) closeOpenPanels();
    rememberChild(child);
    runChild(child);
  };

  /* ---------------------------------------------------------------- keyboard shortcuts */
  // ONE listener, installed once. It reads the latest closures through a ref so
  // it never needs re-registering; the registry replaces (never duplicates) it.
  const shortcutRef = useRef(null);
  shortcutRef.current = { chooseChildFromKeyboard, canEdit, activeChildId: activeChild?.id || null };
  const platform = useRef(detectPlatform()).current;
  useEffect(() => {
    const handler = createShortcutKeydownHandler({
      getContext: () => ({
        platform,
        canEdit: shortcutRef.current.canEdit,
        isEditingCanvasText: () => Boolean(apiRef.current?.getAppState?.()?.editingTextElement),
        // Other tabs hide the canvas: their keys (and Shift+D / D for the theme) are not the dock's.
        // The Thinking Board owns its own single-key tools (V H N C G L P E T S); the hidden canvas dock must not eat them.
        isBlocked: () => Boolean(document.querySelector(".startup-canvas-chooser, .design-studio-screen, .app.is-thinking-active, .desktop-canvas-view-hidden")),
      }),
      activate: (definition) => {
        // Plain V is Select; pressing it again while Select is already active toggles Lasso (and back).
        const toolId = definition.scope === "primary" ? resolveSelectToggle(definition.toolId, shortcutRef.current.activeChildId) : definition.toolId;
        // P is the pen used last; Alt+Shift+P is always the Pencil.
        const child = findChild(definition.scope === "primary" && toolId === "pen" && isMousePen() ? "mouse-pen" : toolId);
        if (child) shortcutRef.current.chooseChildFromKeyboard(child);
      },
    });
    return installShortcutListener(window, handler);
  }, [apiRef, platform]);

  const rememberedChild = (slot) => {
    if (slot.pinned) return slot.tools[0]; // a pinned tool is always itself, whichever pen was used last
    const child = findChild(slotMemory[slot.id]) || slot.tools[0];
    return child.id === "pen" ? findChild(isMousePen() ? "mouse-pen" : "pen") : child;
  };
  const isArmed = (child) => activeId === armedIdOfChild(child);

  // One click on a tool with several kinds arms the kind used last and opens the menu to change it.
  // On a phone the first tap just arms the tool, because the menu would cover the drawing; tap again, or use the options
  // bar, for the menu.
  const handleSlotClick = (slot, event) => {
    if (!isGroupedSlot(slot)) { chooseChild(rememberedChild(slot), event); return; }
    if (openSlotRef.current === slot.id) { closeMenu(); return; }
    if (slot.more) { openForRef.current = activeId; openMenu(slot.id); return; }
    const child = rememberedChild(slot);
    const arm = isPersistentTool(child) && !isArmed(child);
    openForRef.current = arm ? armedIdOfChild(child) : activeId;
    if (arm) {
      const connectors = liveConnectors();
      runChild(child);
      setRetype(connectors?.type === child.tool ? connectors : null);
    }
    if (isRow && arm) { closeMenu(); return; }
    openMenu(slot.id);
  };

  /* ---------------------------------------------------------------- tooltips (mouse only) */
  const showTooltip = (target, label, event) => {
    if (event.pointerType !== "mouse" || isRow) return;
    clearTimer(tooltipTimerRef);
    const button = event.currentTarget;
    tooltipTimerRef.current = window.setTimeout(() => {
      tooltipTimerRef.current = null;
      const nav = navRef.current;
      if (openSlotRef.current === target || !nav || !button.isConnected) return;
      const top = Math.round(button.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientTop + button.offsetHeight / 2);
      setTooltip({ label, top });
    }, TOOLTIP_DELAY_MS);
  };
  const hideTooltip = () => { clearTimer(tooltipTimerRef); setTooltip(null); };

  /* ---------------------------------------------------------------- keyboard */
  const focusSlotByOffset = (slotId, offset) => {
    const ids = renderSlots.flatMap((slot) => (slot.more && !isRow && onOpenIcons ? ["icons", slot.id] : [slot.id]));
    const next = ids[(ids.indexOf(slotId) + offset + ids.length) % ids.length];
    slotButtonRefs.current[next]?.focus();
  };
  const focusFirstMenuItem = () => window.requestAnimationFrame(() => menuRef.current?.querySelector("button")?.focus());
  const handleSlotKeyDown = (slot, event) => {
    const [next, previous, into] = isRow ? ["ArrowRight", "ArrowLeft", "ArrowUp"] : ["ArrowDown", "ArrowUp", "ArrowRight"];
    if (isGroupedSlot(slot) && (event.key === "Enter" || event.key === into)) {
      event.preventDefault();
      openForRef.current = activeId;
      openMenu(slot.id);
      focusFirstMenuItem();
    } else if (event.key === next) { event.preventDefault(); focusSlotByOffset(slot.id, 1); }
    else if (event.key === previous) { event.preventDefault(); focusSlotByOffset(slot.id, -1); }
  };
  const handleChildKeyDown = (event) => {
    const buttons = [...menuRef.current.querySelectorAll("button")];
    const index = buttons.indexOf(event.currentTarget);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: ICON_COLUMNS, ArrowUp: -ICON_COLUMNS }[event.key];
    if (openSlot?.iconGrid && step && !(event.key === "ArrowLeft" && index === 0)) { event.preventDefault(); buttons[index + step]?.focus(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); buttons[(index + 1) % buttons.length]?.focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); buttons[(index - 1 + buttons.length) % buttons.length]?.focus(); }
    else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const slotId = openSlotRef.current;
      closeMenu();
      slotButtonRefs.current[slotId]?.focus();
    }
  };

  const stampColors = useSyncExternalStore(subscribeStampColors, getStampColors);
  const openSlot = showAll ? renderSlots.find((slot) => slot.id === openSlotId && isGroupedSlot(slot)) : null;
  if (isPhone) return <PhoneDock apiRef={apiRef} activeChild={activeChild} selectedCount={selected.length} canEdit={canEdit} onChoose={chooseChild} onOpenIcons={onOpenIcons} onOpenLayers={onOpenLayers}
    penChild={rememberedChild(findSlot("freehand"))} isEmpty={!(apiRef.current?.getSceneElements?.() || []).length} />;
  const stampOf = (child) => (child?.stamp ? stampLook(stampColors[child.stamp], isDarkTheme) : null);
  // The phone's row keeps its own look. Both pens are the pen on their button; pinned, the mouse pen is itself.
  const glyph = (child, size, on, pinned = false) => (isRow ? <DockIcon name={child.id} size={size} /> : <DockGlyph name={child.id === "mouse-pen" && !pinned ? "pen" : child.id} size={22} on={on} color={stampOf(child)?.fill} />);
  const childArt = (child, group) => {
    if (!isRow) return plateSample(child.id) || <DockGlyph name={child.id} size={openSlot.iconGrid ? 22 : 20} color={stampOf(child)?.fill} />;
    return (child.stamp && dockStamp(child.stamp, stampOf(child))) || (group.label !== "Pinned" && dockSample(child.id)) || <DockIcon name={child.id} size={openSlot.iconGrid ? 22 : undefined} />;
  };
  const menuGroups = openSlot ? openSlot.groups || [{ label: null, tools: openSlot.tools }] : [];
  return (
    <nav
      ref={navRef}
      className={`sketchizi-tool-sidebar${isDarkTheme ? " is-dark" : ""}${nativeMenuOpen ? " is-menu-open" : ""}${showAll ? " is-expanded" : ""}${isRow ? " is-row" : " is-plate"}`}
      aria-label="Drawing tools"
      aria-hidden={nativeMenuOpen}
      inert={inertAttr(nativeMenuOpen)}
      data-canvas-revision={canvasRevision}
      style={{ "--dd-count": renderSlots.length + (onOpenIcons && !isRow ? 1 : 0) }}
    >
      {!isRow && <DockInk />}
      <div className="sketchizi-tool-sidebar-list" id="sketchizi-tool-sidebar-list" role="toolbar" aria-orientation={isRow ? "horizontal" : "vertical"} aria-label="All drawing tools" inert={inertAttr(!showAll)}>
        {renderSlots.map((slot, slotIndex) => {
          const grouped = isGroupedSlot(slot);
          const isActive = activeSlotId === slot.id;
          // One button glows: the tool in use. More and the icon library, when open, have a flat tile beside it.
          const looksActive = isActive && (isRow ? !openSlotId || openSlotId === slot.id : !(slot.more && openSlotId === slot.id));
          const shown = slot.more ? (isActive ? activeChild : null)
            : isActive && activeChild && !slot.pinned ? activeChild : rememberedChild(slot);
          const label = slot.more ? (isActive ? `${slot.label}: ${shown.label}` : slot.label)
            : slot.pinned ? `${shown.label} (pinned, right-click to unpin)`
              : grouped ? `${slot.label}: ${shown.label}` : shown.label;
          const tip = slot.more ? isRow ? "More tools" : "More tools: notes, code, table, templates, image" : tooltipLabelWithShortcuts(shown, platform);
          return (
            <React.Fragment key={slot.id}>
              {slot.more && !isRow && onOpenIcons && (
                <button type="button" ref={(node) => { slotButtonRefs.current.icons = node; }} className={`sketchizi-tool-sidebar-button${iconsOpen && !openSlotId ? " is-open" : ""}`} data-slot="icons"
                  aria-label={iconsOpen ? "Close icon library" : "Open icon library"} aria-expanded={iconsOpen} disabled={!canEdit}
                  onClick={() => { hideTooltip(); onOpenIcons(); }} onPointerEnter={(event) => showTooltip("icons", "Icon library: clouds, databases, logos. Press /", event)} onPointerLeave={hideTooltip}
                  onKeyDown={(event) => { const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]; if (step) { event.preventDefault(); focusSlotByOffset("icons", step); } }}>
                  <DockGlyph name="icons" size={27} />
                </button>
              )}
              <button
                type="button"
                ref={(node) => { slotButtonRefs.current[slot.id] = node; if (slotIndex === 0) firstSlotButtonRef.current = node; }}
                className={`sketchizi-tool-sidebar-button${looksActive ? " is-active" : ""}${grouped && !slot.more ? " has-children" : ""}${openSlotId === slot.id ? " is-open" : ""}${slot.pinned ? " is-pinned" : ""}`}
                aria-label={label}
                aria-pressed={isActive}
                aria-haspopup={grouped ? "true" : undefined}
                aria-expanded={grouped ? openSlotId === slot.id : undefined}
                data-slot={slot.id}
                disabled={!canEdit}
                onClick={(event) => handleSlotClick(slot, event)}
                onContextMenu={slot.pinned ? (event) => { event.preventDefault(); togglePinChild(slot.tools[0]); } : undefined}
                onPointerEnter={(event) => showTooltip(slot.id, tip, event)}
                onPointerLeave={hideTooltip}
                onKeyDown={(event) => handleSlotKeyDown(slot, event)}
              >
                {glyph(shown || { id: "more" }, 22, looksActive, slot.pinned)}
              </button>
              {sectionBreakAfter(slot, slotIndex, renderSlots) && !isRow && <div className="sketchizi-tool-sidebar-divider" aria-hidden="true" />}
            </React.Fragment>
          );
        })}
      </div>

      {openSlot && (
        <div
          ref={menuRef}
          className={`sketchizi-tool-sidebar-child-rail${openSlot.iconGrid ? " is-icons" : ""}`}
          role="toolbar"
          aria-orientation="vertical"
          aria-label={openSlot.more ? openSlot.label : `${openSlot.label} tools`}
          style={isRow ? undefined : { top: menuTop ?? 0, visibility: menuTop === null ? "hidden" : undefined }}
        >
          {!isRow && MENU_TITLES[openSlot.id] && <div className="sketchizi-tool-sidebar-heading" aria-hidden="true">{MENU_TITLES[openSlot.id]}</div>}
          {menuGroups.map((group) => (
            <div key={group.label || "tools"} className="sketchizi-tool-sidebar-group" role={group.label ? "group" : undefined} aria-label={group.label || undefined}>
              {group.label && <div className="sketchizi-tool-sidebar-heading" aria-hidden="true">{group.label}</div>}
              {group.tools.map((child) => {
                const isCurrent = (retype && retype.type === child.tool ? retype.variantId : activeChild?.id) === child.id;
                const isPinnedChild = pins.includes(child.id);
                const keyLabel = dockKeyLabel(child, platform) || child.tip || "";
                return (
                  <button
                    key={child.id}
                    type="button"
                    className={`sketchizi-tool-sidebar-child${isCurrent ? " is-active" : ""}`}
                    aria-label={child.label}
                    title={tooltipLabelWithShortcuts(child, platform)}
                    aria-pressed={isCurrent}
                    data-tool={child.id}
                    data-pinned={isPinnedChild ? "true" : undefined}
                    aria-keyshortcuts={ariaKeyShortcuts(child.id, platform) || undefined}
                    disabled={!canEdit}
                    onClick={(event) => {
                      // A long press just pinned this tool; the click that follows the release must not also run it.
                      if (longPressedIdRef.current === child.id) { longPressedIdRef.current = null; return; }
                      chooseChild(child, event);
                    }}
                    onContextMenu={(event) => { event.preventDefault(); togglePinChild(child); }}
                    onPointerDown={(event) => startLongPress(child, event)}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onPointerLeave={(event) => { cancelLongPress(); hideTooltip(event); }}
                    onKeyDown={handleChildKeyDown}
                  >
                    {childArt(child, group)}
                    {!openSlot.iconGrid && <span className="sketchizi-tool-sidebar-name">{child.short || child.label}</span>}
                    {isPinnedChild && <span className="sketchizi-tool-sidebar-pinned" aria-hidden="true"><DockIcon name="pin" size={14} /></span>}
                    {keyLabel && !openSlot.iconGrid && <span className="sketchizi-tool-sidebar-key" aria-hidden="true">{keyLabel}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {openSlot.more && !isRow && (
            <div className="sketchizi-tool-sidebar-group" role="group" aria-label="Page">
              <button type="button" className="sketchizi-tool-sidebar-child" aria-label="Web embed" disabled={!canEdit} onKeyDown={handleChildKeyDown} onClick={() => { closeMenu(); apiRef.current?.setActiveTool?.({ type: "embeddable" }); focusVisibleCanvas(); }}>
                <DockGlyph name="embed" size={20} /><span className="sketchizi-tool-sidebar-name">Web embed</span>
              </button>
              {onOpenLayers && <button type="button" className="sketchizi-tool-sidebar-child" aria-label="Layers" onKeyDown={handleChildKeyDown} onClick={() => { closeMenu(); onOpenLayers(); }}>
                <DockGlyph name="layers" size={20} /><span className="sketchizi-tool-sidebar-name">Layers</span>
              </button>}
            </div>
          )}
        </div>
      )}

      {pinNote && <div className="sketchizi-tool-sidebar-pin-note" role="status">{pinNote}</div>}

      {tooltip && !openSlotId && (
        <div className="sketchizi-tool-sidebar-tooltip" role="tooltip" style={{ top: tooltip.top }}>{tooltip.label}</div>
      )}

      {/* Folded: only the tool in use. */}
      <button
        type="button"
        className="sketchizi-tool-sidebar-active"
        aria-label={`Active tool: ${pillChild.label}. Expand drawing tools`}
        aria-expanded={showAll}
        aria-controls="sketchizi-tool-sidebar-list"
        hidden={showAll}
        disabled={!canEdit}
        onClick={handleExpandClick}
      >
        {glyph(pillChild, 20, true)}
      </button>
    </nav>
  );
}
