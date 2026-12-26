import { useEffect, useMemo, useRef, useState } from "react";
import { svgForViewing } from "../links/embedToCanvas.js";
import { sanitizeSvgMarkup } from "../links/diagramEmbedCache.js";

/**
 * Pop-over for a closer look at a picture in the Markdown tab (opened by double-clicking an image).
 * Esc, the close button, or a click on the dimmed backdrop closes it; clicking the picture toggles between
 * "fit to window" and actual size (scrollable). With `svg` (diagram markup) the picture is drawn inline instead of as an
 * <img>, so it keeps the fonts the page has loaded (an SVG shown as an image cannot load fonts).
 */
export default function ImageLightbox({ src = "", svg = "", alt = "", onClose, fill = false, tinted = false, actions = [] }) {
  const closeRef = useRef(null);
  const [actualSize, setActualSize] = useState(false);
  const [broken, setBroken] = useState(false);
  const inlineSvg = useMemo(() => (svg ? sanitizeSvgMarkup(svgForViewing(svg)) : ""), [svg]);

  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      // Close only the pop-over: keep Esc from also leaving Zen mode or closing panels behind it.
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      if (previous && typeof previous.focus === "function" && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="mdt-lightbox-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="mdt-lightbox" role="dialog" aria-modal="true" aria-label={alt ? `Image: ${alt}` : "Image preview"}>
        <button ref={closeRef} type="button" className="mdt-lightbox-close" onClick={onClose} aria-label="Close image preview" title="Close (Esc)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className={`mdt-lightbox-stage${actualSize ? " is-actual" : ""}${fill ? " is-fill" : ""}`}>
          {inlineSvg ? (
            <div
              className={`mdt-lightbox-svg${tinted ? " is-tinted" : ""}`} role="img" aria-label={alt || "Diagram"}
              onClick={() => setActualSize((value) => !value)}
              title={actualSize ? "Click to fit the window" : "Click for actual size"}
              dangerouslySetInnerHTML={{ __html: inlineSvg }}
            />
          ) : broken
            ? <div className="mdt-lightbox-broken">This image could not be loaded.</div>
            : (
              <img
                src={src} alt={alt} draggable={false} referrerPolicy="no-referrer"
                onClick={() => setActualSize((value) => !value)} onError={() => setBroken(true)}
                title={actualSize ? "Click to fit the window" : "Click for actual size"}
              />
            )}
        </div>
        {alt && <p className="mdt-lightbox-caption">{alt}</p>}
        {actions.length > 0 && (
          <div className="mdt-lightbox-actions">
            {actions.map((a) => <button key={a.label} type="button" onClick={a.onClick}>{a.label}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}
