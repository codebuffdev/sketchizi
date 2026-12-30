import { isTypingTarget } from "../commands/keyboardShortcutRegistry.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { getInitialThemeMode, THEME_PREFERENCE_KEY } from "./themePreference.js";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { applyCanvasThemeBackground } from "./canvasTheme.js";
import { applyCanvasAppearance } from "./canvasAppearance.js";

export {
  RECENT_CUSTOM_COLORS_KEY,
  MAX_RECENT_CUSTOM_COLORS,
  addRecentCustomColor,
  normalizeRecentCustomColors,
  readRecentCustomColors,
} from "./recentCustomColors.js";
export { useRecentCustomColors } from "./useRecentCustomColors.js";

export const SKIP_LOCAL_DRAFT_PROMPT_KEY = "sketchizi-skip-local-draft-prompt";

export function readSkipLocalDraftPrompt() {
  try { return localStorage.getItem(SKIP_LOCAL_DRAFT_PROMPT_KEY) === "true"; } catch { return false; }
}

export function useSketchiziPreferences({ apiRef, apiReady = false, closePanel, openPanel, togglePanel, activePanel, connectionMode, selectedCount, toggleGrid, activateSelectionTool, setMinimapOpen, searchRef, fileActionsRef, sketchReady, savedSketch = null, canEdit = true, canvasAppearance = "clean", setCanvasAppearance = () => {} }) {
  const [themeModeState, setThemeModeState] = useState(() => getInitialThemeMode());
  const themeMode = themeModeState;
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const isDarkTheme = themeMode === "dark" || (themeMode === "system" && systemDark);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const setThemeMode = useCallback((nextMode) => {
    setThemeModeState((current) => {
      const resolved = typeof nextMode === "function" ? nextMode(current) : nextMode;
      return ["light", "dark", "system"].includes(resolved) ? resolved : "dark";
    });
  }, []);
  // "Always keep as draft": closing an unsaved tab then keeps it in
  // Recently closed / Local drafts without showing the confirmation dialog.
  const [skipLocalDraftPrompt, setSkipLocalDraftPromptState] = useState(() => readSkipLocalDraftPrompt());
  const setSkipLocalDraftPrompt = useCallback((value) => {
    setSkipLocalDraftPromptState(Boolean(value));
    try { localStorage.setItem(SKIP_LOCAL_DRAFT_PROMPT_KEY, value ? "true" : "false"); } catch {}
  }, []);
  const markCanvasBackgroundCustom = useCallback(() => {}, []);
  const useThemeDefaultBackground = useCallback(() => {
    setCanvasAppearance("clean");
    applyCanvasAppearance(apiRef.current, "clean", isDarkTheme, CaptureUpdateAction.NEVER);
  }, [apiRef, isDarkTheme, setCanvasAppearance]);

  useEffect(() => { try { localStorage.setItem(THEME_PREFERENCE_KEY, themeMode); } catch {} }, [themeMode]);
  useEffect(() => {
    const root = document.documentElement; root.dataset.sketchiziTheme = isDarkTheme ? "dark" : "light";
    return () => { delete root.dataset.sketchiziTheme; };
  }, [isDarkTheme]);
  useEffect(() => {
    if (!apiReady || !sketchReady) return undefined;

    // Excalidraw applies `theme` and restored scene state during its own update
    // cycle. Reconcile after that cycle (two animation frames), not inline with
    // React's render or a potentially stale onChange snapshot.
    let firstFrame = 0;
    let secondFrame = 0;
    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (canvasAppearance === "clean") applyCanvasThemeBackground(apiRef.current, isDarkTheme);
        else applyCanvasAppearance(apiRef.current, canvasAppearance, isDarkTheme, CaptureUpdateAction.NEVER, { restyleShapes: false });
      });
    });
    return () => {
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [apiRef, apiReady, isDarkTheme, savedSketch, sketchReady, canvasAppearance]);

  const fitDiagram = useCallback(() => {
    const api = apiRef.current; if (!api) return;
    const elements = api.getSceneElements().filter((element) => !element.isDeleted); if (!elements.length) return;
    if (api.setViewport) api.setViewport({ target: elements, fit: "contain" });
    else api.scrollToContent?.(elements, { fitToViewport: true, animate: true });
  }, [apiRef]);

  // Capture phase and consumed, or the editor opens its own Help window behind this one.
  useEffect(() => {
    const openShortcuts = (event) => {
      if (event.key !== "?" && !(event.shiftKey && event.key === "/")) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openPanel("shortcuts");
    };
    window.addEventListener("keydown", openShortcuts, true);
    return () => window.removeEventListener("keydown", openShortcuts, true);
  }, [openPanel]);

  // F and G before the editor sees them: once the canvas has the focus, F also picks its Frame tool, and G opens its own
  // colour panel when a shape is selected.
  useEffect(() => {
    const beforeEditor = (event) => {
      const run = { f: fitDiagram, g: toggleGrid }[event.key.toLowerCase()];
      if (!run || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || isTypingTarget(event.target)) return;
      if (document.querySelector(".desktop-canvas-view-hidden, .startup-canvas-chooser, .design-studio-screen")) return;
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    window.addEventListener("keydown", beforeEditor, true);
    return () => window.removeEventListener("keydown", beforeEditor, true);
  }, [fitDiagram, toggleGrid]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const target = event.target;
      const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
      const plainKey = !event.ctrlKey && !event.metaKey && !event.altKey;
      const key = event.key.toLowerCase();
      if (isTyping) return;
      if (event.key === "/" && plainKey) { // Ctrl+/ is a Notebook's Markdown source
        if (!canEdit) return;
        event.preventDefault();
        openPanel("icon-library");
        requestAnimationFrame(() => searchRef.current?.focus());
        return;
      }
      if (!plainKey) return;
      if (key === "d") { event.preventDefault(); setThemeMode((mode) => mode === "dark" ? "light" : "dark"); return; }
      if (!event.shiftKey && key === "g") { event.preventDefault(); toggleGrid(); return; }
      if (key === "p" && event.shiftKey && selectedCount > 0) { event.preventDefault(); togglePanel("properties"); return; }
      if (key === "m") { event.preventDefault(); setMinimapOpen((open) => !open); return; }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canEdit, openPanel, searchRef, selectedCount, setMinimapOpen, toggleGrid, togglePanel]);

  useEffect(() => {
    const handleResetCanvas = (event) => {
      const target = event.target?.closest?.('button, [role="button"], a');
      if (!target) return;
      if (target.textContent?.replace(/\s+/g, " ").trim().toLowerCase() !== "reset the canvas") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      if (!canEdit) return;
      // All destructive replacement actions use the same confirmation,
      // cloud detachment, history reset, and local document initialization.
      fileActionsRef.current.createNewFile?.();
    };
    document.addEventListener("click", handleResetCanvas, true);
    return () => document.removeEventListener("click", handleResetCanvas, true);
  }, [canEdit, fileActionsRef]);

  return { themeMode, setThemeMode, systemDark, isDarkTheme, fitDiagram, markCanvasBackgroundCustom, useThemeDefaultBackground, skipLocalDraftPrompt, setSkipLocalDraftPrompt };
}
