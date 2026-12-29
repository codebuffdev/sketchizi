import { NOTION_PUBLISH_EVENT } from "../../features/notion/NotionTabButton.jsx";
import { BarIcon, BarPopover } from "./barParts.jsx";

/** The one yellow button: draw together, or get the open tab out of Sketchizi. */
export default function ShareMenu({ onOpen, live, starting, onStart, canPublish, onExport, exportShortcut }) {
  return (
    <BarPopover name="share" label="Share" panelLabel="Share" panelClassName="ob-share-panel" onOpen={onOpen} button={<><BarIcon name="people" /><span>Share</span></>}>
      {(close) => (
        <div className="ob-rows">
          {!live && (
            <button type="button" disabled={starting} aria-label={starting ? "Creating collaboration" : "Collab"} onClick={() => { close(); onStart?.(); }}>
              <BarIcon name="people" /><span>{starting ? "Starting…" : "Draw together"}<small>People with the link join live</small></span>
            </button>
          )}
          {onExport && <button type="button" aria-label="Export picture" onClick={() => { close(); onExport(); }}><BarIcon name="picture" /><span>Export<small>PNG, SVG or Markdown</small></span><kbd>{exportShortcut}</kbd></button>}
          {canPublish && (
            <button type="button" aria-label="Save to Notion" data-testid="topbar-save-to-notion" onClick={() => { close(); window.dispatchEvent(new CustomEvent(NOTION_PUBLISH_EVENT)); }}>
              <span className="desktop-app-notion-glyph" aria-hidden="true" /><span>Save to Notion<small>As a page in your workspace</small></span>
            </button>
          )}
        </div>
      )}
    </BarPopover>
  );
}
