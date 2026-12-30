import { forwardRef, useEffect } from "react";
import { TAB_ID_ATTRIBUTE } from "../../features/workspace/tabPointerGesture.js";
import { setSideOpen } from "../../features/workspace/tabStyle.js";

export const SidePanelGlyph = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M9.5 4.5v15" /></svg>
);

/** The open tabs down the left side. Where it shows is decided by the classes App puts on `.app` (see tab-styles.css). */
const TabsSideList = forwardRef(function TabsSideList({ tabs, activeId, narrow, disabled, rowClass, onTab, onRename, onMenu, onClose, onUnpin, isPinned, renderIcon, renderStatus, closeGlyph, pinGlyph }, ref) {
  // On a small window it lies over the page: a press outside puts it away.
  useEffect(() => {
    if (!narrow) return undefined;
    const onDown = (event) => {
      if (event.target.closest?.(".tabs-side-list, .canvas-tabs-side-toggle, .tbn-open-pill")) return;
      setSideOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [narrow]);
  return (
    <aside className="tabs-side-list" ref={ref} aria-label="Open tabs">
      <div className="tabs-side-head">
        <span>{tabs.length} {tabs.length === 1 ? "tab" : "tabs"}</span>
        <button type="button" aria-label="Hide the tab list" title="Hide the list" onClick={() => setSideOpen(false)}><SidePanelGlyph /></button>
      </div>
      <div className="tabs-side-rows">
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <div key={tab.id} className={`tabs-side-row canvas-tabs-overflow-item${active ? " is-active" : ""}${rowClass(tab)}`}
              onContextMenu={(event) => { if (!onMenu) return; event.preventDefault(); onMenu(tab.id); }}>
              <button type="button" className="tabs-side-open" {...{ [TAB_ID_ATTRIBUTE]: tab.id }} aria-current={active ? "page" : undefined} title={tab.name} disabled={disabled}
                onClick={() => onTab(tab.id)} onDoubleClick={() => { if (active && !tab.isTodoTab) onRename?.(tab.id); }}>
                {renderIcon(tab)}<span className="tabs-side-name">{tab.name}</span>{renderStatus(tab)}
              </button>
              {isPinned(tab)
                ? <button type="button" className="tabs-side-act is-pinned" aria-label={`Unpin ${tab.name}`} title={`Unpin ${tab.name}`} onClick={() => onUnpin(tab.id)} disabled={disabled}>{pinGlyph}</button>
                : onClose && <button type="button" className="tabs-side-act" aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`} onClick={() => onClose(tab.id)} disabled={disabled}>{closeGlyph}</button>}
            </div>
          );
        })}
      </div>
    </aside>
  );
});
export default TabsSideList;
