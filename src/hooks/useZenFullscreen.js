import { useEffect, useRef } from "react";

// A web page can't hide the installed window's buttons; full screen is the only way to remove them.
const INSTALLED_QUERY = "(display-mode: window-controls-overlay), (display-mode: standalone)";

/** Installed app only: Zen mode goes full screen, and leaving full screen (Esc) leaves Zen mode. */
export default function useZenFullscreen(isZenMode, exitZenMode) {
  const owned = useRef(false); // true only while we were the ones who entered full screen

  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement || !owned.current) return;
      owned.current = false;
      exitZenMode();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [exitZenMode]);

  useEffect(() => {
    if (isZenMode) {
      if (document.fullscreenElement || !window.matchMedia?.(INSTALLED_QUERY).matches) return;
      document.documentElement.requestFullscreen?.()?.then(() => { owned.current = true; })?.catch(() => {});
    } else if (owned.current) {
      owned.current = false;
      document.exitFullscreen?.()?.catch(() => {});
    }
  }, [isZenMode]);
}
