import { useCallback, useEffect, useRef, useState } from "react";
import {
  RECENT_CUSTOM_COLORS_EVENT,
  RECENT_CUSTOM_COLORS_KEY,
  addRecentCustomColor,
  createPickSession,
  readRecentCustomColors,
  writeRecentCustomColors,
} from "./recentCustomColors.js";

const save = (color, presets) => {
  const current = readRecentCustomColors();
  const next = addRecentCustomColor(current, color, { presets });
  if (next === current) return;
  writeRecentCustomColors(next);
  window.dispatchEvent(new Event(RECENT_CUSTOM_COLORS_EVENT));
};

/**
 * The colours picked last, shared by Line, Fill and text, kept after a reload. Every user of the hook stays in step (in
 * this tab by an event of our own, in others by `storage`). A picker calls `commitRecent(color, presets)` for each shade
 * and `endPickSession()` when it closes, which saves the last one.
 */
export function useRecentCustomColors() {
  const [recent, setRecent] = useState(readRecentCustomColors);
  const session = useRef(null);
  session.current ||= createPickSession(save);

  useEffect(() => {
    const sync = () => setRecent(readRecentCustomColors());
    const onStorage = (event) => { if (!event.key || event.key === RECENT_CUSTOM_COLORS_KEY) sync(); };
    window.addEventListener(RECENT_CUSTOM_COLORS_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(RECENT_CUSTOM_COLORS_EVENT, sync);
      window.removeEventListener("storage", onStorage);
      session.current.end();
    };
  }, []);

  const commitRecent = useCallback((color, presets = []) => session.current.pick(color, presets), []);
  const endPickSession = useCallback(() => session.current.end(), []);

  return { recentCustomColors: recent, commitRecent, endPickSession };
}
