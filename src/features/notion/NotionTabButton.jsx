export const NOTION_PUBLISH_EVENT = "sketchizi:notion-publish";

/** "Save to Notion" in the active tab's control strip; NotionTabPublish (in App) opens the dialog. */
export default function NotionTabButton() {
  return (
    <span className="canvas-tab-download">
      <button
        type="button"
        className="canvas-tab-download-button"
        aria-label="Save to Notion"
        data-tooltip="Save to Notion"
        onClick={(event) => { event.stopPropagation(); window.dispatchEvent(new CustomEvent(NOTION_PUBLISH_EVENT)); }}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="3" width="16" height="18" rx="2.5" />
          <path d="M9 16V8l6 8V8" />
        </svg>
      </button>
    </span>
  );
}
