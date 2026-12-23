import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useExclusiveTabPanel } from "./tabPanelExclusive.js";
import { createPortal } from "react-dom";
import { getTabDisplayName, getTabLabel } from "../../features/workspace/tabLabel.js";
import { describeTabSync, getTabStatusClass } from "../../features/workspace/tabCloudState.js";
import { countLiveElements, describeClosedAt } from "../../features/workspace/closedTabs.js";
import { HOVER_EXIT_ANIMATION_MS, buildTabPreview, computePreviewPosition, createHoverIntent } from "../../features/workspace/tabHoverPreview.js";
import WorkspaceModeIcon from "../../features/workspace/WorkspaceModeIcon.jsx";
import { neighborTabId } from "../../features/workspace/tabNeighbor.js";
import { MAX_PINNED_TABS, PIN_LIMIT_MESSAGE } from "../../features/workspace/tabPinning.js";
import { MAX_VISIBLE_TABS, MAX_VISIBLE_TABS_WIDE, TAB_ID_ATTRIBUTE, commitCanvasTextEditor, createTabPress, isPassiveBackdrop, tabIdAtPoint, visibleTabLimit } from "../../features/workspace/tabPointerGesture.js";

// Anything that counts as "the canvas" for dismissal purposes: the drawing
// surface itself plus the in-canvas Pages header, page mask and navigator.
const CANVAS_SURFACE_SELECTOR = [
  ".desktop-canvas-region",
  ".pages-book-workspace",
  ".pages-book-ui",
  ".pages-editorial-header",
  ".canvas-pages-mask",
  ".canvas-pages-navigation",
].join(",");

const NEW_CANVAS_OPTIONS = [
  { mode: "infinity", type: "canvas", title: "Infinity", subtitle: "Unbounded freeform whiteboard" },
  { mode: "pages", type: "pages", title: "Pages", subtitle: "Structured chapter-based document" },
  { mode: "system-design", type: "system-design", title: "System Design", subtitle: "Architecture diagrams and simulation" },
  { mode: "frames", type: "frames", title: "Storyboards", subtitle: "Sequence multi-frame boards & step-by-step walkthroughs" },
  { mode: "thinking", type: "thinking", title: "Thinking Board", subtitle: "Brainstorm, connect ideas, and map out messy thoughts" },
  { mode: "markdown", type: "markdown", title: "Markdown", subtitle: "Write Markdown with a live, MarkText-style preview" },
];

