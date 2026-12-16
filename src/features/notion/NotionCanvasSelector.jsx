import { formatBytes } from "./notionSnapshot.js";

/**
 * Canvas selection in original order (embedded diagrams first, in document order, then other canvases in tab order).
 * Shows each exported image's size and flags images over the limit.
 */
export default function NotionCanvasSelector({ canvases, selected, exports, limitBytes, onToggle, onSetAll }) {
  if (!canvases.length) return <div className="notion-note">There are no canvas pictures in this publish.</div>;
  const allSelected = canvases.every((c) => selected.has(c.key));
  return (
    <div className="notion-section">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="notion-muted" style={{ flex: 1 }}>{selected.size} of {canvases.length} selected</span>
        <button type="button" className="notion-btn is-small" onClick={() => onSetAll(!allSelected)}>{allSelected ? "Select none" : "Select all"}</button>
      </div>
      <ul className="notion-list">
        {canvases.map((canvas) => {
          const exported = exports.get(canvas.key);
          const isOn = selected.has(canvas.key);
          const oversized = exported?.bytes > limitBytes;
          return (
            <li key={canvas.key}>
              <label className="notion-row" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={isOn} onChange={() => onToggle(canvas.key)} aria-label={`Publish ${canvas.name}`} />
                <span className="notion-row-main">
                  <span className="notion-row-title">{canvas.name}</span>
                  <span className="notion-row-sub">{canvas.note || (canvas.embedded ? "Embedded in the page" : "Canvas tab — added after the text")}</span>
                </span>
                {isOn && !exported && <span className="notion-badge">Exporting…</span>}
                {isOn && exported?.status === "unavailable" && <span className="notion-badge is-warn">No picture</span>}
                {isOn && exported?.bytes > 0 && <span className={`notion-badge${oversized ? " is-error" : ""}`}>{formatBytes(exported.bytes)}{oversized ? " · over limit" : ""}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
