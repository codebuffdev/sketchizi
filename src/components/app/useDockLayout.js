import { useSyncExternalStore } from "react";

/** Phones (upright and sideways) and windows of that size: the drawing tools become one row along the bottom. */
export const DOCK_ROW_QUERY = "(max-width: 767.98px), (max-height: 519.98px)";
/** Below this the full options bar no longer fits beside the tools: it becomes labelled buttons that open small sheets. */
export const OPTIONS_COMPACT_QUERY = "(max-width: 1199.98px), (max-height: 519.98px)";

function useMediaQuery(query) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.("change", notify);
      return () => list?.removeEventListener?.("change", notify);
    },
    () => Boolean(window.matchMedia?.(query).matches),
    () => false,
  );
}

export const useDockRow = () => useMediaQuery(DOCK_ROW_QUERY);
export const useCompactOptions = () => useMediaQuery(OPTIONS_COMPACT_QUERY);

/** Options bar -> dock: open the menu of the tool in use (phones have a "Shape" / "Arrow" / "Pen" button for it). */
export const TOGGLE_TOOL_MENU_EVENT = "sketchizi:toggle-tool-menu";
