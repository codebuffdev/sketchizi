import { useEffect, useRef } from "react";

/** What Ctrl or Cmd with +, - or 0 asks for: "in", "out", "reset", or null for any other key. */
export function zoomKeyOf(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  if (event.key === "+" || event.key === "=" || event.code === "Equal" || event.code === "NumpadAdd") return "in";
  if (event.key === "-" || event.key === "_" || event.code === "Minus" || event.code === "NumpadSubtract") return "out";
  return event.key === "0" || event.code === "Digit0" || event.code === "Numpad0" ? "reset" : null;
}

let taken = 0;
/** A tab with its own zoom is open: the canvas behind it leaves these keys alone. */
export const zoomKeysTaken = () => taken > 0;

/** Zoom by key in a tab that is not drawn by the editor (that one has these keys itself). `run` gets "in", "out" or "reset". */
export default function useZoomKeys(active, run) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      const way = zoomKeyOf(event);
      if (!way || event.defaultPrevented || document.querySelector("[role=dialog][aria-modal=true]:not(.excalidraw *)")) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current(way);
    };
    taken += 1;
    window.addEventListener("keydown", onKey, true);
    return () => { taken -= 1; window.removeEventListener("keydown", onKey, true); };
  }, [active]);
}
