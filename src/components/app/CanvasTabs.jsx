import TabsSideList, { SidePanelGlyph } from "./TabsSideList.jsx";
import { setSideOpen, useTabStyle } from "../../features/workspace/tabStyle.js";
import { BarIcon } from "./barParts.jsx";
import { useOneBar } from "../../features/hud/useOneBar.js";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { startPresenting, useCanPresent } from "../../features/frames/presentEvent.js";
import { useExclusiveTabPanel } from "./tabPanelExclusive.js";
import { createPortal } from "react-dom";
import { getTabDisplayName, getTabLabel } from "../../features/workspace/tabLabel.js";
import { BROWSER_FILES_ICON, describeTabSync, getTabStatusClass } from "../../features/workspace/tabCloudState.js";
import { describeClosedAt, describeClosedContent } from "../../features/workspace/closedTabs.js";
import { HOVER_EXIT_ANIMATION_MS, buildTabPreview, computePreviewPosition, createHoverIntent } from "../../features/workspace/tabHoverPreview.js";
import WorkspaceModeIcon from "../../features/workspace/WorkspaceModeIcon.jsx";
import { neighborTabId } from "../../features/workspace/tabNeighbor.js";
import { closeOnEscape as registerEscape } from "../../features/hud/popoverEscape.js";
import { MAX_PINNED_TABS, PIN_LIMIT_MESSAGE } from "../../features/workspace/tabPinning.js";
import { MAX_VISIBLE_TABS, MAX_VISIBLE_TABS_WIDE, TAB_ID_ATTRIBUTE, commitCanvasTextEditor, createTabPress, isPassiveBackdrop, tabIdAtPoint, visibleTabLimit } from "../../features/workspace/tabPointerGesture.js";
import { DEVOPS_STUDIOS } from "../../features/devops/devopsStudio.js";
import StudioGlyph from "../../features/devops/StudioGlyph.jsx";

// Anything that counts as "the canvas" for dismissal purposes: the drawing
// surface itself.
const CANVAS_SURFACE_SELECTOR = ".desktop-canvas-region";

const NEW_CANVAS_OPTIONS = [
  { mode: "infinity", type: "canvas", title: "Infinity", subtitle: "Draw anything" },
  { mode: "thinking", type: "thinking", title: "Brainstorming", subtitle: "Collect ideas" },
  { mode: "system-design", type: "system-design", title: "System Design", subtitle: "Test under load" },
  { mode: "network", type: "network", title: "Network", subtitle: "Test the routes" },
  { mode: "todo", type: "todo", title: "Todo", subtitle: "Plan and track" },
  { mode: "markdown", type: "markdown", title: "Notebook", subtitle: "Write notes" },
];
const STUDIO_HINTS = { sql: "Database tables", docker: "compose.yaml", kubernetes: "Manifests, Helm", terraform: ".tf files", actions: "Workflow files" };

function TodoGlyph({ className = "canvas-tab-icon canvas-tab-todo-icon canvas-tab-icon--todo" }) {
  return (
    <svg className={className} viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="2.5" width="14" height="15" rx="2" />
      <path d="m5.5 7 1.2 1.2L9 5.8M11 7h3.5M5.5 13l1.2 1.2L9 11.8M11 13h3.5" />
    </svg>
  );
}

function TabSyncBadge({ meta }) {
  if (!meta || meta.sourceType !== "cloud") return null;
  const status = meta.syncStatus;
  const label = describeTabSync(meta);
  return (
    <span className={`canvas-tab-sync is-${status}`} role="status" aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4.6 12.2h6.2a2.6 2.6 0 0 0 .4-5.2 3.7 3.7 0 0 0-7.2.9 2.2 2.2 0 0 0 .6 4.3Z" />
        {status === "synced" && <path d="m6.2 9.2 1.3 1.3 2.3-2.5" />}
      </svg>
      {status === "dirty" && <i className="canvas-tab-sync-dot is-dirty" />}
      {status === "error" && <i className="canvas-tab-sync-dot is-error" />}
    </span>
  );
}

function ReopenGlyph() {
  return (
    <svg className="canvas-tabs-reopen-icon" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 9.5a5.5 5.5 0 1 1 1.6 3.9" />
      <path d="M4.5 5v4.5H9" />
    </svg>
  );
}

function PinGlyph() {
  return (
    <svg className="canvas-tab-pin-glyph" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 17v5" />
      <path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

function CloseGlyph() {
  return <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>;
}

function NavGlyph({ direction }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction < 0 ? "m10 4-4 4 4 4" : "m6 4 4 4-4 4"} />
    </svg>
  );
}

// The installed app's title bar also holds the search pill and the view controls, so it keeps the smaller maximum.
// The AI panel sits beside the bar from 1024px up (about 500px wide, see --ai-ask-panel-width), so its width does not count as room.
const AI_PANEL_ROOM = 500;
function currentTabLimit(aiPanelOpen) {
  if (typeof window === "undefined") return MAX_VISIBLE_TABS;
  const width = window.innerWidth - (aiPanelOpen && window.innerWidth >= 1024 ? AI_PANEL_ROOM : 0);
  return visibleTabLimit(width, MAX_VISIBLE_TABS_WIDE);
}

/** As wide as its name: icon, name, and room for the × of the open one. */
const tabWidth = (tab) => Math.min(190, 54 + Math.min(130, getTabDisplayName(tab.name).length * 7.8));

/** In the one bar a tab keeps the width of its name, so what fits depends on the names. Counted with the widest tabs, so stepping through them never changes how many show. Null: not known. */
function useTabsThatFit(tabs, enabled) {
  const [room, setRoom] = useState(null);
  useEffect(() => {
    const right = document.querySelector(".desktop-app-top-controls"), left = document.querySelector(".desktop-app-workspace-trigger");
    if (!enabled || !right || !left || typeof ResizeObserver === "undefined") { setRoom(null); return undefined; }
    const read = () => setRoom(Math.round(right.getBoundingClientRect().left - left.getBoundingClientRect().right));
    const observer = new ResizeObserver(read);
    observer.observe(right); observer.observe(document.documentElement);
    read();
    return () => observer.disconnect();
  }, [enabled]);
  return useMemo(() => {
    if (room === null) return null;
    let left = room - 20 - 48 - 34; // the divider, + and the ×
    const widths = tabs.map(tabWidth).sort((a, b) => b - a);
    if (tabs.length > MAX_VISIBLE_TABS_WIDE || widths.reduce((sum, width) => sum + width, 0) > left) left -= 76; // "All 12"
    let count = 0;
    while (count < MAX_VISIBLE_TABS_WIDE && count < widths.length && left >= widths[count]) { left -= widths[count]; count += 1; }
    return Math.max(1, count);
  }, [room, tabs]);
}

