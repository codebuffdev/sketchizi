import { useEffect, useRef, useState } from "react";
import { getLinkHost, subscribeLinkHost } from "./linkBridge.js";
import { parseLinkAddress } from "./linkAddress.js";

const PADDING = 12;
const liveOf = (tab) => (tab?.snapshot?.elements ?? []).filter((e) => e && !e.isDeleted);
const signature = (elements) => elements.length + ":" + elements.reduce((sum, e) => (sum + (e.version || 0) * 31 + (e.versionNonce || 0)) % 1e9, 0);

/**
 * A live, read-only picture of a canvas tab (or one frame of it), drawn from the tab's saved scene and redrawn whenever
 * the tabs change. With `interactive`, shapes that carry links get a pill you can click, and `highlightId` marks a shape
 * and lists everything it links to. Used by the `/diagram` embed in documents and by the split view.
 */
export default function DiagramView({ address, highlightId = null, interactive = false, maxHeight = 380, onOpenTab = null }) {
  const containerRef = useRef(null);
  const sigRef = useRef("");
  const [, setTick] = useState(0);
  const [drawn, setDrawn] = useState(null); // { bounds: [minX, minY, maxX, maxY], elements }
  const [failed, setFailed] = useState(false);
  const host = getLinkHost();
  const parsed = parseLinkAddress(address);
  const tab = host?.getTabs().find((t) => t.id === parsed?.tabId) ?? null;
  const partId = parsed?.part?.kind === "el" ? parsed.part.id : null;

  useEffect(() => subscribeLinkHost(() => setTick((n) => n + 1)), []);

  const elements = liveOf(tab);
  const sig = `${tab?.id}|${partId}|${signature(elements)}|${tab?.snapshot?.appState?.viewBackgroundColor}`;
  useEffect(() => {
    if (!tab || sig === sigRef.current) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { exportToSvg, getCommonBounds } = await import("@excalidraw/excalidraw");
        const frame = partId ? elements.find((e) => e.id === partId && e.type === "frame") : null;
        const scope = frame ? [frame] : elements;
        if (!scope.length) { if (!cancelled) { containerRef.current?.replaceChildren(); setDrawn({ bounds: null, elements: [] }); } return; }
        const state = tab.snapshot?.appState ?? {};
        const svg = await exportToSvg({
          elements, files: tab.snapshot?.files ?? {}, exportPadding: PADDING,
          appState: { exportBackground: true, viewBackgroundColor: state.viewBackgroundColor || "#ffffff", exportWithDarkMode: state.theme === "dark" },
          ...(frame ? { exportingFrame: frame } : {}),
        });
        if (cancelled || !containerRef.current) return;
        svg.removeAttribute("width");
        svg.removeAttribute("height");
        svg.style.cssText = "width:100%;height:auto;display:block";
        containerRef.current.replaceChildren(svg);
        sigRef.current = sig;
        setFailed(false);
        setDrawn({ bounds: getCommonBounds(scope), elements: scope === elements ? elements : elements });
      } catch { if (!cancelled) setFailed(true); }
    }, 150);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!parsed) return <div className="sk-diagram-empty">This diagram link is not valid.</div>;
  if (!tab) return <div className="sk-diagram-empty">Diagram unavailable: the tab was deleted.</div>;

  // Pills sit over the picture; positions are percentages of the exported size so they follow the SVG's scaling.
  const overlays = [];
  if (drawn?.bounds && interactive) {
    const [minX, minY, maxX, maxY] = drawn.bounds;
    const width = maxX - minX + PADDING * 2;
    const height = maxY - minY + PADDING * 2;
    for (const el of drawn.elements) {
      const links = Array.isArray(el.customData?.links) ? el.customData.links : [];
      if (!links.length && el.id !== highlightId) continue;
      if (el.x + (el.width || 0) < minX || el.x > maxX || el.y + (el.height || 0) < minY || el.y > maxY) continue; // outside a frame
      overlays.push({
        el, links,
        box: { left: `${((el.x - minX + PADDING) / width) * 100}%`, top: `${((el.y - minY + PADDING) / height) * 100}%`, width: `${((el.width || 0) / width) * 100}%`, height: `${((el.height || 0) / height) * 100}%` },
      });
    }
  }

  return (
    <div className="sk-diagram" style={{ maxHeight }}>
      <div ref={containerRef} className="sk-diagram-svg" />
      {failed && <div className="sk-diagram-empty">The diagram could not be drawn.</div>}
      {drawn && drawn.bounds === null && <div className="sk-diagram-empty">This canvas is empty.</div>}
      {overlays.map(({ el, links, box }) => {
        const selected = el.id === highlightId;
        return (
          <div key={el.id} className={`sk-diagram-hit${selected ? " is-selected" : ""}`} style={box}>
            {links.length > 0 && (
              <button type="button" className="sk-diagram-pill" onClick={(e) => { e.stopPropagation(); host?.open(links[0]); }} title={host?.describe(links[0]).label}>
                {host?.describe(links[0]).label}{links.length > 1 ? ` +${links.length - 1}` : ""}
              </button>
            )}
            {selected && links.length > 0 && (
              <div className="sk-diagram-card" role="group" aria-label="Linked to">
                <strong>{el.text || "Shape"}</strong>
                <span>Linked to {links.length} {links.length === 1 ? "place" : "places"}</span>
                {links.map((address2) => <button key={address2} type="button" onClick={() => host?.open(address2)}>{host?.describe(address2).label}</button>)}
              </div>
            )}
          </div>
        );
      })}
      {onOpenTab && <button type="button" className="sk-diagram-open" onClick={() => onOpenTab(parsed.tabId)}>Open ↗</button>}
    </div>
  );
}
