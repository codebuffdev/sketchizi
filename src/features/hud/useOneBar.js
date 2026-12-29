import { useSyncExternalStore } from "react";

/** From this width up the menu, files, tabs, save state, AI and Share are one bar (window-controls-overlay.css). Phones keep their own layout. */
export const ONE_BAR_QUERY = "(display-mode: window-controls-overlay), (min-width: 768px)";

const query = typeof window === "undefined" ? null : window.matchMedia?.(ONE_BAR_QUERY);
const subscribe = (listener) => { query?.addEventListener?.("change", listener); return () => query?.removeEventListener?.("change", listener); };
const read = () => Boolean(query?.matches);
export const useOneBar = () => useSyncExternalStore(subscribe, read, () => true);