function useVisibleTabLimit(aiPanelOpen) {
  const [limit, setLimit] = useState(() => currentTabLimit(aiPanelOpen));
  useEffect(() => {
    const update = () => setLimit(currentTabLimit(aiPanelOpen));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [aiPanelOpen]);
  return limit;
}

const COLLAPSE_KEY = "sketchizi.tabs.collapsed";

// The collapsed/expanded choice survives reloads. Storage can throw (private mode, blocked cookies): fall back to expanded.
function useCollapsedPreference() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return typeof window !== "undefined" && window.localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; }
  });
  useEffect(() => {
    try { window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0"); } catch { /* keep going without persistence */ }
  }, [collapsed]);
  return [collapsed, setCollapsed];
}

// Floating name card for an inactive tab. Portaled to <body> so the bar's overflow can never clip it.
function TabHoverCard({ preview, anchorRect, open, instant, dark, id }) {
  const cardRef = useRef(null);
  const [position, setPosition] = useState(null);
  const [entered, setEntered] = useState(false);
  useLayoutEffect(() => {
    const width = cardRef.current?.offsetWidth || 0;
    setPosition(computePreviewPosition(anchorRect, width, window.innerWidth));
  }, [anchorRect, preview.name, preview.workspace, preview.status?.label]);
  useEffect(() => {
    if (!open) { setEntered(false); return undefined; }
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, [open]);
  const status = preview.status;
  return createPortal(
    <div
      ref={cardRef}
      id={id}
      role="tooltip"
      className={`canvas-tab-hover-card${entered && open ? " is-open" : ""}${instant ? " is-instant" : ""}${dark ? " is-dark" : ""}`}
      style={position ? { left: position.left, top: position.top, maxWidth: `calc(100vw - 16px)` } : { left: 0, top: 0, visibility: "hidden" }}
    >
      <div className="canvas-tab-hover-card-name">{preview.name}</div>
      <div className="canvas-tab-hover-card-meta">
        <span className="canvas-tab-hover-card-workspace">{preview.workspace}</span>
        {status && (
          <>
            <span className="canvas-tab-hover-card-sep" aria-hidden="true">·</span>
            <span className={`canvas-tab-hover-card-status is-${status.tone}`}><i aria-hidden="true" />{status.label}</span>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

function TabSwitcherHud({ tabs, activeId }) {
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current?.querySelector(".is-active")?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);
  return (
    <div className="canvas-tab-switcher" role="listbox" aria-label="Switch Tab" aria-activedescendant={`canvas-tab-switcher-${activeId}`}>
      <div className="canvas-tab-switcher-heading">
        <strong>Switch Tab</strong>
        <span><kbd>Ctrl</kbd> + <kbd>Tab</kbd></span>
      </div>
      <div className="canvas-tab-switcher-list" ref={listRef}>
        {tabs.map((tab) => {
          const pinned = Boolean(tab.pinned && !tab.isTodoTab);
          const active = tab.id === activeId;
          return (
            <div key={tab.id} id={`canvas-tab-switcher-${tab.id}`} role="option" aria-selected={active} className={`canvas-tab-switcher-item${active ? " is-active" : ""}`}>
              {tab.isTodoTab ? <TodoGlyph /> : <WorkspaceModeIcon mode={tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type || "canvas"}`} />}
              <span className="canvas-tab-switcher-name" title={tab.name}>{getTabDisplayName(tab.name)}</span>
              {pinned && <span className="canvas-tab-switcher-badge"><span aria-hidden="true">📌</span> Pinned</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Files that exist already, in the menu for a new tab: [what `onCreate` gets as type, label, hint, icon]. */
const OPEN_OPTIONS = [
  ["open-saved", "Saved Files", "From the cloud", "M7 18h9.5a3.5 3.5 0 0 0 .6-6.95A5.5 5.5 0 0 0 6.4 9.6 4.2 4.2 0 0 0 7 18Z"],
  ["open-browser", "This browser", "Kept on this device", BROWSER_FILES_ICON],
  ["open-local", "This computer", "Drawing files", "M4 7a2 2 0 0 1 2-2h4l2 2.5h6a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"],
];

export default function CanvasTabs({ tabs: storedTabs, activeId, onSelect, onCreate, onClose, onReorder, onTogglePin, switcher = null, onRename, closedTabs = [], onReopenClosedTab, onDeleteClosedTab, onClearClosedTabs, activeMenu = null, activeHistory = null, activeRenameField = null, activeStatusClass = "is-saved", activeStatusLabel = "Saved", disabled = false, showAddButton = true, previewWorkspaceName = "", previewStorageLabel = "Cloud", aiPanelOpen = false, liveTabId = "", liveTabStatus = "" }) {
  // Saved "Frames N" tabs read as "Storyboard N"; stored ids, type and mode are untouched.
  const tabs = useMemo(() => (storedTabs || []).map((tab) => { const name = getTabLabel(tab); return name === tab.name ? tab : { ...tab, name }; }), [storedTabs]);
  const canPresent = useCanPresent(); // the open canvas has frames
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [activeMenuOpen, setActiveMenuOpen] = useState(false);
  useExclusiveTabPanel("canvas-options", activeMenuOpen, () => setActiveMenuOpen(false)); // never open together with the activity history panel
  const [closedMenuOpen, setClosedMenuOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [tabMenuId, setTabMenuId] = useState(null);
  const [hoverPreview, setHoverPreview] = useState(null); // { id, rect, open, instant }
  const hoverExitTimerRef = useRef(null);
  const hoverContextRef = useRef({});
  const hoverIntentRef = useRef(null);
  if (!hoverIntentRef.current) {
    hoverIntentRef.current = createHoverIntent({
      onShow: (id, { instant }) => {
        if (hoverExitTimerRef.current) { window.clearTimeout(hoverExitTimerRef.current); hoverExitTimerRef.current = null; }
        const node = rootRef.current?.querySelector(`[data-canvas-tab-id="${CSS.escape(id)}"]`)?.closest(".canvas-tab-item");
        if (!node) return;
        const { left, right, bottom, width } = node.getBoundingClientRect();
        setHoverPreview({ id, rect: { left, right, bottom, width }, open: true, instant });
      },
      onHide: () => {
        setHoverPreview((current) => (current ? { ...current, open: false } : current));
        if (hoverExitTimerRef.current) window.clearTimeout(hoverExitTimerRef.current);
        hoverExitTimerRef.current = window.setTimeout(() => { hoverExitTimerRef.current = null; setHoverPreview(null); }, HOVER_EXIT_ANIMATION_MS);
      },
    });
  }
  const dismissHoverPreview = useCallback(() => hoverIntentRef.current?.dismiss(), []);
  const [pinPulse, setPinPulse] = useState({ count: 0, on: false });
  const pinPulseTimerRef = useRef(null);
  const tabMenuRef = useRef(null);
  const rootRef = useRef(null);
  const sideRef = useRef(null);
  const tabRoots = useMemo(() => ({ contains: (node) => Boolean(rootRef.current?.contains(node) || sideRef.current?.contains(node)) }), []); // the bar and the side list
  const { style, sideOpen, narrow } = useTabStyle();
  const createMenuRef = useRef(null);
  const moveInCreateMenu = (event) => {
    const items = Array.from(createMenuRef.current?.querySelectorAll("[role='menuitem']") || []);
    const currentIndex = items.indexOf(event.currentTarget);
    let nextIndex = null;
    if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      items.forEach((item, itemIndex) => { item.tabIndex = itemIndex === nextIndex ? 0 : -1; });
      items[nextIndex]?.focus();
    }
  };
  const createTriggerRef = useRef(null);
  const overflowTriggerRef = useRef(null);
  const overflowMenuRef = useRef(null);
  const [overflowPosition, setOverflowPosition] = useState(null);
  const oneBar = useOneBar();
  const widthLimit = useVisibleTabLimit(aiPanelOpen);
  const roomLimit = useTabsThatFit(tabs, oneBar && style === "bar");
  const visibleLimit = roomLimit ?? widthLimit;
  const [collapsedPref, setCollapsed] = useCollapsedPreference();
  // Nothing to collapse into with a single tab, so the bar stays expanded (the preference is kept for later).
  // With the button or the side list only the open tab is in the bar: the rest are in the list.
  const collapsed = style !== "bar" || (collapsedPref && tabs.length > 1);
  const isPinnedTab = (tab) => Boolean(tab?.pinned && !tab.isTodoTab);
  const pinnedCount = tabs.filter(isPinnedTab).length;
  const atPinLimit = pinnedCount >= MAX_PINNED_TABS;
  // Pinned tabs are always on screen, at the far left. The remaining slots show
  // a window of the unpinned tabs that keeps the active one in view.
  const visibleTabs = useMemo(() => {
    if (collapsed) return [tabs.find((tab) => tab.id === activeId) || tabs[0]].filter(Boolean);
    const pinned = tabs.filter(isPinnedTab);
    const unpinned = tabs.filter((tab) => !isPinnedTab(tab));
    const slots = Math.max(1, visibleLimit - pinned.length);
    if (unpinned.length <= slots) return [...pinned, ...unpinned];
    const activeIndex = Math.max(0, unpinned.findIndex((tab) => tab.id === activeId));
    const start = Math.min(Math.max(0, activeIndex - (slots - 1)), unpinned.length - slots);
    return [...pinned, ...unpinned.slice(start, start + slots)];
  }, [tabs, activeId, visibleLimit, collapsed]);
  const visibleIds = new Set(visibleTabs.map((tab) => tab.id));
  const hiddenTabs = tabs.filter((tab) => !visibleIds.has(tab.id));
  const hiddenCount = hiddenTabs.length;
  const listsAll = oneBar || style === "button"; // "All 6": every open tab, not only those that did not fit
  const listedTabs = listsAll ? tabs : hiddenTabs;
  // ‹ › in the title bar: step to the previous / next tab in the full order. The visible window follows the active tab,
  // so stepping past the last visible tab brings a hidden one into view.
  const prevTabId = neighborTabId(tabs, activeId, -1);
  const nextTabId = neighborTabId(tabs, activeId, 1);
  // While collapsed, a tab that needs attention is flagged on the +N button with a dot only: no auto-expand.
  const hiddenAttention = useMemo(() => {
    if (!collapsed) return null;
    let level = null;
    for (const tab of hiddenTabs) {
      if (tab.isTodoTab || !tab.syncMeta) continue;
      const status = getTabStatusClass(tab.syncMeta);
      if (status === "is-error" || status === "is-conflict") return "error";
      if (status === "is-pending" || status === "is-draft") level = "pending";
    }
    return level;
  }, [collapsed, hiddenTabs]);
  const [dragState, setDragState] = useState(null);
  const latestRef = useRef({});
  latestRef.current = { tabs, onSelect, onReorder, disabled };
  const pressSeqRef = useRef(0);
  const clickSeqRef = useRef(0);
  const suppressClickRef = useRef(false);
  const lastSelectRef = useRef({ id: null, at: 0 });

  // One place that switches tabs. It commits an open Excalidraw text editor first (so the text lands in the
  // tab being left), closes the +N menu, and ignores a duplicate for the same tab within a click's lifetime
  // (the click handler and the pointer fallback below can both fire for one press).
  const selectTab = (tabId) => {
    const now = Date.now();
    if (lastSelectRef.current.id === tabId && now - lastSelectRef.current.at < 350) return;
    lastSelectRef.current = { id: tabId, at: now };
    hoverIntentRef.current?.dismiss();
    setOverflowOpen(false);
    if (commitCanvasTextEditor(document)) window.setTimeout(() => latestRef.current.onSelect?.(tabId), 0);
    else latestRef.current.onSelect?.(tabId);
  };
  const selectTabRef = useRef(selectTab);
  selectTabRef.current = selectTab;

  // Pointer handling for the tab bar, all at the document level and never calling preventDefault or
  // stopPropagation, so it cannot interfere with `click` synthesis or with Excalidraw's own blur/commit:
  //  - reordering starts only after 6px of movement (below that it is always a click),
  //  - a press that never produced a click on the tab (target changed between down and up, an overlay or
  //    a re-render ate it) still switches tabs on release,
  //  - a press on a passive dismiss backdrop (the Task inspector scrim) that lands over a tab switches to
  //    that tab while the backdrop still dismisses itself.
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    let press = null;
    const detach = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
    };
    function onMove(event) {
      if (!press || event.pointerId !== press.pointerId) return;
      if (!press.move(event.clientX, event.clientY)) return;
      const overId = tabIdAtPoint(document, event.clientX, event.clientY, tabRoots);
      const sourceId = press.id;
      setDragState((current) => (current && current.id === sourceId && current.overId === overId ? current : { id: sourceId, overId }));
    }
    function onUp(event) {
      if (!press || event.pointerId !== press.pointerId) return;
      const finished = press;
      press = null;
      detach();
      setDragState(null);
      if (finished.release() === "drag") {
        const overId = tabIdAtPoint(document, event.clientX, event.clientY, tabRoots);
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
        if (overId && overId !== finished.id) latestRef.current.onReorder?.(finished.id, overId);
        return;
      }
      const { clientX, clientY } = event;
      window.setTimeout(() => {
        if (clickSeqRef.current === finished.seq) return; // the tab's own click already handled it
        if (tabIdAtPoint(document, clientX, clientY, tabRoots) !== finished.id) return;
        selectTabRef.current(finished.id);
      }, 0);
    }
    function onCancel(event) {
      if (!press || event.pointerId !== press.pointerId) return;
      press = null;
      detach();
      setDragState(null);
    }
    function onDown(event) {
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const { tabs: currentTabs, onReorder: reorder, disabled: isDisabled } = latestRef.current;
      if (isDisabled) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const own = target.closest(`[${TAB_ID_ATTRIBUTE}]`);
      let id = null;
      let viaBackdrop = false;
      if (own && tabRoots.contains(own)) id = own.getAttribute(TAB_ID_ATTRIBUTE);
      else if (isPassiveBackdrop(target)) {
        id = tabIdAtPoint(document, event.clientX, event.clientY, tabRoots);
        viaBackdrop = Boolean(id);
      }
      if (!id) return;
      const tab = (currentTabs || []).find((item) => item.id === id);
      pressSeqRef.current += 1;
      detach();
      press = createTabPress({
        id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, seq: pressSeqRef.current, viaBackdrop,
        canDrag: Boolean(reorder) && !viaBackdrop && !tab?.isTodoTab,
      });
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onCancel, true);
    }
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      detach();
    };
  }, []);

  useEffect(() => {
    setOverflowOpen(false);
    setActiveMenuOpen(false);
    setClosedMenuOpen(false);
    setCreateMenuOpen(false);
    setTabMenuId(null);
  }, [activeId]);

  useEffect(() => () => { if (pinPulseTimerRef.current) window.clearTimeout(pinPulseTimerRef.current); }, []);

  const toggleList = () => { setActiveMenuOpen(false); setClosedMenuOpen(false); setCreateMenuOpen(false); setOverflowOpen((open) => !open); };

  // The pop-out never competes with a drag, a menu or a layout change.
  const hoverBlocked = Boolean(dragState) || Boolean(tabMenuId) || overflowOpen || activeMenuOpen || closedMenuOpen || createMenuOpen || disabled;
  hoverContextRef.current = { blocked: hoverBlocked };
  useEffect(() => { if (hoverBlocked) dismissHoverPreview(); }, [hoverBlocked, dismissHoverPreview]);
  useEffect(() => { dismissHoverPreview(); }, [activeId, dismissHoverPreview]);
  useEffect(() => {
    window.addEventListener("resize", dismissHoverPreview);
    window.addEventListener("scroll", dismissHoverPreview, true);
    return () => {
      window.removeEventListener("resize", dismissHoverPreview);
      window.removeEventListener("scroll", dismissHoverPreview, true);
      hoverIntentRef.current?.dismiss();
      if (hoverExitTimerRef.current) window.clearTimeout(hoverExitTimerRef.current);
    };
  }, [dismissHoverPreview]);

  // Right-click menu for a single tab (Pin tab / Unpin tab).
  useEffect(() => {
    if (!tabMenuId) return undefined;
    tabMenuRef.current?.querySelector("[role='menuitem']")?.focus();
    const closeOnOutsideInteraction = (event) => {
      if (!tabMenuRef.current?.contains(event.target)) setTabMenuId(null);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setTabMenuId(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [tabMenuId]);

  useEffect(() => {
    if (tabMenuId && !tabs.some((tab) => tab.id === tabMenuId)) setTabMenuId(null);
  }, [tabs, tabMenuId]);

  // Pin from the badge button or the context menu. When the cap refuses it,
  // briefly highlight the pinned badges so it is clear which ones to release.
  const requestPinToggle = (tabId) => {
    const result = onTogglePin?.(tabId);
    if (result?.status !== "limit") return;
    if (pinPulseTimerRef.current) window.clearTimeout(pinPulseTimerRef.current);
    setPinPulse((current) => ({ count: current.count + 1, on: true }));
    pinPulseTimerRef.current = window.setTimeout(() => {
      pinPulseTimerRef.current = null;
      setPinPulse((current) => ({ ...current, on: false }));
    }, 1100);
  };

  // Close every top-bar tab/mode popover as soon as the canvas or the in-canvas
  // Page Header is clicked, touched or focused (capture phase, so surfaces that
  // stop propagation, such as the Page Header inputs, still dismiss the menus).
  const anyMenuOpen = overflowOpen || activeMenuOpen || closedMenuOpen || createMenuOpen;
  useEffect(() => {
    if (!anyMenuOpen) return undefined;
    const dismissOnCanvasInteraction = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (rootRef.current?.contains(target) || overflowMenuRef.current?.contains(target)) return;
      if (!target.closest(CANVAS_SURFACE_SELECTOR)) return;
      setOverflowOpen(false);
      setActiveMenuOpen(false);
      setClosedMenuOpen(false);
      setCreateMenuOpen(false);
    };
    const events = ["pointerdown", "mousedown", "touchstart", "focusin"];
    events.forEach((name) => document.addEventListener(name, dismissOnCanvasInteraction, true));
    return () => {
      events.forEach((name) => document.removeEventListener(name, dismissOnCanvasInteraction, true));
    };
  }, [anyMenuOpen]);


  // The "+" and "recently closed" menus open to the right of their button and are nudged back inside the window,
  // so a bar with a single tab (the buttons sit near the left edge) or a narrow window never clips them.
  useLayoutEffect(() => {
    const menu = createMenuOpen ? createMenuRef.current : closedMenuOpen ? rootRef.current?.querySelector(".canvas-tabs-closed-menu") : null;
    const wrap = menu?.parentElement;
    if (!menu || !wrap) return undefined;
    const place = () => {
      const margin = 8;
      const wrapLeft = wrap.getBoundingClientRect().left;
      const width = menu.offsetWidth;
      const left = Math.max(margin, Math.min(wrapLeft, window.innerWidth - width - margin));
      menu.style.left = `${Math.round(left - wrapLeft)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [createMenuOpen, closedMenuOpen]);

  // The tab options menu opens under its own tab, nudged back inside the window. Phones keep the full-width sheet
  // from narrow-hud.css.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const menu = activeMenuOpen ? root?.querySelector(".canvas-tabs-active-menu") : null;
    if (!menu) return undefined;
    const place = () => {
      const tab = root.querySelector(".canvas-tab-item.is-active");
      if (!tab || window.matchMedia?.("(max-width: 520px)").matches) { menu.style.left = ""; return; }
      const margin = 8;
      const left = Math.max(margin, Math.min(tab.getBoundingClientRect().left, window.innerWidth - menu.offsetWidth - margin));
      menu.style.left = `${Math.round(left - root.getBoundingClientRect().left)}px`;
    };
    place();
    window.addEventListener("resize", place);
    root.addEventListener("scroll", place, true); // the tab strip scrolls sideways under the open menu
    return () => { window.removeEventListener("resize", place); root.removeEventListener("scroll", place, true); };
  }, [activeMenuOpen, activeId, tabs]);

  useEffect(() => {
    if (!createMenuOpen) return undefined;
    createMenuRef.current?.querySelector("[role='menuitem']")?.focus();
    const closeOnOutsideInteraction = (event) => {
      if (!rootRef.current?.contains(event.target)) setCreateMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setCreateMenuOpen(false);
      createTriggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [createMenuOpen]);

  useEffect(() => {
    if (!closedMenuOpen) return undefined;
    const closeOnOutsideInteraction = (event) => {
      if (!rootRef.current?.contains(event.target)) setClosedMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setClosedMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [closedMenuOpen]);

  useEffect(() => {
    if (closedMenuOpen && closedTabs.length === 0) setClosedMenuOpen(false);
  }, [closedMenuOpen, closedTabs.length]);

  useEffect(() => {
    if (!activeMenuOpen) return undefined;
    const closeOnOutsideInteraction = (event) => {
      if (!rootRef.current?.contains(event.target)) setActiveMenuOpen(false);
    };
    const releaseEscape = registerEscape(() => setActiveMenuOpen(false)); // wherever the focus is
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      releaseEscape();
    };
  }, [activeMenuOpen]);

  useEffect(() => {
    if (!overflowOpen) return undefined;
    const closeOnOutsideInteraction = (event) => {
      if (!rootRef.current?.contains(event.target) && !overflowMenuRef.current?.contains(event.target)) setOverflowOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOverflowOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [overflowOpen]);

  useEffect(() => {
    if (!overflowOpen) {
      setOverflowPosition(null);
      return undefined;
    }
    const updatePosition = () => {
      const trigger = overflowTriggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const start = style === "button" ? rootRef.current?.getBoundingClientRect().left ?? rect.left : rect.left; // the list of all tabs opens under the open tab
      const menuWidth = overflowMenuRef.current?.offsetWidth || 220;
      const top = rect.bottom + 5;
      const left = Math.max(8, Math.min(start, window.innerWidth - menuWidth - 8));
      setOverflowPosition({ top, left });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [overflowOpen, hiddenCount, listsAll]);

  const renderTab = (tab) => {
    const pinned = isPinnedTab(tab);
    const pinBlocked = !pinned && atPinLimit;
    const pinLabel = `Unpin ${tab.name}`;
    return (
    <div
      className={`canvas-tab-item${activeId === tab.id ? " is-active" : ""}${pinned ? " is-pinned" : ""}${dragState?.id === tab.id ? " is-drag-source" : ""}${dragState && dragState.overId === tab.id && dragState.id !== tab.id ? " is-drop-target" : ""}`}
      key={tab.id}
      data-tab-mode={tab.isTodoTab ? "todo" : tab.type || "canvas"}
      title={activeId === tab.id ? tab.name : undefined}
      onMouseEnter={(event) => { if (activeId !== tab.id && !hoverContextRef.current.blocked && event.buttons === 0) hoverIntentRef.current?.enter(tab.id); }}
      onMouseLeave={() => hoverIntentRef.current?.leave()}
      onContextMenu={(event) => {
        if (tab.isTodoTab || !onTogglePin) return;
        event.preventDefault();
        event.stopPropagation();
        setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(false); setCreateMenuOpen(false);
        setTabMenuId(tab.id);
      }}
    >
      <button
        type="button"
        role="tab"
        className={`canvas-tab${activeId === tab.id ? " is-active" : ""}${pinned ? " is-pinned" : ""}${liveTabId === tab.id ? " is-live" : ""}`}
        aria-selected={activeId === tab.id}
        title={activeId === tab.id ? tab.name : undefined}
        aria-describedby={hoverPreview?.open && hoverPreview.id === tab.id ? "canvas-tab-hover-card" : undefined}
        data-canvas-tab-id={tab.id}
        onClick={() => {
          clickSeqRef.current = pressSeqRef.current;
          if (suppressClickRef.current) return; // this click is the tail of a reorder drag
          if (style === "button" && tab.id === activeId && tabs.length > 1) toggleList();
          else selectTab(tab.id);
        }}
        onDoubleClick={() => { if (!tab.isTodoTab) { setOverflowOpen(false); setActiveMenuOpen(false); onRename?.(tab.id); } }}
        disabled={disabled}
      >
        {tab.isTodoTab ? <TodoGlyph /> : liveTabId === tab.id ? <span className={`canvas-tab-icon canvas-tab-live is-${liveTabStatus}`} role="img" aria-label={liveTabStatus === "connected" ? "Shared now" : "Shared, reconnecting"} title={liveTabStatus === "connected" ? "Shared now" : "Shared, reconnecting"} /> : <WorkspaceModeIcon mode={tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type || "canvas"}`} />}
        <span className="canvas-tab-name">{getTabDisplayName(tab.name)}</span>
        {tab.isTodoTab && tab.badgeCount > 0 && <span className="canvas-tab-count-badge" aria-label={`${tab.badgeCount} open tasks`}>{tab.badgeCount}</span>}
        {tab.syncMeta?.sourceType === "cloud" ? <TabSyncBadge meta={tab.syncMeta} /> : tab.isTodoTab ? null : activeId === tab.id ? <span className={`canvas-tab-status-dot ${activeStatusClass}`} role="status" aria-label={activeStatusLabel} title={activeStatusLabel} /> : tab.syncMeta && <span className={`canvas-tab-status-dot ${getTabStatusClass(tab.syncMeta)}`} role="status" aria-label={describeTabSync(tab.syncMeta)} title={describeTabSync(tab.syncMeta)} />}
      </button>
      {/* With frames on the canvas the tab's icon is the play button, in the same place, so the tab keeps its size. */}
      {activeId === tab.id && canPresent && !tab.isTodoTab && (
        <button type="button" className={`canvas-tab-play canvas-tab-icon--${tab.type || "canvas"}`} aria-label="Present" title="Present the frames (Esc to exit)" onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); setActiveMenuOpen(false); startPresenting(); }} disabled={disabled}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3.5h18M4.5 3.5v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-11M12 16.5v2M8 21.5l4-3 4 3" /><path d="M10.3 7.3v5.4l4.4-2.7z" fill="currentColor" stroke="none" /></svg>
        </button>
      )}
      {/* The tab options dropdown. With a mouse it shares one slot with the status dot: the dot at rest, the chevron on hover or focus. */}
      {activeId === tab.id && activeMenu && (
        <span className="canvas-tab-inline-tools">
          <button type="button" className={`canvas-tab-menu-trigger${activeMenuOpen ? " is-open" : ""}`} aria-label="Canvas options" aria-haspopup="dialog" aria-expanded={activeMenuOpen} title={activeMenuOpen ? "Close tab options" : "Tab options"} onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); setActiveMenuOpen((open) => !open); }} disabled={disabled}><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.25 6.25 3.75 3.75 3.75-3.75" /></svg></button>
        </span>
      )}
      {/* Everything else the active tab offers (rename, pin, history, save, download, export) is in that one menu.
          Renaming covers the name in place, so the tab never changes size. */}
      {activeId === tab.id && !tab.isTodoTab && activeRenameField && <span className="canvas-tab-inline-rename">{activeRenameField}</span>}
      {activeId === tab.id && !tab.isTodoTab && activeHistory}
      {/* A pinned tab shows its pin (click to unpin); pinning is in the tab menu and the right-click menu. */}
      {onTogglePin && !tab.isTodoTab && pinned && (
          <button
            type="button"
            key={`pin-${pinPulse.count}`}
            className={`canvas-tab-pin is-pinned${pinPulse.on ? " is-pulsing" : ""}`}
            aria-label={pinLabel}
            aria-pressed
            title={pinLabel}
            onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); requestPinToggle(tab.id); }}
            disabled={disabled}
          ><PinGlyph /></button>
        )}
      {activeId === tab.id && !tab.isTodoTab && onClose && !pinned && <span className="canvas-tab-cluster-divider" aria-hidden="true" />}
      {onClose && !pinned && <button type="button" className="canvas-tab-close" aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`} onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); onClose(tab.id); }} disabled={disabled}><CloseGlyph /></button>}
      {tabMenuId === tab.id && (
        <div ref={tabMenuRef} className="canvas-tab-context-menu" role="menu" aria-label={`${tab.name} tab options`}>
          <button
            type="button"
            role="menuitem"
            className={pinBlocked ? "is-blocked" : ""}
            aria-disabled={pinBlocked || undefined}
            title={pinBlocked ? PIN_LIMIT_MESSAGE : undefined}
            onClick={() => { setTabMenuId(null); requestPinToggle(tab.id); }}
          >
            <span aria-hidden="true">📌</span>
            <span>{pinned ? "Unpin tab" : "Pin tab"}</span>
            {pinBlocked && <small>{pinnedCount}/{MAX_PINNED_TABS} pinned</small>}
          </button>
          {style === "bar" && (tabs.length > 1 || collapsedPref) && (
            <button type="button" role="menuitem" className="canvas-tab-context-collapse" onClick={() => { setTabMenuId(null); dismissHoverPreview(); setCollapsed((value) => !value); }}>
              <span aria-hidden="true">{collapsed ? "›" : "‹"}</span>
              <span>{collapsed ? "Expand tab bar" : "Collapse tab bar"}</span>
            </button>
          )}
        </div>
      )}
    </div>
    );
  };

  const tabIcon = (tab) => (tab.isTodoTab ? <TodoGlyph /> : <WorkspaceModeIcon mode={tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type || "canvas"}`} />);
  const tabStatus = (tab) => (tab.syncMeta?.sourceType === "cloud" ? <TabSyncBadge meta={tab.syncMeta} /> : tab.syncMeta && !tab.isTodoTab && <span className={`canvas-tab-status-dot ${getTabStatusClass(tab.syncMeta)}`} role="status" aria-label={describeTabSync(tab.syncMeta)} title={describeTabSync(tab.syncMeta)} />);
  const sideHost = typeof document === "undefined" ? null : document.querySelector(".app"); // outside the header, so nothing there clips or moves it

  const activeTab = tabs.find((tab) => tab.id === activeId);
  const activeTabPinned = Boolean(activeTab && isPinnedTab(activeTab));
  const activeTabPin = !onTogglePin || !activeTab || activeTab.isTodoTab ? null : {
    pinned: activeTabPinned,
    blocked: !activeTabPinned && atPinLimit,
    toggle: () => { setActiveMenuOpen(false); requestPinToggle(activeTab.id); },
  };

  return (
    <div className={`canvas-tabs-bar${collapsed ? " is-collapsed" : ""}`} role="tablist" aria-label="Workspace tabs" ref={rootRef} onContextMenu={(event) => { if (!closedTabs.length || !onReopenClosedTab) return; event.preventDefault(); setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(true); }}>
      {style === "side" && tabs.length > 0 && (
        <button type="button" className={`canvas-tabs-side-toggle${sideOpen ? " is-open" : ""}`} aria-expanded={sideOpen} aria-label={sideOpen ? "Hide the tab list" : `Show the tab list, ${tabs.length} open`} title={sideOpen ? "Hide the tab list" : "Show the tab list"} onClick={() => setSideOpen(!sideOpen)}>
          <SidePanelGlyph />{!sideOpen && hiddenAttention === "error" && <i className="canvas-tabs-overflow-dot is-error" aria-hidden="true" />}
        </button>
      )}
      <div className="canvas-tabs-list">
        {visibleTabs.map(renderTab)}
        <div className="canvas-tab-controls-group">
        {style !== "side" && hiddenCount > 0 && (
          <div className="canvas-tabs-overflow">
            <button ref={overflowTriggerRef} type="button" className={`canvas-tabs-overflow-trigger${overflowOpen ? " is-open" : ""}`} aria-haspopup="menu" aria-expanded={overflowOpen} onClick={toggleList} aria-label={listsAll ? `All tabs, ${tabs.length} open${hiddenAttention === "error" ? " (a tab has an error)" : ""}` : `Show ${hiddenCount} other tab${hiddenCount === 1 ? "" : "s"}${hiddenAttention === "error" ? " (a tab has an error)" : hiddenAttention === "pending" ? " (a tab has unsaved changes)" : ""}`}>{oneBar ? <>All {tabs.length}<BarIcon name="down" size={16} /></> : listsAll ? <>{tabs.length}<span className="canvas-tabs-overflow-word"> open</span><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.25 6.25 3.75 3.75 3.75-3.75" /></svg></> : `+${hiddenCount}`}{hiddenAttention && <i className={`canvas-tabs-overflow-dot is-${hiddenAttention}`} aria-hidden="true" />}</button>
            {overflowOpen && typeof document !== "undefined" && createPortal(
              <div
                ref={overflowMenuRef}
                className="canvas-tabs-overflow-menu canvas-tabs-overflow-menu-portal"
                role="menu"
                style={overflowPosition ? { top: overflowPosition.top, left: overflowPosition.left } : { visibility: "hidden", top: 0, left: 0 }}
              >
                {listedTabs.map((tab) => (
                  <div className={`canvas-tabs-overflow-item${activeId === tab.id ? " is-active" : ""}`} role="none" key={tab.id}>
                    <button type="button" role="menuitem" className={activeId === tab.id ? "is-active" : ""} onClick={() => { onSelect?.(tab.id); setOverflowOpen(false); }}>
                      <span className="canvas-tabs-overflow-name">{tabIcon(tab)}<span className="canvas-tabs-overflow-label" title={tab.name}>{getTabDisplayName(tab.name)}</span></span>
                      {tabStatus(tab)}
                    </button>
                    {onClose && <button type="button" className="canvas-tab-close canvas-tabs-overflow-close" aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`} onClick={() => { setOverflowOpen(false); onClose(tab.id); }} disabled={disabled}><CloseGlyph /></button>}
                  </div>
                ))}
              </div>,
              document.body
            )}
          </div>
        )}
        {!oneBar && closedTabs.length > 0 && onReopenClosedTab && (
          <div className="canvas-tabs-closed">
            <button type="button" className={`canvas-tabs-closed-trigger${closedMenuOpen ? " is-open" : ""}`} aria-haspopup="menu" aria-expanded={closedMenuOpen} aria-label={`Recently closed canvases (${closedTabs.length})`} title="Recently closed (Ctrl/Cmd+Shift+T reopens the last one)" onClick={() => { setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen((open) => !open); }} disabled={disabled}>
              <ReopenGlyph />
              <span className="canvas-tabs-closed-count">{closedTabs.length}</span>
            </button>
            {closedMenuOpen && (
              <div className="canvas-tabs-closed-menu" role="menu" aria-label="Recently closed canvases">
                <div className="canvas-tabs-closed-heading">
                  <strong>Recently closed</strong>
                  <span>Local drafts kept in this browser</span>
                  <kbd title="Reopen the last closed tab">Ctrl+Shift+T</kbd>
                </div>
                {closedTabs.map((record) => (
                  <div className="canvas-tabs-closed-item" role="none" key={record.closedId}>
                    <button type="button" role="menuitem" className="canvas-tabs-closed-open" title={`Reopen ${record.name}`} onClick={() => { setClosedMenuOpen(false); onReopenClosedTab(record.closedId); }}>
                      <span className="canvas-tabs-closed-name">{getTabDisplayName(record.name)}</span>
                      <small>{describeClosedAt(record)} · {describeClosedContent(record)}</small>
                    </button>
                    {onDeleteClosedTab && <button type="button" className="canvas-tab-close canvas-tabs-closed-delete" aria-label={`Delete draft ${record.name}`} title="Delete this draft permanently" onClick={() => onDeleteClosedTab(record.closedId)}><CloseGlyph /></button>}
                  </div>
                ))}
                {onClearClosedTabs && <button type="button" role="menuitem" className="canvas-tabs-closed-clear" onClick={() => { setClosedMenuOpen(false); onClearClosedTabs(); }}>Delete all local drafts</button>}
              </div>
            )}
          </div>
        )}
        {showAddButton && (
          <div className="canvas-tabs-create-wrap">
            <button ref={createTriggerRef} type="button" className={`canvas-tabs-add${createMenuOpen ? " is-open" : ""}`}
              aria-label="Create new tab" title="Create new canvas" aria-haspopup="menu" aria-expanded={createMenuOpen}
              aria-controls="canvas-tabs-create-menu"
              onClick={() => { setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(false); setCreateMenuOpen((open) => !open); }}
              disabled={disabled}>
              <svg className="canvas-tabs-add-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            {createMenuOpen && (
              <div ref={createMenuRef} id="canvas-tabs-create-menu" className="canvas-tabs-create-menu" role="menu" aria-label="New canvas type">
                <div className="canvas-tabs-create-eyebrow">New canvas</div>
                {NEW_CANVAS_OPTIONS.map((option, index) => (
                  <button key={option.mode} type="button" role="menuitem" tabIndex={index === 0 ? 0 : -1}
                    className={`canvas-tabs-create-option canvas-tabs-create-option--${option.mode}`}
                    onClick={() => { setCreateMenuOpen(false); onCreate?.({ type: option.type, mode: option.mode }); }}
                    onKeyDown={moveInCreateMenu}>
                    {option.mode === "todo" ? <TodoGlyph className="canvas-tabs-create-option-icon" /> : <WorkspaceModeIcon mode={option.mode === "infinity" ? "canvas" : option.mode} className="canvas-tabs-create-option-icon" />}
                    <span className="canvas-tabs-create-option-copy"><strong>{option.title}</strong><small>{option.subtitle}</small></span>
                  </button>
                ))}
                {/* On a computer these are in the Files panel. */}
                {!oneBar && <>
                <div className="canvas-tabs-create-eyebrow canvas-tabs-create-eyebrow--files">Open</div>
                {OPEN_OPTIONS.map(([type, label, hint, icon]) => (
                  <button key={type} type="button" role="menuitem" tabIndex={-1}
                    className={`canvas-tabs-create-option canvas-tabs-create-option--file canvas-tabs-create-option--${type}`}
                    onClick={() => { setCreateMenuOpen(false); onCreate?.({ type }); }}
                    onKeyDown={moveInCreateMenu}>
                    <svg className="canvas-tabs-create-option-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
                    <span className="canvas-tabs-create-option-copy"><strong>{label}</strong><small>{hint}</small></span>
                  </button>
                ))}
                <button type="button" role="menuitem" tabIndex={-1}
                  className="canvas-tabs-create-option canvas-tabs-create-option--file canvas-tabs-create-option--notion"
                  onClick={() => { setCreateMenuOpen(false); onCreate?.({ type: "notion-open", mode: "markdown" }); }}
                  onKeyDown={moveInCreateMenu}>
                  <svg className="canvas-tabs-create-option-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
                    <path d="M8.5 16.5v-9l7 9v-9" />
                  </svg>
                  <span className="canvas-tabs-create-option-copy"><strong>Notion page</strong><small>Synced both ways</small></span>
                </button>
                </>}
                <div className="canvas-tabs-create-eyebrow canvas-tabs-create-eyebrow--files">Diagram from a file</div>
                {DEVOPS_STUDIOS.map(([studio, label, file]) => (
                  <button key={studio} type="button" role="menuitem" tabIndex={-1}
                    className={`canvas-tabs-create-option canvas-tabs-create-option--file canvas-tabs-create-option--${studio}`}
                    onClick={() => { setCreateMenuOpen(false); onCreate?.({ type: "studio", mode: studio }); }}
                    onKeyDown={moveInCreateMenu}>
                    <StudioGlyph studio={studio} className="canvas-tabs-create-option-icon" />
                    <span className="canvas-tabs-create-option-copy"><strong>{label}</strong><small>{STUDIO_HINTS[studio] || file}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!oneBar && tabs.length > 1 && (
          <div className="canvas-tabs-nav" role="group" aria-label="Switch between tabs">
            <button type="button" className="canvas-tabs-nav-button canvas-tabs-nav-prev" aria-label="Previous tab" title="Previous tab" onClick={() => { if (prevTabId) selectTab(prevTabId); }} disabled={disabled || !prevTabId}><NavGlyph direction={-1} /></button>
            <button type="button" className="canvas-tabs-nav-button canvas-tabs-nav-next" aria-label="Next tab" title="Next tab" onClick={() => { if (nextTabId) selectTab(nextTabId); }} disabled={disabled || !nextTabId}><NavGlyph direction={1} /></button>
          </div>
        )}
        {!oneBar && style === "bar" && (tabs.length > 1 || collapsedPref) && (
          <button type="button" className={`canvas-tabs-collapse${collapsed ? " is-collapsed" : ""}`}
            aria-label={collapsed ? "Expand tab bar" : "Collapse tab bar"} aria-pressed={collapsed} title={collapsed ? "Show all tabs" : "Collapse to the active tab"}
            onClick={() => { setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(false); setCreateMenuOpen(false); dismissHoverPreview(); setCollapsed((value) => !value); }}
            disabled={disabled}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={collapsed ? "m6 4 4 4-4 4" : "m10 4-4 4 4 4"} /></svg>
          </button>
        )}
        </div>
      </div>
      {style === "side" && sideOpen && sideHost && createPortal(
        <TabsSideList
          ref={sideRef} tabs={tabs} activeId={activeId} narrow={narrow} disabled={disabled}
          rowClass={(tab) => `${dragState?.id === tab.id ? " is-drag-source" : ""}${dragState && dragState.overId === tab.id && dragState.id !== tab.id ? " is-drop-target" : ""}`}
          onTab={(tabId) => {
            clickSeqRef.current = pressSeqRef.current;
            if (suppressClickRef.current) return;
            if (narrow) setSideOpen(false);
            if (tabId !== activeId) selectTab(tabId);
          }}
          onRename={onRename} onClose={onClose} onUnpin={requestPinToggle} isPinned={isPinnedTab}
          renderIcon={tabIcon} renderStatus={tabStatus} closeGlyph={<CloseGlyph />} pinGlyph={<PinGlyph />}
        />, sideHost)}
      {hoverPreview && typeof document !== "undefined" && (() => {
        const tab = tabs.find((item) => item.id === hoverPreview.id);
        const preview = buildTabPreview({ tab, activeId, workspaceName: previewWorkspaceName, storageLabel: previewStorageLabel });
        if (!preview) return null;
        const dark = Boolean(rootRef.current?.closest(".app")?.classList.contains("theme-dark"));
        return <TabHoverCard id="canvas-tab-hover-card" preview={preview} anchorRect={hoverPreview.rect} open={hoverPreview.open} instant={hoverPreview.instant} dark={dark} />;
      })()}
      {activeMenuOpen && activeMenu && <div className="canvas-tabs-active-menu" role="dialog" aria-label="Canvas options">{activeMenu({ close: () => setActiveMenuOpen(false), pin: activeTabPin })}</div>}
      {switcher?.open && tabs.length > 1 && <TabSwitcherHud tabs={tabs} activeId={switcher.activeId} />}
    </div>
  );
}
