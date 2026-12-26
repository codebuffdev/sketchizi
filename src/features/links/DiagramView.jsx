import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getLinkHost, subscribeLinkHost } from "./linkBridge.js";
import { buildLinkAddress, parseLinkAddress } from "./linkAddress.js";
import { STATIC_ADDRESS, snapshotChanged } from "./embedPayload.js";
import { exportSceneToSvg } from "../export/sceneExport.js";
import { DRAWING_PICTURE_EVENT } from "../page-drawing/drawingMiniature.js";
import { isLightColor, pictureBackground } from "./pictureTheme.js";
import ImageLightbox from "../markdown/ImageLightbox.jsx";
import { forgetEmbedSnapshot, loadEmbedSnapshot, sanitizeSvgMarkup, saveEmbedSnapshot } from "./diagramEmbedCache.js";

const storageOrNull = () => { try { return window.localStorage; } catch { return null; } };

const PADDING = 12;
const liveOf = (tab) => (tab?.snapshot?.elements ?? []).filter((e) => e && !e.isDeleted);
const signature = (elements) => elements.length + ":" + elements.reduce((sum, e) => (sum + (e.version || 0) * 31 + (e.versionNonce || 0)) % 1e9, 0);

/**
 * Where the picture comes from, best first:
 *   live      the open tab
 *   archived  the tab was closed but is still in "recently closed": same picture, plus a one-click Restore
 *   cached    the archive is gone too: the last picture this embed ever drew, plus a banner
 *   missing   nothing at all was ever drawn for it
 * The embed never silently loses the picture while any of the first three exists.
 */

/**
 * A live, read-only picture of a canvas tab (or one frame of it), drawn from the tab's saved scene and redrawn whenever
 * the tabs change. With `interactive`, shapes that carry links get a pill you can click, and `highlightId` marks a shape
 * and lists everything it links to. Without it the whole picture is fitted into the block. Used by the `/diagram` embed in documents and by the split view.
 */
