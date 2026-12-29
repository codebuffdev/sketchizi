import ViewPanel from "../../components/app/ViewPanel.jsx";
import { BarIcon, BarPopover, SwitchRow } from "../../components/app/barParts.jsx";
import { MD_FONT_DEFAULT, MD_FONT_MAX, MD_FONT_MIN } from "./fontSize.js";

/** Bottom left of a Notebook, where the canvas has its view bar: undo, text size, and View with how the page looks. */
export default function NotebookViewBar({ source, onUndo, onRedo, fontSize, onFontSize, onZen, minimapOpen, onMinimap, outlineOpen, onOutline, wide, onWide }) {
  const button = (label, title, icon, onClick, more) => <button type="button" className="ob-button ob-icon" aria-label={label} title={title} onClick={onClick} {...more}>{icon}</button>;
  return (
    <div className="ob-view-bar mdt-view-bar" role="toolbar" aria-label="View" onMouseDown={(event) => { if (event.target.tagName !== "INPUT") event.preventDefault(); /* the caret stays in the text */ }}>
      {!source && <>
        {button("Undo", "Undo (Ctrl/Cmd+Z)", <BarIcon name="undo" />, onUndo)}
        {button("Redo", "Redo (Ctrl/Cmd+Shift+Z)", <BarIcon name="redo" />, onRedo)}
        <i aria-hidden="true" />
      </>}
      {button("Decrease text size", "Smaller text", <BarIcon name="minus" />, () => onFontSize(fontSize - 1), { disabled: fontSize <= MD_FONT_MIN })}
      <button type="button" className="ob-button ob-zoom" aria-label={`Text size, ${fontSize} pixels`} title="Back to the normal text size" onClick={() => onFontSize(MD_FONT_DEFAULT)}>{Math.round((fontSize / MD_FONT_DEFAULT) * 100)}%</button>
      {button("Increase text size", "Larger text", <BarIcon name="plus" />, () => onFontSize(fontSize + 1), { disabled: fontSize >= MD_FONT_MAX })}
      <i aria-hidden="true" />
      <BarPopover name="view" label="View options" panelLabel="View" panelClassName="ob-view-panel" button={<><BarIcon name="view" /><span>View</span></>}>
        {(close) => (
          <ViewPanel close={close} of="page" map={source ? null : { on: minimapOpen, toggle: onMinimap }} onFocus={source ? null : onZen}>
            <SwitchRow name="Outline" label="Outline" note="The headings beside the text" on={outlineOpen} onChange={onOutline} />
            {!source && <SwitchRow name="Wide page" label="Wide page" note="Text as wide as the window" on={wide} onChange={onWide} />}
          </ViewPanel>
        )}
      </BarPopover>
    </div>
  );
}
