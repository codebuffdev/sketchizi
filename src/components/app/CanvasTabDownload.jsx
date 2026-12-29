import { useCallback, useEffect, useRef, useState } from "react";
import { downloadFilename } from "../../features/workspace/diagramSize.js";
import { offerExport } from "../../features/navigation/exportStudioShortcut.js";
import { downloadSceneImage } from "../../features/export/quickCanvasExport.js";

export const DOWNLOAD_CONFIRM_MS = 1200;
export const DOWNLOAD_TOOLTIP = "Download canvas (.sketchizi / .excalidraw)";

/**
 * The tab menu's Download row: the canvas as `<slug>.sketchizi.json`, or as a PNG / SVG image from the buttons beside it.
 * The label confirms for 1.2s. Export Studio has the detailed settings.
 */
export default function CanvasTabDownload({ name, api, onDownload, icon = null, label = "Download", disabled = false }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef(null);

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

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

  // A tab that is no drawing makes its own picture; the drawing behind it is empty.
  const downloadImage = (format) => { if (offerExport(format)) run(() => downloadSceneImage({ api, format, name })); };

  return (
    <div className="canvas-tabs-active-menu-download">
      <button type="button" className="canvas-tabs-active-menu-action-button" aria-label="Download canvas" title={error || (done ? `Saved ${downloadFilename(name)}` : DOWNLOAD_TOOLTIP)} disabled={disabled} onClick={downloadJson}>
        {icon}
        <span className="canvas-tabs-active-menu-action-copy" role="status">{error ? "Download failed" : done ? "Downloaded" : label}</span>
      </button>
      <button type="button" className="canvas-tabs-active-menu-format" aria-label="Download as PNG" title="Download as a PNG image" disabled={disabled} onClick={() => downloadImage("png")}>PNG</button>
      <button type="button" className="canvas-tabs-active-menu-format" aria-label="Download as SVG" title="Download as an SVG image" disabled={disabled} onClick={() => downloadImage("svg")}>SVG</button>
    </div>
  );
}