export default function DiagramView({ address, highlightId = null, interactive = false, maxHeight = 380, onOpenTab = null, embedded = null, onSnapshot = null, onFreeze = null, zoomable = false, toolsTarget = null, theme = "", onThemeChange = null, origin = "", onRelink = null, pageDark = false }) {
  const containerRef = useRef(null);
  const sigRef = useRef("");
  const [, setTick] = useState(0);
  const [drawn, setDrawn] = useState(null); // { view: { x, y, width, height } in scene units, elements }
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true); // true while a picture is being drawn from the canvas (big canvases take a moment)
  const [zoomed, setZoomed] = useState(false);
  const host = getLinkHost();
  const parsed = parseLinkAddress(address);
  const liveTab = host?.getTabs().find((t) => t.id === parsed?.tabId) ?? null;
  const closed = !liveTab ? host?.getClosedTab?.(parsed?.tabId) ?? null : null;
  // `tab` is whatever can be drawn from: the open tab, or the archived copy of it (same { id, snapshot } shape).
  const tab = liveTab ?? (closed ? { id: parsed.tabId, name: closed.name, snapshot: closed.snapshot } : null);
  const source = liveTab ? "live" : closed ? "archived" : "none";
  const isStatic = address === STATIC_ADDRESS;
  // Best picture when there is no source: the copy saved inside the document, then this browser's cache.
  const cached = source === "none" ? (embedded ?? (isStatic ? null : loadEmbedSnapshot(storageOrNull(), address))) : null;
  const lastSvgRef = useRef("");
  const [lightPicture, setLightPicture] = useState(true);
  const show = (svg) => {
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.style.cssText = `width:100%;height:auto;display:block${interactive ? "" : `;max-height:${typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight}`}`;
    const background = pictureBackground(svg);
    if (background) svg.style.background = background; // also beside a tall picture
    setLightPicture(isLightColor(background));
    containerRef.current.replaceChildren(svg);
    containerRef.current.dispatchEvent(new Event(DRAWING_PICTURE_EVENT, { bubbles: true })); // for the page's minimap
  };
  const partId = parsed?.part?.kind === "el" ? parsed.part.id : null;

  useEffect(() => subscribeLinkHost(() => setTick((n) => n + 1)), []);

  const elements = liveOf(tab);
  // The embed's own theme wins; without one the picture follows the source canvas.
  const dark = theme ? theme === "dark" : tab?.snapshot?.appState?.theme === "dark";
  const sig = `${source}|${tab?.id}|${partId}|${signature(elements)}|${tab?.snapshot?.appState?.viewBackgroundColor}|${dark ? "dark" : "light"}`;
  useEffect(() => {
    if (!tab || sig === sigRef.current) { setBusy(false); return undefined; }
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const { getCommonBounds } = await import("@excalidraw/excalidraw");
        const frame = partId ? elements.find((e) => e.id === partId && e.type === "frame") : null;
        const scope = frame ? [frame] : elements;
        if (!scope.length) { if (!cancelled) { containerRef.current?.replaceChildren(); setDrawn({ view: null, elements: [] }); setBusy(false); } return; }
        const state = tab.snapshot?.appState ?? {};
        const svg = await exportSceneToSvg({
          elements, files: tab.snapshot?.files ?? {}, exportPadding: PADDING,
          appState: { exportBackground: true, exportEmbedScene: true, viewBackgroundColor: state.viewBackgroundColor || "#ffffff", exportWithDarkMode: dark },
          ...(frame ? { exportingFrame: frame } : {}),
        });
        if (cancelled || !containerRef.current) return;
        svg.removeAttribute("width");
        svg.removeAttribute("height");
        svg.style.cssText = "width:100%;height:auto;display:block"; // as saved in documents until now
        if (source !== "none") {
          const picture = { svg: svg.outerHTML, name: tab.name || "", at: Date.now() };
          lastSvgRef.current = picture;
          saveEmbedSnapshot(storageOrNull(), address, picture);
          // Write the picture into the document itself, so it travels with it and outlives the source canvas.
          if (onSnapshot && snapshotChanged(embedded, picture)) onSnapshot(picture);
        }
        show(svg);
        sigRef.current = sig;
        setFailed(false);
        const [, , viewWidth, viewHeight] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
        const [minX, , maxX, maxY] = getCommonBounds(scope);
        // The margin can be larger than PADDING (a title or badge at the edge) or 0 (one frame), and frame names add
        // room at the top, so the scene point at the picture's top left corner is read back from the picture.
        const margin = (viewWidth - (maxX - minX)) / 2;
        setDrawn({ view: { x: minX - margin, y: maxY + margin - viewHeight, width: viewWidth, height: viewHeight }, elements });
        setBusy(false);
      } catch { if (!cancelled) { setFailed(true); setBusy(false); } }
    }, 150);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  // No source at all: draw the last known picture, if this embed ever drew one.
  useEffect(() => {
    if (source !== "none" || !cached || !containerRef.current) return;
    const doc = new DOMParser().parseFromString(sanitizeSvgMarkup(cached.svg), "image/svg+xml");
    const svg = doc.documentElement;
    if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return;
    show(document.importNode(svg, true));
  }, [source, cached?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!parsed && !isStatic) return <div className="sk-diagram-empty">This diagram link is not valid.</div>;
  if (source === "none" && !cached) {
    return (
      <div className="sk-diagram-empty" role="status">
        <strong>This diagram’s source canvas is gone.</strong>
        <span>It was closed and is no longer in recently closed canvases, and this document never drew a copy of it.</span>
      </div>
    );
  }

  // The picture currently on screen, whatever its source. It powers enlarge and editing.
  const picture = source !== "none" ? lastSvgRef.current || null : cached;

  // A diagram that no longer follows a canvas (frozen, or its canvas is gone) can be edited again:
  //  - Unfreeze: it was frozen from a canvas that still exists (open, or in recently closed): follow that canvas again.
  //  - Edit as canvas: otherwise, turn the picture into a new canvas and follow that one, so edits show up here.
  const originParsed = origin ? parseLinkAddress(origin) : null;
  const originOpen = originParsed ? host?.getTabs().find((t) => t.id === originParsed.tabId) ?? null : null;
  const originClosed = originParsed && !originOpen ? host?.getClosedTab?.(originParsed.tabId) ?? null : null;
  const detached = source === "none" && Boolean(picture);
  const unfreeze = detached && onRelink && (originOpen || originClosed)
    ? () => {
      if (originClosed) host?.reopenClosed?.(originClosed.closedId); // restored with its original id, so the link holds
      onRelink(origin);
      if (originOpen) host?.open(origin);
    }
    : null;
  const editAsCanvas = detached && !unfreeze && onRelink && host?.openSvgAsCanvas
    ? async () => {
      const id = await host.openSvgAsCanvas(picture, { asCopy: false });
      if (id) onRelink(buildLinkAddress(id));
    }
    : null;
  // Without a document to relink (the split view), "edit" can only make an independent copy.
  const copyAsCanvas = detached && !onRelink && host?.openSvgAsCanvas ? () => host.openSvgAsCanvas(picture) : null;

  // Pills sit over the picture; positions are percentages of the exported size so they follow the SVG's scaling.
  const overlays = [];
  if (drawn?.view && interactive) {
    const { x: left, y: top, width, height } = drawn.view;
    for (const el of drawn.elements) {
      const links = Array.isArray(el.customData?.links) ? el.customData.links : [];
      if (!links.length && el.id !== highlightId) continue;
      if (el.x + (el.width || 0) < left || el.x > left + width || el.y + (el.height || 0) < top || el.y > top + height) continue; // outside a frame
      overlays.push({
        el, links,
        box: { left: `${((el.x - left) / width) * 100}%`, top: `${((el.y - top) / height) * 100}%`, width: `${((el.width || 0) / width) * 100}%`, height: `${((el.height || 0) / height) * 100}%` },
      });
    }
  }

  const inline = Boolean(toolsTarget);
  // Without a theme of its own the picture goes with the page it is in.
  const shownDark = theme ? theme === "dark" : pageDark || dark;
  const tinted = shownDark && lightPicture;
  // A saved picture is only shown in another theme (see pictureTheme.js); one that was saved dark cannot be made light.
  const canTheme = Boolean(onThemeChange) && (source !== "none" || lightPicture);
  const toolsNode = picture && (zoomable || unfreeze || editAsCanvas || copyAsCanvas || canTheme || (source === "live" && onFreeze)) ? (
    <div className={`sk-diagram-tools${inline ? " is-inline" : ""}`}>
      {canTheme && (
        <button type="button" className="sk-diagram-theme" onClick={() => onThemeChange(shownDark ? "light" : "dark")} aria-pressed={shownDark}
          aria-label={shownDark ? "Switch this diagram to light theme" : "Switch this diagram to dark theme"}
          title={shownDark ? "Switch this diagram to light theme" : "Switch this diagram to dark theme"}>
          {/* Same sun / moon as the top bar's theme switch, but this one only repaints this diagram. */}
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {shownDark
              ? <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>
              : <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />}
          </svg>
        </button>
      )}
      {zoomable && <button type="button" onClick={() => setZoomed(true)} title="Enlarge (or right-click the diagram)">Enlarge</button>}
      {unfreeze && <button type="button" onClick={unfreeze} title={`Follow ${originOpen?.name || originClosed?.name || "the canvas"} again and open it to edit`}>Unfreeze</button>}
      {editAsCanvas && <button type="button" onClick={editAsCanvas} title="Turn this picture into a canvas you can edit; this diagram then follows that canvas">Edit as canvas</button>}
      {copyAsCanvas && <button type="button" onClick={copyAsCanvas} title="Open a copy of this diagram as a new canvas">Copy as canvas</button>}
      {source === "live" && onFreeze && <button type="button" onClick={() => onFreeze(picture)} title="Turn into a static picture that no longer follows the canvas">Freeze</button>}
    </div>
  ) : null;
  const openNode = onOpenTab && source === "live" && !isStatic
    ? <button type="button" className={`sk-diagram-open${inline ? " is-inline" : ""}`} onClick={() => onOpenTab(parsed.tabId)}>Open ↗</button>
    : null;

  return (
    <div className={`sk-diagram${tinted ? " is-tinted" : shownDark ? " is-dark" : ""}`} style={interactive ? { maxHeight } : undefined}
      onContextMenu={zoomable && picture ? (event) => { event.preventDefault(); event.stopPropagation(); setZoomed(true); } : undefined}>
      {source === "archived" && (
        <div className="sk-diagram-banner" role="status">
          <span>The source canvas <b>{closed.name || "Untitled"}</b> is closed. Showing its saved copy.</span>
          {host?.reopenClosed && <button type="button" onClick={() => host.reopenClosed(closed.closedId)}>Restore canvas</button>}
        </div>
      )}
      {source === "none" && cached && !isStatic && (
        <div className="sk-diagram-banner is-stale" role="status">
          <span>The source canvas{cached.name ? <> <b>{cached.name}</b></> : ""} no longer exists. Showing the picture saved {embedded ? "in this document" : "in this browser"}{cached.at ? ` (${new Date(cached.at).toLocaleDateString()})` : ""}. It cannot update.</span>
          {onFreeze && <button type="button" onClick={() => onFreeze(cached)} title="Keep this picture as a permanent static diagram">Keep as static</button>}
        </div>
      )}
      {isStatic && cached && (
        <div className="sk-diagram-banner">
          <span>Frozen copy{cached.name ? <> of <b>{cached.name}</b></> : ""}. {unfreeze ? "Unfreeze to follow the canvas again." : "Edit as canvas to make it editable again."}</span>
        </div>
      )}
      {!toolsTarget && toolsNode}
      <div ref={containerRef} className="sk-diagram-svg" aria-busy={busy} />
      {busy && source !== "none" && (
        <div className={drawn ? "sk-diagram-updating" : "sk-diagram-loading"} role="status" aria-live="polite">
          <span className="sk-diagram-spinner" aria-hidden="true" />
          {drawn ? "Updating…" : "Drawing diagram… large canvases can take a few seconds"}
        </div>
      )}
      {failed && <div className="sk-diagram-empty">The diagram could not be drawn.</div>}
      {drawn && drawn.view === null && <div className="sk-diagram-empty">This canvas is empty.</div>}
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
      {toolsTarget && createPortal(<>{toolsNode}{openNode}</>, toolsTarget)}
      {zoomed && picture && createPortal(
        // Drawn as inline SVG (not an <img>): an image cannot load fonts, so the canvas's hand-drawn fonts would be lost.
        <ImageLightbox svg={picture.svg} alt={picture.name || "Diagram"} fill tinted={tinted} onClose={() => setZoomed(false)}
          actions={[
            ...(source === "live" && onOpenTab ? [{ label: "Open canvas", onClick: () => { setZoomed(false); onOpenTab(parsed.tabId); } }] : []),
            ...(unfreeze ? [{ label: "Unfreeze", onClick: () => { setZoomed(false); unfreeze(); } }] : []),
            ...(editAsCanvas ? [{ label: "Edit as canvas", onClick: () => { setZoomed(false); editAsCanvas(); } }] : []),
            ...(copyAsCanvas ? [{ label: "Copy as canvas", onClick: () => { setZoomed(false); copyAsCanvas(); } }] : []),
          ]} />,
        document.body,
      )}
      {!toolsTarget && openNode}
    </div>
  );
}
