import { useEffect, useMemo, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import WorkspaceModeIcon from "../../features/workspace/WorkspaceModeIcon.jsx";
import { neighborTabId } from "../../features/workspace/tabNeighbor.js";
import { getTabDisplayName, getTabLabel } from "../../features/workspace/tabLabel.js";
import { setSideOpen, useTabStyle } from "../../features/workspace/tabStyle.js";
import { describeClosedAt } from "../../features/workspace/closedTabs.js";

/**
 * Left side of the installed-app title bar (shown only in Window Controls Overlay mode, see
 * src/styles/window-controls-overlay.css):
 *
 *   [tabs icon] Tabs 6 ▾  │ ‹ ›
 *
 * The button lists every open tab (switch / close) plus the recently closed ones, replacing the row of inactive
 * tabs. ‹ › step through tabs. Where the active document is saved is in its tab's own menu.
 */

const RECENTLY_CLOSED_LIMIT = 5;

function Caret() {
  return (
    <svg className="tbn-caret" viewBox="0 0 12 12" width="9" height="9" fill="currentColor" aria-hidden="true"><path d="M2.2 4.2h7.6L6 8.6z" /></svg>
  );
}

function TabsGlyph() {
  return (
    <svg className="tbn-tabs-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="8" width="14" height="12" rx="2.5" /><path d="M7.5 4H18a3 3 0 0 1 3 3v8.5" />
    </svg>
  );
}

function NavGlyph({ direction }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction < 0 ? "m10 4-4 4 4 4" : "m6 4 4 4-4 4"} />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
  );
}

function modeOf(tab) {
  return tab.type || "canvas";
}

export default function TitleBarWorkspaceNav({
  tabs = [],
  activeId,
  onSelect,
  onClose,
  closedTabs = [],
  onReopenClosedTab,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const { style, sideOpen } = useTabStyle();
  const side = style === "side"; // the button shows and hides the side list instead of a menu
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const releaseEscape = closeOnEscape(() => {
      setOpen(false);
      rootRef.current?.querySelector(".tbn-open-pill")?.focus();
    });
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      releaseEscape();
    };
  }, [open]);

  const prevId = useMemo(() => neighborTabId(tabs, activeId, -1), [tabs, activeId]);
  const nextId = useMemo(() => neighborTabId(tabs, activeId, 1), [tabs, activeId]);
  const recentlyClosed = closedTabs.slice(0, RECENTLY_CLOSED_LIMIT);

  return (
    <div className="titlebar-nav" ref={rootRef} role="group" aria-label="Open tabs">
      <div className="tbn-open-wrap">
        <button
          type="button"
          className={`tbn-open-pill${open ? " is-open" : ""}`}
          aria-haspopup={side ? undefined : "menu"}
          aria-expanded={side ? sideOpen : open}
          title={side && sideOpen ? "Hide the tab list" : "Show open tabs"}
          aria-label={`Active tabs: ${tabs.length} open`}
          onClick={() => { if (side) setSideOpen(!sideOpen); else setOpen((value) => !value); }}
          disabled={disabled}
        >
          <TabsGlyph /><span className="tbn-open-word">Tabs</span><span className="tbn-open-count">{tabs.length}</span><Caret />
        </button>
        {open && !side && (
          <div className="tbn-open-menu" role="menu" aria-label="Open tabs">
            <div className="tbn-open-heading">Open tabs <span>{tabs.length}</span></div>
            <div className="tbn-open-list">
              {tabs.map((tab) => {
                const active = tab.id === activeId;
                return (
                  <div className={`tbn-open-item${active ? " is-active" : ""}`} role="none" key={tab.id}>
                    <button type="button" role="menuitem" className="tbn-open-select" title={tab.name} onClick={() => { setOpen(false); if (!active) onSelect?.(tab.id); }}>
                      <WorkspaceModeIcon mode={modeOf(tab)} className={`canvas-tab-icon canvas-tab-icon--${modeOf(tab)}`} />
                      <span className="tbn-open-name">{getTabDisplayName(getTabLabel(tab), 32)}</span>
                      {active && <span className="tbn-open-current">Current</span>}
                    </button>
                    {onClose && (
                      <button type="button" className="tbn-open-close" aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`} onClick={(event) => { event.stopPropagation(); onClose(tab.id); }}>
                        <CloseGlyph />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {recentlyClosed.length > 0 && onReopenClosedTab && (
              <>
                <div className="tbn-open-heading tbn-open-heading-closed">Recently closed</div>
                <div className="tbn-open-list">
                  {recentlyClosed.map((record) => (
                    <div className="tbn-open-item" role="none" key={record.closedId}>
                      <button type="button" role="menuitem" className="tbn-open-select" title={`Reopen ${record.name}`} onClick={() => { setOpen(false); onReopenClosedTab(record.closedId); }}>
                        <span className="tbn-open-name">{getTabDisplayName(record.name, 32)}</span>
                        <small>{describeClosedAt(record)}</small>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {tabs.length > 1 && (
        <>
          <span className="tbn-divider" aria-hidden="true" />
          <div className="tbn-history" role="group" aria-label="Switch between tabs">
            <button type="button" className="tbn-history-btn" aria-label="Previous tab" title="Previous tab" onClick={() => prevId && onSelect?.(prevId)} disabled={disabled || !prevId}><NavGlyph direction={-1} /></button>
            <button type="button" className="tbn-history-btn" aria-label="Next tab" title="Next tab" onClick={() => nextId && onSelect?.(nextId)} disabled={disabled || !nextId}><NavGlyph direction={1} /></button>
          </div>
        </>
      )}
    </div>
  );
}
