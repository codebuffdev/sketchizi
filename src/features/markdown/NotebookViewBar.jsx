import { BarIcon, BarPopover } from "../../components/app/barParts.jsx";
import { MD_FONT_DEFAULT, MD_FONT_MAX, MD_FONT_MIN } from "./fontSize.js";
import { Icon, ICONS } from "./markdownIcons.jsx";

/** Bottom left of a Notebook, where the canvas has its view bar: undo, text size, focus mode, the minimap and how the page looks. */
export default function NotebookViewBar({ source, onUndo, onRedo, fontSize, onFontSize, onZen, minimapOpen, onMinimap, outlineOpen, onOutline, wide, onWide }) {
  const button = (label, title, icon, onClick, more) => <button type="button" className="ob-button ob-icon" aria-label={label} title={title} onClick={onClick} {...more}>{icon}</button>;
  const check = (label, note, on, onClick, className) => (
    <button type="button" role="menuitemcheckbox" aria-checked={on} aria-label={label} className={className} onClick={onClick}><span>{label}<small>{note}</small></span><kbd aria-hidden="true">{on ? "✓" : ""}</kbd></button>
  );
  return (
    <div className="ob-view-bar mdt-view-bar" role="toolbar" aria-label="View" onMouseDown={(event) => event.preventDefault() /* the caret stays in the text */}>
      {!source && <>
        {button("Undo", "Undo (Ctrl/Cmd+Z)", <BarIcon name="undo" />, onUndo)}
        {button("Redo", "Redo (Ctrl/Cmd+Shift+Z)", <BarIcon name="redo" />, onRedo)}
        <i aria-hidden="true" />
      </>}
      {button("Decrease text size", "Smaller text", <BarIcon name="minus" />, () => onFontSize(fontSize - 1), { disabled: fontSize <= MD_FONT_MIN })}
      <button type="button" className="ob-button ob-zoom" aria-label={`Text size, ${fontSize} pixels`} title="Back to the normal text size" onClick={() => onFontSize(MD_FONT_DEFAULT)}>{Math.round((fontSize / MD_FONT_DEFAULT) * 100)}%</button>
      {button("Increase text size", "Larger text", <BarIcon name="plus" />, () => onFontSize(fontSize + 1), { disabled: fontSize >= MD_FONT_MAX })}
      <i aria-hidden="true" />
      {onZen && !source && button("Focus mode", "Focus mode (Alt+Z)", <BarIcon name="focus" />, onZen)}
      {!source && button("Minimap", "Minimap", <Icon size={18}>{ICONS.minimap}</Icon>, onMinimap, { "aria-pressed": minimapOpen, "data-testid": "markdown-minimap-toggle", className: `ob-button ob-icon mdt-minimap-btn${minimapOpen ? " is-open" : ""}` })}
      <BarPopover name="view" label="View options" panelLabel="Page view" button={<><BarIcon name="view" /><span>View</span></>}>
        {() => (
          <div className="ob-rows" role="menu" aria-label="Page view">
            {check("Outline", "The headings beside the text", outlineOpen, onOutline, "mdt-outline-btn")}
            {!source && check("Wide page", "Text as wide as the window", wide, onWide)}
          </div>
        )}
      </BarPopover>
    </div>
  );
}
