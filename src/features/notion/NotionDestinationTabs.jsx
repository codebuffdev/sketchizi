const HINTS = {
  target: "Only the Sketchizi section of the page is replaced. Anything else on it stays as it is.",
  create: "Pick the Notion page the new page will be created under.",
  existing: "Your page's content is kept; Sketchizi adds its own section at the end.",
  "": "Choose where this document should go.",
};

/** Segmented choice between updating a linked page, creating a new page, or publishing into an existing page. */
export default function NotionDestinationTabs({ mode = "", linkedCount = 0, onSelect }) {
  const tabs = [
    ...(linkedCount > 0 ? [["target", "Linked pages", linkedCount]] : []),
    ["create", "New page", 0],
    ["existing", "Existing page", 0],
  ];
  return (
    <div className="notion-section">
      <div className="notion-segment" role="radiogroup" aria-label="Destination">
        {tabs.map(([id, label, count]) => (
          <label key={id} className={mode === id ? "is-selected" : ""}>
            <input type="radio" name="notion-dest" checked={mode === id} onChange={() => onSelect?.(id)} />
            <span>{label}{count > 0 && <i className="notion-count">{count}</i>}</span>
          </label>
        ))}
      </div>
      <p className="notion-hint">{HINTS[mode] ?? HINTS[""]}</p>
    </div>
  );
}
