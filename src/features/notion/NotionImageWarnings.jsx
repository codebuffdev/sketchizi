import { formatBytes } from "./notionSnapshot.js";

/**
 * Explicit decision for images over the size limit: a drawing that does not fit even at its real size, or a picture
 * the user added, which is never changed. Nothing is dropped silently. The user either
 * continues without them (a visible placeholder marks each one in Notion) or cancels.
 */
export default function NotionImageWarnings({ oversized, limitBytes, accepted, onAcceptChange, unsupported = [] }) {
  if (!oversized.length && !unsupported.length) return null;
  return (
    <div className="notion-alert is-warn" role="alert">
      {oversized.length > 0 && (
        <>
          <strong>{oversized.length === 1 ? "1 image is" : `${oversized.length} images are`} larger than {formatBytes(limitBytes)}</strong>
          <ul style={{ margin: "4px 0 8px", paddingLeft: 18 }}>
            {oversized.map((item) => <li key={item.key}>{item.label} — {formatBytes(item.bytes)}</li>)}
          </ul>
          <div>Notion uploads from Sketchizi are limited to {formatBytes(limitBytes)} per image, and {oversized.length === 1 ? "this one does" : "these do"} not fit. Sketchizi never removes images without asking.
            You can publish without {oversized.length === 1 ? "it" : "them"} — a placeholder with a link back to Sketchizi marks where {oversized.length === 1 ? "it was" : "they were"} — or cancel.</div>
          <label style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={accepted} onChange={(event) => onAcceptChange(event.target.checked)} />
            <span>Continue without the oversized {oversized.length === 1 ? "image" : "images"}</span>
          </label>
        </>
      )}
      {unsupported.length > 0 && (
        <div style={{ marginTop: oversized.length ? 8 : 0 }}>
          <strong>{unsupported.length === 1 ? "1 picture uses" : `${unsupported.length} pictures use`} a format Notion uploads do not accept</strong>
          A placeholder will mark {unsupported.length === 1 ? "it" : "them"} in Notion.
        </div>
      )}
    </div>
  );
}
