import "./notion-topbar.css";

export const NOTION_PUBLISH_EVENT = "sketchizi:notion-publish";

/**
 * "Save to Notion" in the top bar, next to Developer Mode. It works for every tab type: it only announces the request,
 * and whichever host owns the active tab opens the dialog (NotionTabPublish for canvas/pages/frames/system design/thinking,
 * MarkdownTab for Markdown). Reuses the Developer Mode trigger's classes so it matches the other top-bar buttons.
 */
export default function NotionTabButton() {
  return (
    <button
      type="button"
      className="desktop-app-developer-trigger desktop-app-notion-trigger"
      aria-label="Save to Notion"
      title="Save to Notion"
      data-tooltip="Save to Notion"
      data-testid="topbar-save-to-notion"
      onClick={(event) => { event.stopPropagation(); window.dispatchEvent(new CustomEvent(NOTION_PUBLISH_EVENT)); }}
    >
      <span className="desktop-app-notion-glyph" aria-hidden="true" />
    </button>
  );
}
