import { PhIcon, PhoneSegment, PhoneSheet } from "./phoneParts.jsx";

/** Takes out what is selected the way the Delete key does: with the words inside, as one step to undo. A text that is being written goes as a whole. */
export function deleteSelection(api) {
  const written = api?.getAppState?.()?.editingTextElement?.id;
  document.activeElement?.blur?.();
  const press = () => {
    const canvas = document.querySelector(".excalidraw.excalidraw-container, .excalidraw");
    (canvas || document).dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", code: "Delete", bubbles: true, cancelable: true }));
    if (Object.values(api?.getAppState?.()?.selectedElementIds || {}).some(Boolean)) api?.updateScene?.({ appState: { selectedElementIds: {} } });
  };
  window.requestAnimationFrame(() => {
    if (!written || api.getAppState().selectedElementIds?.[written]) { press(); return; }
    api.updateScene({ appState: { selectedElementIds: { [written]: true } } });
    // The editor takes the selection over in its own time.
    const whenChosen = (frames) => window.requestAnimationFrame(() => {
      if (api.getAppState().selectedElementIds?.[written]) press(); else if (frames) whenChosen(frames - 1);
    });
    whenChosen(20);
  });
}

/** What stands at the bottom edge while something is chosen: its colours, and everything else behind More. */
export default function PhoneStyleBar({ label, target, onTarget, colours, moreOpen, onMore, more, middle, onDelete, onDone }) {
  const keep = (event) => event.preventDefault();
  return (
    <div className="ph ph-style" role="toolbar" aria-label={label} onMouseDown={keep}>
      <div className="ph-style-top">
        {onTarget && <PhoneSegment label="Color applies to" value={target} options={[["stroke", "Line"], ["fill", "Fill"]]} onChange={onTarget} />}
        {middle}
        <span className="ph-space" />
        {more && <button type="button" className="ph-plain" aria-label="More options" aria-haspopup="dialog" onClick={onMore}>More</button>}
        <button type="button" className="ph-icon is-danger" aria-label="Delete" onClick={onDelete}><PhIcon name="trash" size={21} /></button>
        <button type="button" className="ph-plain is-hot" onClick={onDone}>Done</button>
      </div>
      {colours && <div className="ph-style-colours">{colours}</div>}
      {moreOpen && more && <PhoneSheet title="Style" onClose={onMore} className="ph-options"><div className="sketchizi-tool-options-dock is-open is-compact ph-static">{more}</div></PhoneSheet>}
    </div>
  );
}
