import ViewPanel from "../../components/app/ViewPanel.jsx";
import { BarButton, BarIcon, BarPopover, SwitchRow } from "../../components/app/barParts.jsx";
import { keysText, redoCombo } from "../commands/keyNames.js";
import { MD_FONT_DEFAULT } from "./fontSize.js";

/**
 * Bottom left of a Notebook, where the canvas has its view bar: undo, text size, focus, and View with how the page looks.
 * A page is not fitted to the window and has no map; the overview at its right edge is a switch in View.
 */
export default function NotebookViewBar({ source, onUndo, onRedo, fontSize, onFontSize, onZen, minimapOpen, onMinimap, outlineOpen, onOutline, wide, onWide }) {
  return (
    <div className="ob-view-bar mdt-view-bar" role="toolbar" aria-label="View" onMouseDown={(event) => { if (event.target.tagName !== "INPUT") event.preventDefault(); /* the caret stays in the text */ }}>
      {!source && <span className="ob-history">
        <BarButton label="Undo" icon="undo" title={`Undo (${keysText("Ctrl+Z")})`} onClick={onUndo} />
        <BarButton label="Redo" icon="redo" title={`Redo (${keysText(redoCombo())})`} onClick={onRedo} />
        <i aria-hidden="true" />
      </span>}
      <button type="button" className="ob-button ob-zoom" aria-label={`Text size, ${fontSize} pixels`} title={`Back to the normal text size (${keysText("Ctrl+0")}). Change it with ${keysText("Ctrl")} and the wheel`} onClick={() => onFontSize(MD_FONT_DEFAULT)}>{Math.round((fontSize / MD_FONT_DEFAULT) * 100)}%</button>
      <i aria-hidden="true" />
      {!source && <>
        <BarButton label="Focus mode" icon="focus" title={`Focus mode: hides everything but the page (${keysText("Alt+Z")})`} aria-pressed={false} onClick={onZen} />
        <i aria-hidden="true" />
      </>}
      <BarPopover name="view" label="View options" title="View: how it looks" panelLabel="View" panelClassName="ob-view-panel" button={<BarIcon name="view" />}>
        {() => (
          <ViewPanel>
            {!source && <SwitchRow name="Page overview" label="Page overview" note="A small picture of the page at the right" on={minimapOpen} onChange={onMinimap} />}
            <SwitchRow name="Outline" label="Outline" note="The headings beside the text" on={outlineOpen} onChange={onOutline} />
            {!source && <SwitchRow name="Wide page" label="Wide page" note="Text as wide as the window" on={wide} onChange={onWide} />}
          </ViewPanel>
        )}
      </BarPopover>
    </div>
  );
}
