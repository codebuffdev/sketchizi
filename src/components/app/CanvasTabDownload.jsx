import { useCallback, useEffect, useRef, useState } from "react";
import { downloadFilename } from "../../features/workspace/diagramSize.js";
import { downloadSceneImage } from "../../features/export/quickCanvasExport.js";

export const DOWNLOAD_CONFIRM_MS = 1200;
export const DOWNLOAD_TOOLTIP = "Download canvas (.sketchizi / .excalidraw)";

const svgProps = { viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" };
const DownloadGlyph = () => <svg {...svgProps}><path d="M12 4v11" /><path d="m7.5 11 4.5 4.5 4.5-4.5" /><path d="M5 19.5h14" /></svg>;
const CheckGlyph = () => <svg {...svgProps}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

/**
 * Direct "Download canvas" icon for the active tab's utility cluster.
 * Click: downloads `<slug>.sketchizi.json` and shows a check for 1.2s.
 * Right-click / context-menu key: PNG, SVG, JSON or Export Studio (Ctrl+Shift+E).
 */
export default function CanvasTabDownload({ name, api, onDownload, onOpenExportStudio, disabled = false }) {
  const [done, setDone] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef(null);
  const rootRef = useRef(null);

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setMenuOpen(false); };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [menuOpen]);

  const confirm = useCallback(() => {
    setDone(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { timerRef.current = null; setDone(false); }, DOWNLOAD_CONFIRM_MS);
  }, []);

  const run = useCallback(async (task) => {
    setError("");
    try {
      const ok = await task();
      if (ok !== false) confirm();
    } catch (cause) {
      setError(cause?.message || "Download failed");
    }
  }, [confirm]);

  const downloadJson = useCallback(() => run(() => onDownload?.(name)), [run, onDownload, name]);

  const pick = (task) => { setMenuOpen(false); task(); };

  return (
    <span className="canvas-tab-download" ref={rootRef}>
      <button
        type="button"
        className={`canvas-tab-download-button${done ? " is-done" : ""}`}
        aria-label={done ? "Canvas downloaded" : "Download canvas"}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        data-tooltip={error || (done ? `Saved ${downloadFilename(name)}` : DOWNLOAD_TOOLTIP)}
        disabled={disabled}
        onClick={(event) => { event.stopPropagation(); setMenuOpen(false); downloadJson(); }}
        onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setMenuOpen((open) => !open); }}
      >
        {done ? <CheckGlyph /> : <DownloadGlyph />}
      </button>
      <span className="canvas-tab-download-status" role="status" aria-live="polite">{done ? "Canvas downloaded" : error}</span>
      {menuOpen && (
        <div className="canvas-tab-download-menu" role="menu" aria-label="Export canvas">
          <button type="button" role="menuitem" onClick={() => pick(downloadJson)}>JSON <small>.sketchizi.json</small></button>
          <button type="button" role="menuitem" onClick={() => pick(() => run(() => downloadSceneImage({ api, format: "png", name })))}>PNG <small>image</small></button>
          <button type="button" role="menuitem" onClick={() => pick(() => run(() => downloadSceneImage({ api, format: "svg", name })))}>SVG <small>vector</small></button>
          <hr />
          <button type="button" role="menuitem" onClick={() => pick(() => onOpenExportStudio?.())}>Export Studio… <kbd>Ctrl+Shift+E</kbd></button>
        </div>
      )}
    </span>
  );
}
