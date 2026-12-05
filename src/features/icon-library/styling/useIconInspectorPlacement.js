import { useEffect, useLayoutEffect, useState } from "react";
import { placeInspector } from "./iconInspectorPosition.js";

const same = (a, b) => Boolean(a && b) && a.left === b.left && a.top === b.top && a.maxHeight === b.maxHeight && a.placement === b.placement;

/**
 * Measures the mounted inspector and places it beside the selected icon (see placeInspector).
 * Runs after every render (cheap, guarded by equality) so scroll / zoom / drag of the icon and the
 * panel's own height changes between modes keep it in view; window resize re-places it as well.
 * The last placement is kept while the panel animates out.
 */
export default function useIconInspectorPlacement({ open, anchor, panelRef, avoidSelector = ".sketchizi-tool-options-dock", gap = 24 }) {
  const [placement, setPlacement] = useState(null);
  const [viewportTick, setViewportTick] = useState(0);

  useEffect(() => {
    if (!open) return undefined;
    const onResize = () => setViewportTick((tick) => tick + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);

  useLayoutEffect(() => {
    void viewportTick;
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const dock = avoidSelector ? document.querySelector(avoidSelector)?.getBoundingClientRect() : null;
    const next = placeInspector({
      anchor,
      size: { width: panel.offsetWidth, height: panel.scrollHeight || panel.offsetHeight },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      gap,
      avoid: dock ? [{ left: dock.left, top: dock.top, width: dock.width, height: dock.height }] : [],
    });
    setPlacement((prev) => (same(prev, next) ? prev : next));
  // No dependency list on purpose: the panel's height changes with the styling mode, which no prop reveals.
  // setPlacement is guarded by `same`, so an unchanged placement never re-renders.
  });

  return placement;
}
