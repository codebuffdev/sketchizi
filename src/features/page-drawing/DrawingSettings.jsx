import { useEffect, useRef, useState } from "react";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { formatBytes } from "../workspace/diagramSize.js";
import { drawingSize } from "./drawingSize.js";

const WIDTHS = [25, 50, 75, 100];

/** The settings of a drawing on a page: how large it is shown, and how much room it takes in the file. */
export default function DrawingSettings({ elements, files, width, onWidth, onShrink }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const forget = closeOnEscape(() => { setOpen(false); rootRef.current?.querySelector("button")?.focus(); });
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); forget(); };
  }, [open]);
  const size = open ? drawingSize(elements, files) : null;
  const shrink = async () => {
    setBusy(true);
    setNote("");
    try {
      const { before, after } = await onShrink();
      setNote(after < before ? `${formatBytes(before - after)} smaller.` : "They cannot get smaller without looking worse.");
    } catch { setNote("That did not work. Nothing was changed."); }
    setBusy(false);
  };
  return (
    <div ref={rootRef} className={`mdb-drawing-settings${open ? " is-open" : ""}`}>
      <button type="button" className="is-icon" aria-label="Drawing settings" title="Size" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setNote(""); setOpen(!open); }}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0" /></svg>
      </button>
      {open && (
        <div className="mdb-drawing-panel" role="dialog" aria-label="Drawing settings">
          <div className="mdb-drawing-widths" role="group" aria-label="Width on the page">
            {WIDTHS.map((value) => <button key={value} type="button" aria-pressed={width === value} onClick={() => onWidth(value)}>{value}%</button>)}
          </div>
          <p><span>Size in the file</span><b>{formatBytes(size.total)}</b></p>
          {size.pictures > 0 && <p><span>of that, images</span><b>{formatBytes(size.pictures)}</b></p>}
          {size.canShrink && <button type="button" className="mdb-drawing-shrink" disabled={busy} title="Saves the images in a lower resolution. This cannot be undone" onClick={shrink}>{busy ? "Working…" : "Make images smaller"}</button>}
          {note && <small role="status">{note}</small>}
        </div>
      )}
    </div>
  );
}
