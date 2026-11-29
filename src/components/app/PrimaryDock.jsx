import React, { useEffect, useRef, useState } from "react";
import { strokeWidthAppStatePatch } from "../../features/canvas/strokeWidthKey.js";
import { insertPresetShape } from "../../features/canvas/presetShapeInsertion.js";
import { DockIcon } from "./primaryDockIcons.jsx";
import {
  HIGHLIGHTER_DEFAULTS,
  defaultSlotMemory,
  findChild,
  resolveActiveChild,
  tooltipLabelWithShortcuts,
} from "./primaryDockModel.js";
import { PRIMARY_BAR_ITEMS } from "./dockViewModel.js";
import {
  ariaKeyShortcuts,
  shortcutLabelsForTool,
  createShortcutKeydownHandler,
  detectPlatform,
  installShortcutListener,
} from "../../features/commands/keyboardShortcutRegistry.js";
import { INSERT_IMAGE_EVENT } from "../../features/canvas/imageImport/imageImportModel.js";

const CUSTOM_TOOLS = ["bucketfill", "autoshape", "highlighter", "codeblock"];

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
  dockView = "primary",
  onToolStyleChange = null,
  onOpenTodoTab = null,
}) {
  const [activeTool, setActiveTool] = useState(() => apiRef.current?.getAppState?.()?.activeTool?.type || "selection");
  const [customTool, setCustomTool] = useState(null);
  const [slotMemory, setSlotMemory] = useState(defaultSlotMemory);

  const customToolRef = useRef(null);
  const highlighterSavedRef = useRef(null);

  customToolRef.current = customTool;

  useEffect(() => {
    const nextTool = apiRef.current?.getAppState?.()?.activeTool?.type;
    if (nextTool) setActiveTool(nextTool);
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
      if (!event.target?.closest?.(".sketchizi-tool-sidebar button")) setCustomTool(null);
    };
    // The Code Block layer disarms itself after placing a card (or on Esc).
    const clearCodeBlockTool = () => { if (customToolRef.current === "codeblock") setCustomTool(null); };
    window.addEventListener("sketchizi:activate-tool", syncCustomTool);
    window.addEventListener("sketchizi:clear-custom-tool", clearCodeBlockTool);
    window.addEventListener("click", clearCustomTool, true);
    return () => {
      window.removeEventListener("sketchizi:activate-tool", syncCustomTool);
      window.removeEventListener("sketchizi:clear-custom-tool", clearCodeBlockTool);
      window.removeEventListener("click", clearCustomTool, true);
    };
  }, []);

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
  const selectedType = selected.length > 0 && selected.every((element) => element.type === selected[0].type)
    ? selected[0].type
    : null;
  const selectedRounded = selectedType === "rectangle" && Boolean(selected[0]?.roundness);

  const activeChild = resolveActiveChild({ activeToolType: activeTool, customTool, selectedType, selectedRounded, slotMemory });

  /* ---------------------------------------------------------------- activation */
  const runChild = (child) => {
    // Leaving the highlighter for anything else restores the previous style.
    if (customToolRef.current === "highlighter" && child.kind !== "highlighter") {
      restoreHighlighter();
      setCustomTool(null);
      window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    }
    // Switching away from an armed Code Block tool disarms it.
    if (customToolRef.current === "codeblock" && child.tool !== "codeblock") {
      setCustomTool(null);
      window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    }
    const api = apiRef.current;
    if (child.kind === "action") {
      if (child.action === "todo") onOpenTodoTab?.();
      return;
    }
    if (child.kind === "custom") {
      window.dispatchEvent(new CustomEvent("sketchizi:activate-tool", { detail: { tool: child.tool } }));
      setCustomTool(child.tool);
      return;
    }
    if (child.kind === "preset") {
      insertPresetShape(api, child.preset);
      setActiveTool("selection");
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
    activateTool({ child, root: rootRef.current, apiRef });
    setActiveTool(child.tool);
    setCustomTool(null);
  };

  const rememberChild = (child) => setSlotMemory((memory) => ({ ...memory, [child.slotId]: child.id }));
  // Click and keyboard take the exact same runChild path (record/preset logic
  // untouched). Style-capable tools make the Extended dock replace this bar
  // (see useDockView); nothing here collapses anything.
  const chooseChild = (child) => {
    rememberChild(child);
    runChild(child);
  };
  const chooseChildFromKeyboard = (child) => {
    rememberChild(child);
    runChild(child);
  };

  /* ---------------------------------------------------------------- keyboard shortcuts */
  // ONE listener, installed once. It reads the latest closures through a ref so
  // it never needs re-registering; the registry replaces (never duplicates) it.
  const shortcutRef = useRef(null);
  shortcutRef.current = { chooseChildFromKeyboard, canEdit };
  const platform = useRef(detectPlatform()).current;
  useEffect(() => {
    const handler = createShortcutKeydownHandler({
      getContext: () => ({
        platform,
        canEdit: shortcutRef.current.canEdit,
        isEditingCanvasText: () => Boolean(apiRef.current?.getAppState?.()?.editingTextElement),
        isBlocked: () => Boolean(document.querySelector(".startup-canvas-chooser, .design-studio-screen")),
      }),
      activate: (definition) => {
        const child = findChild(definition.toolId);
        if (child) shortcutRef.current.chooseChildFromKeyboard(child);
      },
    });
    return installShortcutListener(window, handler);
  }, [apiRef, platform]);

  // Only ONE dock lives in the bottom-center slot. Hooks above keep running
  // (shortcuts, custom tools); this bar just does not render while extended.
  if (dockView === "extended") return null;

  return (
    <nav
      className={`sketchizi-tool-sidebar sk-primary-dock${isDarkTheme ? " is-dark" : ""}${nativeMenuOpen ? " is-menu-open" : ""}`}
      aria-label="Drawing tools"
      aria-hidden={nativeMenuOpen}
      inert={nativeMenuOpen}
      data-dock-view="primary"
      data-canvas-revision={canvasRevision}
    >
      <div className="sk-primary-dock-bar" role="toolbar" aria-orientation="horizontal" aria-label="All drawing tools">
        {PRIMARY_BAR_ITEMS.map((item) => {
          if (item.kind === "divider") return <span key={item.id} className="sk-primary-dock-divider" role="separator" aria-orientation="vertical" />;
          const child = findChild(item.child);
          // Shape/Arrow/Draw/Text light up for any variant in their slot; Image and
          // Frame share a slot in the model but are separate buttons here.
          const sharesSlot = child.slotId !== "media";
          const active = Boolean(activeChild) && (activeChild.id === child.id || (sharesSlot && activeChild.slotId === child.slotId));
          const labels = shortcutLabelsForTool(child.id, platform);
          const shortcut = labels.find((label) => !label.includes("+")) || labels[0] || "";
          return (
            <button
              key={child.id}
              type="button"
              className={`sk-primary-dock-tool${active ? " is-active" : ""}`}
              aria-label={`${item.label}${shortcut ? ` (${shortcut})` : ""}`}
              aria-pressed={active}
              aria-keyshortcuts={ariaKeyShortcuts(child.id, platform) || undefined}
              title={tooltipLabelWithShortcuts(child, platform)}
              data-tool={child.id}
              disabled={!canEdit}
              onClick={() => chooseChild(child)}
            >
              <DockIcon name={child.id} size={18} />
              <span className="sk-primary-dock-label">{item.label}</span>
              {shortcut && <kbd className="sk-primary-dock-kbd">{shortcut}</kbd>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
