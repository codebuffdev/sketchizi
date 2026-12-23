import { useCallback, useEffect, useRef, useState } from "react";
import { dockSignature, resolveDockView, RETURN_TO_PRIMARY_KEYS } from "./dockViewModel.js";
import { dockToolIdOf } from "../../features/canvas/presetShapes.js";
import { defaultSlotMemory, resolveActiveChild } from "./primaryDockModel.js";

const CUSTOM_TOOLS = ["bucketfill", "autoshape", "highlighter", "codeblock", "markdownbox", "table", "commentpin"];

/**
 * Owns the shared bottom-center slot state. Both docks receive the result, so
 * they can never both render. Reads Excalidraw live state each render (the
 * canvas re-renders on canvasRevision), like the docks did before.
 */
export default function useDockView({ apiRef, selectedElements = [], canvasRevision = 0 }) {
  const [customTool, setCustomTool] = useState(null);
  const [dismissed, setDismissed] = useState(null);
  const customToolRef = useRef(null);
  customToolRef.current = customTool;

  useEffect(() => {
    const onActivate = (event) => {
      const tool = String(event.detail?.tool || "").toLowerCase();
      if (CUSTOM_TOOLS.includes(tool)) setCustomTool(tool);
    };
    const onClear = () => setCustomTool(null);
    window.addEventListener("sketchizi:activate-tool", onActivate);
    window.addEventListener("sketchizi:clear-custom-tool", onClear);
    return () => {
      window.removeEventListener("sketchizi:activate-tool", onActivate);
      window.removeEventListener("sketchizi:clear-custom-tool", onClear);
    };
  }, []);

  const readContext = useCallback(() => {
    const api = apiRef?.current;
    const appState = api?.getAppState?.() || {};
    const ids = Object.entries(appState.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id);
    const live = (api?.getSceneElements?.() || []).filter((el) => ids.includes(el.id) && !el.isDeleted && !el.deleted);
    const selected = appState.selectedElementIds && typeof appState.selectedElementIds === "object"
      ? live
      : selectedElements.filter((el) => el && !el.isDeleted && !el.deleted);
    const editing = appState.editingTextElement?.type === "text" ? appState.editingTextElement : null;
    return {
      activeTool: dockToolIdOf(appState.activeTool).toLowerCase(),
      customTool: customToolRef.current,
      selectedTypes: selected.map((el) => el.type),
      selectedType: selected.length > 0 && selected.every((el) => el.type === selected[0].type) ? selected[0].type : null,
      selectionKey: selected.map((el) => el.id).sort().join("|"),
      editingText: Boolean(editing),
    };
  }, [apiRef, selectedElements]);

  void canvasRevision; // re-render trigger only
  const context = readContext();
  const dockView = resolveDockView(context, dismissed);
  const activeChild = resolveActiveChild({
    activeToolType: context.activeTool, customTool: context.customTool,
    selectedType: context.selectedType, selectedRounded: false, slotMemory: defaultSlotMemory(),
  });

  // Record a dismissal for whatever the context is AFTER Excalidraw applied a change.
  const dismissAfterFrame = useCallback(() => {
    window.requestAnimationFrame(() => setDismissed(dockSignature(readContext())));
  }, [readContext]);

  /** `< [icon] Tools` chip: drop the creation tool, then show the Primary Dock. */
  const returnToPrimary = useCallback(() => {
    const api = apiRef?.current;
    if (customToolRef.current) window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    api?.setActiveTool?.({ type: "selection" });
    dismissAfterFrame();
  }, [apiRef, dismissAfterFrame]);

  // Escape / V / H return to Primary. Capture phase so it works while extended.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (!RETURN_TO_PRIMARY_KEYS.includes(event.key)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (event.key !== "Escape" && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable)) return;
      if (apiRef?.current?.getAppState?.()?.editingTextElement) return;
      dismissAfterFrame();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [apiRef, dismissAfterFrame]);

  return { dockView, activeToolIconId: activeChild?.id || "select", returnToPrimary };
}
