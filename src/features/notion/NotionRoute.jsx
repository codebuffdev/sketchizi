/** Where this document is going: the Sketchizi document on the left, the chosen Notion page on the right. */
function DocGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.75" y="3" width="5.5" height="4.5" rx="1" /><rect x="11.75" y="12.5" width="5.5" height="4.5" rx="1" />
      <path d="M8.25 5.25h2.5a1.5 1.5 0 0 1 1.5 1.5v5.75M5.5 7.5v3.25a1.5 1.5 0 0 0 1.5 1.5h4.75" />
    </svg>
  );
}
function PageGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 2.75h6.25L15.5 6.5v10a.75.75 0 0 1-.75.75h-9.25a.75.75 0 0 1-.75-.75v-13a.75.75 0 0 1 .75-.75Z" />
      <path d="M11.5 2.75V6.5h4M7.5 10.25h5M7.5 13h3.5" />
    </svg>
  );
}

/**
 * @param sourceTitle  the Sketchizi document's title
 * @param destination  null while nothing is chosen, else { title, note, relation }
 */
export default function NotionRoute({ sourceTitle = "Untitled", destination = null }) {
  const ready = Boolean(destination);
  return (
    <div className={`notion-route${ready ? " is-ready" : ""}`} role="group" aria-label="Publishing route">
      <div className="notion-route-end">
        <span className="notion-route-tile"><DocGlyph /></span>
        <span className="notion-route-text">
          <span className="notion-route-title">{sourceTitle}</span>
          <span className="notion-route-sub">Sketchizi document</span>
        </span>
      </div>
      <div className="notion-route-link" aria-hidden="true">
        <span className="notion-route-relation">{ready ? destination.relation : ""}</span>
      </div>
      <div className={`notion-route-end is-destination${ready ? "" : " is-empty"}`}>
        <span className="notion-route-tile"><PageGlyph /></span>
        <span className="notion-route-text">
          <span className="notion-route-title">{ready ? destination.title : "Choose a destination"}</span>
          <span className="notion-route-sub">{ready ? destination.note : "Pick a Notion page below"}</span>
        </span>
      </div>
    </div>
  );
}