function TodoGlyph() {
  return (
    <svg className="canvas-tab-icon canvas-tab-todo-icon" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  const inBrowserTab = window.matchMedia?.("(display-mode: browser)").matches;
  const width = window.innerWidth - (aiPanelOpen && window.innerWidth >= 1024 ? AI_PANEL_ROOM : 0);
  return visibleTabLimit(width, inBrowserTab ? MAX_VISIBLE_TABS_WIDE : MAX_VISIBLE_TABS);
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
              {tab.isTodoTab ? <TodoGlyph /> : <WorkspaceModeIcon mode={tab.type === "page" ? "pages" : tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type === "page" ? "pages" : tab.type || "canvas"}`} />}
              <span className="canvas-tab-switcher-name" title={tab.name}>{getTabDisplayName(tab.name)}</span>
              {pinned && <span className="canvas-tab-switcher-badge"><span aria-hidden="true">📌</span> Pinned</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CanvasTabs({ tabs: storedTabs, activeId, onSelect, onCreate, onClose, onReorder, onTogglePin, switcher = null, onRename, closedTabs = [], onReopenClosedTab, onDeleteClosedTab, onClearClosedTabs, activeMenu = null, activeBadge = null, activeRenameAction = null, activeDownloadAction = null, activeNotionAction = null, activeQuickSaveAction = null, activeStorageAction = null, activeStatusClass = "is-saved", activeStatusLabel = "Saved", disabled = false, showAddButton = true, previewWorkspaceName = "", previewStorageLabel = "Cloud", aiPanelOpen = false }) {
  // Saved "Frames N" tabs read as "Storyboard N"; stored ids, type and mode are untouched.
  const tabs = useMemo(() => (storedTabs || []).map((tab) => { const name = getTabLabel(tab); return name === tab.name ? tab : { ...tab, name }; }), [storedTabs]);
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
  const createMenuRef = useRef(null);
  // The active tab's floating control strip hangs leftwards from the tab, so under the first tabs it (and the rename
  // box centred on it) would leave the screen. Measure after every render and on size changes, then nudge it back.
  useLayoutEffect(() => {
    const strip = rootRef.current?.querySelector(".canvas-tab-item.is-active > .canvas-tab-actions");
    if (!strip) return undefined;
    const keepOnScreen = () => {
      const input = strip.querySelector(".canvas-tab-rename-input");
      const lefts = [strip, input].filter(Boolean).map((node) => node.getBoundingClientRect()).filter((rect) => rect.width).map((rect) => rect.left);
      if (!lefts.length) return;
      const current = parseFloat(strip.style.getPropertyValue("--canvas-tab-strip-shift")) || 0;
      const next = Math.max(0, Math.ceil(8 - (Math.min(...lefts) - current)));
      if (next !== current) strip.style.setProperty("--canvas-tab-strip-shift", `${next}px`);
    };
    keepOnScreen();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(keepOnScreen);
    observer?.observe(strip);
    window.addEventListener("resize", keepOnScreen);
    return () => { observer?.disconnect(); window.removeEventListener("resize", keepOnScreen); };
  });
  const createTriggerRef = useRef(null);
  const overflowTriggerRef = useRef(null);
  const overflowMenuRef = useRef(null);
  const [overflowPosition, setOverflowPosition] = useState(null);
  const visibleLimit = useVisibleTabLimit(aiPanelOpen);
  const [collapsedPref, setCollapsed] = useCollapsedPreference();
  // Nothing to collapse into with a single tab, so the bar stays expanded (the preference is kept for later).
  const collapsed = collapsedPref && tabs.length > 1;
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
      const overId = tabIdAtPoint(document, event.clientX, event.clientY, rootRef.current);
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
        const overId = tabIdAtPoint(document, event.clientX, event.clientY, rootRef.current);
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
        if (overId && overId !== finished.id) latestRef.current.onReorder?.(finished.id, overId);
        return;
      }
      const { clientX, clientY } = event;
      window.setTimeout(() => {
        if (clickSeqRef.current === finished.seq) return; // the tab's own click already handled it
        if (tabIdAtPoint(document, clientX, clientY, rootRef.current) !== finished.id) return;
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
      if (own && rootRef.current?.contains(own)) id = own.getAttribute(TAB_ID_ATTRIBUTE);
      else if (isPassiveBackdrop(target)) {
        id = tabIdAtPoint(document, event.clientX, event.clientY, rootRef.current);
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
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setActiveMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideInteraction, true);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideInteraction, true);
      document.removeEventListener("keydown", closeOnEscape, true);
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
      const menuWidth = overflowMenuRef.current?.offsetWidth || 220;
      const pagesHeader = document.querySelector(".pages-book-workspace .pages-editorial-header");
      const pagesHeaderBottom = pagesHeader?.getBoundingClientRect().bottom || 0;
      const top = Math.max(rect.bottom + 5, pagesHeaderBottom + (pagesHeader ? 8 : 0));
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
      setOverflowPosition({ top, left });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [overflowOpen, hiddenCount]);

  const renderTab = (tab) => {
    const pinned = isPinnedTab(tab);
    const pinBlocked = !pinned && atPinLimit;
    const pinLabel = pinned ? `Unpin ${tab.name}` : pinBlocked ? PIN_LIMIT_MESSAGE : `Pin ${tab.name}`;
    return (
    <div
      className={`canvas-tab-item${activeId === tab.id ? " is-active" : ""}${pinned ? " is-pinned" : ""}${dragState?.id === tab.id ? " is-drag-source" : ""}${dragState && dragState.overId === tab.id && dragState.id !== tab.id ? " is-drop-target" : ""}`}
      key={tab.id}
      data-tab-mode={tab.isTodoTab ? "todo" : tab.type === "page" ? "pages" : tab.type || "canvas"}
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
        className={`canvas-tab${activeId === tab.id ? " is-active" : ""}${pinned ? " is-pinned" : ""}`}
        aria-selected={activeId === tab.id}
        title={activeId === tab.id ? tab.name : undefined}
        aria-describedby={hoverPreview?.open && hoverPreview.id === tab.id ? "canvas-tab-hover-card" : undefined}
        data-canvas-tab-id={tab.id}
        onClick={() => {
          clickSeqRef.current = pressSeqRef.current;
          if (suppressClickRef.current) return; // this click is the tail of a reorder drag
          selectTab(tab.id);
        }}
        onDoubleClick={() => { if (!tab.isTodoTab) { setOverflowOpen(false); setActiveMenuOpen(false); onRename?.(tab.id); } }}
        disabled={disabled}
      >
        {tab.isTodoTab ? <TodoGlyph /> : <WorkspaceModeIcon mode={tab.type === "page" ? "pages" : tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type === "page" ? "pages" : tab.type || "canvas"}`} />}
        <span className="canvas-tab-name">{getTabDisplayName(tab.name)}</span>
        {tab.isTodoTab && tab.badgeCount > 0 && <span className="canvas-tab-count-badge" aria-label={`${tab.badgeCount} open tasks`}>{tab.badgeCount}</span>}
        {tab.syncMeta?.sourceType === "cloud" ? <TabSyncBadge meta={tab.syncMeta} /> : tab.isTodoTab ? null : activeId === tab.id ? <span className={`canvas-tab-status-dot ${activeStatusClass}`} role="status" aria-label={activeStatusLabel} title={activeStatusLabel} /> : tab.syncMeta && <span className={`canvas-tab-status-dot ${getTabStatusClass(tab.syncMeta)}`} role="status" aria-label={describeTabSync(tab.syncMeta)} title={describeTabSync(tab.syncMeta)} />}
      </button>
      {/* The tab options dropdown. With a mouse it shares one slot with the status dot: the dot at rest, the chevron on hover or focus. */}
      {activeId === tab.id && activeMenu && (
        <span className="canvas-tab-inline-tools">
          <button type="button" className={`canvas-tab-menu-trigger${activeMenuOpen ? " is-open" : ""}`} aria-label="Canvas options" aria-haspopup="dialog" aria-expanded={activeMenuOpen} title={activeMenuOpen ? "Close tab options" : "Tab options"} onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); setActiveMenuOpen((open) => !open); }} disabled={disabled}><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></button>
        </span>
      )}
      {/* The active tab's secondary controls live in ONE container. On hover-capable devices it floats under the tab
          (see canvas-tab-stable.css), so showing it never changes the tab's width and the centred tab strip never
          shifts. On touch it is display:contents and the controls stay inline as before. */}
      {/* The Todo tab has no rename or pin of its own (the pencil would rename the canvas underneath), so it gets no floating strip. */}
      {activeId === tab.id && !tab.isTodoTab && (
        <div className="canvas-tab-actions">
          {activeStorageAction}
          {activeId === tab.id && !tab.isTodoTab && activeQuickSaveAction}
          {activeId === tab.id && !tab.isTodoTab && activeBadge && <span className="canvas-tab-inline-badge">{activeBadge}</span>}
          {activeId === tab.id && !tab.isTodoTab && activeDownloadAction}
          {activeId === tab.id && !tab.isTodoTab && activeNotionAction}
          {activeId === tab.id && activeRenameAction && <span className="canvas-tab-inline-rename">{activeRenameAction}</span>}
          {/* Pin lives on the active tab (and on tabs already pinned, to unpin) and in the right-click menu.
              Inactive tabs never render it, so hovering one to switch shows only the tab and its close button. */}
          {onTogglePin && !tab.isTodoTab && (activeId === tab.id || pinned) && !pinned && (
          <button
            type="button"
            key={pinned ? `pin-${pinPulse.count}` : "pin"}
            className={`canvas-tab-pin${pinned ? " is-pinned" : ""}${pinBlocked ? " is-blocked" : ""}${pinned && pinPulse.on ? " is-pulsing" : ""}`}
            aria-label={pinLabel}
            aria-pressed={pinned}
            aria-disabled={pinBlocked || undefined}
            title={pinLabel}
            onClick={(event) => { event.stopPropagation(); setOverflowOpen(false); requestPinToggle(tab.id); }}
            disabled={disabled}
          ><PinGlyph /></button>
        )}
        </div>
      )}
      {/* A pinned tab keeps its pin inline, outside the floating strip, so the pinned state is visible at rest. */}
      {onTogglePin && !tab.isTodoTab && (activeId === tab.id || pinned) && pinned && (
          <button
            type="button"
            key={pinned ? `pin-${pinPulse.count}` : "pin"}
            className={`canvas-tab-pin${pinned ? " is-pinned" : ""}${pinBlocked ? " is-blocked" : ""}${pinned && pinPulse.on ? " is-pulsing" : ""}`}
            aria-label={pinLabel}
            aria-pressed={pinned}
            aria-disabled={pinBlocked || undefined}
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
          {(tabs.length > 1 || collapsedPref) && (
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

  return (
    <div className={`canvas-tabs-bar${collapsed ? " is-collapsed" : ""}`} role="tablist" aria-label="Workspace tabs" ref={rootRef} onContextMenu={(event) => { if (!closedTabs.length || !onReopenClosedTab) return; event.preventDefault(); setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(true); }}>
      <div className="canvas-tabs-list">
        {visibleTabs.map(renderTab)}
        <div className="canvas-tab-controls-group">
        {hiddenCount > 0 && (
          <div className="canvas-tabs-overflow">
            <button ref={overflowTriggerRef} type="button" className={`canvas-tabs-overflow-trigger${overflowOpen ? " is-open" : ""}`} aria-haspopup="menu" aria-expanded={overflowOpen} onClick={() => setOverflowOpen((open) => !open)} aria-label={`Show ${hiddenCount} other tab${hiddenCount === 1 ? "" : "s"}${hiddenAttention === "error" ? " (a tab has an error)" : hiddenAttention === "pending" ? " (a tab has unsaved changes)" : ""}`}>+{hiddenCount}{hiddenAttention && <i className={`canvas-tabs-overflow-dot is-${hiddenAttention}`} aria-hidden="true" />}</button>
            {overflowOpen && typeof document !== "undefined" && createPortal(
              <div
                ref={overflowMenuRef}
                className="canvas-tabs-overflow-menu canvas-tabs-overflow-menu-portal"
                role="menu"
                style={overflowPosition ? { top: overflowPosition.top, left: overflowPosition.left } : { visibility: "hidden", top: 0, left: 0 }}
              >
                {hiddenTabs.map((tab) => (
                  <div className="canvas-tabs-overflow-item" role="none" key={tab.id}>
                    <button type="button" role="menuitem" className={activeId === tab.id ? "is-active" : ""} onClick={() => { onSelect?.(tab.id); setOverflowOpen(false); }}>
                      <span className="canvas-tabs-overflow-name">{tab.isTodoTab ? <TodoGlyph /> : <WorkspaceModeIcon mode={tab.type || "canvas"} className={`canvas-tab-icon canvas-tab-icon--${tab.type || "canvas"}`} />}<span className="canvas-tabs-overflow-label" title={tab.name}>{getTabDisplayName(tab.name)}</span></span>
                      {tab.syncMeta?.sourceType === "cloud" ? <TabSyncBadge meta={tab.syncMeta} /> : tab.syncMeta && !tab.isTodoTab && <span className={`canvas-tab-status-dot ${getTabStatusClass(tab.syncMeta)}`} role="status" aria-label={describeTabSync(tab.syncMeta)} title={describeTabSync(tab.syncMeta)} />}
                    </button>
                    {onClose && <button type="button" className="canvas-tab-close canvas-tabs-overflow-close" aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`} onClick={() => { setOverflowOpen(false); onClose(tab.id); }} disabled={disabled}><CloseGlyph /></button>}
                  </div>
                ))}
              </div>,
              document.body
            )}
          </div>
        )}
        {closedTabs.length > 0 && onReopenClosedTab && (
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
                      <small>{describeClosedAt(record)} · {countLiveElements(record)} {countLiveElements(record) === 1 ? "element" : "elements"}</small>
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
                <div className="canvas-tabs-create-eyebrow">NEW CANVAS</div>
                {NEW_CANVAS_OPTIONS.map((option, index) => (
                  <button key={option.mode} type="button" role="menuitem" tabIndex={index === 0 ? 0 : -1}
                    className={`canvas-tabs-create-option canvas-tabs-create-option--${option.mode}`}
                    onClick={() => { setCreateMenuOpen(false); onCreate?.({ type: option.type, mode: option.mode }); }}
                    onKeyDown={(event) => {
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
                    }}>
                    <WorkspaceModeIcon mode={option.mode === "infinity" ? "canvas" : option.mode} className="canvas-tabs-create-option-icon" />
                    <span className="canvas-tabs-create-option-copy"><strong>{option.title}</strong><small>{option.subtitle}</small></span>
                  </button>
                ))}
                <button type="button" role="menuitem" tabIndex={-1}
                  className="canvas-tabs-create-option canvas-tabs-create-option--notion"
                  onClick={() => { setCreateMenuOpen(false); onCreate?.({ type: "notion-open", mode: "markdown" }); }}
                  onKeyDown={(event) => {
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
                  }}>
                  <svg className="canvas-tabs-create-option-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
                    <path d="M8.5 16.5v-9l7 9v-9" />
                  </svg>
                  <span className="canvas-tabs-create-option-copy"><strong>Open from Notion</strong><small>Edit a Notion page here; changes sync both ways</small></span>
                </button>
              </div>
            )}
          </div>
        )}
        {tabs.length > 1 && (
          <div className="canvas-tabs-nav" role="group" aria-label="Switch between tabs">
            <button type="button" className="canvas-tabs-nav-button canvas-tabs-nav-prev" aria-label="Previous tab" title="Previous tab" onClick={() => { if (prevTabId) selectTab(prevTabId); }} disabled={disabled || !prevTabId}><NavGlyph direction={-1} /></button>
            <button type="button" className="canvas-tabs-nav-button canvas-tabs-nav-next" aria-label="Next tab" title="Next tab" onClick={() => { if (nextTabId) selectTab(nextTabId); }} disabled={disabled || !nextTabId}><NavGlyph direction={1} /></button>
          </div>
        )}
        {(tabs.length > 1 || collapsedPref) && (
          <button type="button" className={`canvas-tabs-collapse${collapsed ? " is-collapsed" : ""}`}
            aria-label={collapsed ? "Expand tab bar" : "Collapse tab bar"} aria-pressed={collapsed} title={collapsed ? "Show all tabs" : "Collapse to the active tab"}
            onClick={() => { setOverflowOpen(false); setActiveMenuOpen(false); setClosedMenuOpen(false); setCreateMenuOpen(false); dismissHoverPreview(); setCollapsed((value) => !value); }}
            disabled={disabled}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m10 4-4 4 4 4" /></svg>
          </button>
        )}
        </div>
      </div>
      {hoverPreview && typeof document !== "undefined" && (() => {
        const tab = tabs.find((item) => item.id === hoverPreview.id);
        const preview = buildTabPreview({ tab, activeId, workspaceName: previewWorkspaceName, storageLabel: previewStorageLabel });
        if (!preview) return null;
        const dark = Boolean(rootRef.current?.closest(".app")?.classList.contains("theme-dark"));
        return <TabHoverCard id="canvas-tab-hover-card" preview={preview} anchorRect={hoverPreview.rect} open={hoverPreview.open} instant={hoverPreview.instant} dark={dark} />;
      })()}
      {activeMenuOpen && activeMenu && <div className="canvas-tabs-active-menu" role="dialog" aria-label="Canvas options">{activeMenu}</div>}
      {switcher?.open && tabs.length > 1 && <TabSwitcherHud tabs={tabs} activeId={switcher.activeId} />}
    </div>
  );
}
