import { closeOnEscape as onEscape } from "../../features/hud/popoverEscape.js";
import { showSlides, useCanPresent } from "../../features/frames/presentEvent.js";
import { WorkspaceClosedIcon, WorkspaceOpenIcon } from "./WorkspaceButtonIcons.jsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../styles/native-zoom.css";
import CanvasTabs from "./CanvasTabs.jsx";
import useTitlebarLayoutSync from "./useTitlebarLayoutSync.js";
import TitleBarWorkspaceNav from "./TitleBarWorkspaceNav.jsx";
import CanvasStartDate, { VersionHistoryRow } from "./CanvasStartDate.jsx";
import CanvasTabDownload from "./CanvasTabDownload.jsx";
import NotionTabButton from "../../features/notion/NotionTabButton.jsx";
import CanvasStyleChoices from "./CanvasStyleChoices.jsx";
import ShareMenu from "./ShareMenu.jsx";
import PhoneBar, { NOTION_PUBLISH_EVENT, downloadPicture } from "./phone/PhoneBar.jsx";
import { fitToContent } from "../../features/canvas/mapRadar.js";
import SavePanel from "./SavePanel.jsx";
import AppMenu from "./AppMenu.jsx";
import { BarIcon, BarPopover } from "./barParts.jsx";
import { useOneBar } from "../../features/hud/useOneBar.js";
import HamburgerAppearanceBlock from "../../features/navigation/HamburgerAppearanceBlock.jsx";
import CanvasZoomControl from "./CanvasZoomControl.jsx";
import AuthenticationControl from "../../features/auth/AuthenticationControl.jsx";
import WorkspaceQuickPopover from "./WorkspaceQuickPopover.jsx";
import PostgresWorkspaceDashboard from "../../features/workspace/PostgresWorkspaceDashboard.jsx";
import { getCanvasBrowserTitle } from "../../features/files/documentTitle.js";
import { getCommandPaletteShortcut } from "../../features/commands/platformShortcut.js";
import { applyTitleBarColor } from "../../features/navigation/titleBarColors.js";
import { BROWSER_DRAFT_LABEL, BROWSER_FILE_LABEL, BROWSER_FILES_ICON } from "../../features/workspace/tabCloudState.js";
import { MAX_PINNED_TABS, PIN_LIMIT_MESSAGE } from "../../features/workspace/tabPinning.js";
import { getDbSyncView } from "../../features/workspace/syncView.js";
import { useSearchFiles } from "../../hooks/useSearchFiles.js";
import { useOfflineStatus } from "../../features/offline/useOfflineStatus.js";
import { workspaceNameFromDbUri } from "../../features/workspace/tabHoverPreview.js";
import { getActiveStorageMode, getCustomBackendConfig } from "../../services/storage/storageAdapter.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import { fetchCurrentUser } from "../../features/auth/authClient.js";
import { DASHBOARD_RETURN_URL, consumeDashboardDeepLink, subscribeDashboardRequests } from "../../features/workspace/dashboardOpenState.js";

const MENU_DEFINITIONS = [
  {
    label: "View",
    ids: [
      "view.zoom-in",
      "view.zoom-out",
      "view.reset-zoom",
      "view.fit-canvas",
      "view.toggle-minimap",
      "view.toggle-theme",
    ],
  },
];


const VIEW_COMMAND_ICONS = {
  "view.zoom-in": "plus",
  "view.zoom-out": "minus",
  "view.reset-zoom": "reset",
  "view.fit-canvas": "fit",
  "view.toggle-minimap": "map",
  "view.toggle-theme": "theme",
};
function ViewCommandIcon({ name }) {
  const paths = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    minus: <path d="M5 12h14" />,
    reset: <><path d="M4 11a8 8 0 1 1 2.3 5.7" /><path d="M4 4v7h7" /></>,
    fit: <><path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5" /><path d="M8 8h8v8H8z" /></>,
    map: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m9 4 0 16M15 4v16" /></>,
    theme: <><path d="M20 15.5A8 8 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z" /></>,
    grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    snap: <><path d="M5 5h5v5H5zM14 14h5v5h-5z" /><path d="M10 7h4v4M7 10v4h4" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
  };
  return <span className="desktop-app-dropdown-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.fit}</svg></span>;
}

function CanvasActionIcon({ name }) {
  const paths = {
    save: <><path d="M5 3h12l4 4v14H3V3h2Z" /><path d="M7 3v6h10V3M7 21v-7h10v7" /></>,
    browser: <path d={BROWSER_FILES_ICON} />,
    cloud: <><path d="M7 18H6a4 4 0 1 1 .8-7.9A6 6 0 0 1 18.5 9 4.5 4.5 0 0 1 18 18h-1" /><path d="m9 14 3-3 3 3M12 11v9" /></>,
    rename: <path d="m14 5 5 5M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" />,
    slides: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
    pin: <path d="M9 3h6l-.8 6.2 3.3 3.3v1.7H6.5v-1.7l3.3-3.3L9 3ZM12 14.2V21" />,
    file: <><path d="M6 2.5h8l5 5V21a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 21V2.5Z" /><path d="M14 2.5V8h5M12.5 11v6M10 14.8l2.5 2.5 2.5-2.5" /></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
    backup: <><path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 19h16" /><path d="M5 6a9 9 0 0 1 14 0" /></>,
    export: <><path d="M14 3h7v7M10 14 21 3" /><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6" /></>,
  };
  return <span className="canvas-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.save}</svg></span>;
}

function canRun(command) {
  if (!command) return false;
  try {
    return command.available?.() !== false;
  } catch {
    return false;
  }
}

function runNativeEditAction(pattern) {
  const buttons = [...document.querySelectorAll("button, [role='button']")];
  const button = buttons.find((candidate) => {
    const label = [
      candidate.getAttribute("aria-label"),
      candidate.getAttribute("title"),
      candidate.textContent,
    ].filter(Boolean).join(" ");
    return pattern.test(label) && candidate.offsetParent !== null;
  });
  if (button instanceof HTMLElement) {
    button.click();
    return true;
  }
  return false;
}

function DeveloperModeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}

function useDeveloperMode() {
  const [mode, setMode] = useState(() => getActiveStorageMode());
  // Reachability of the Custom Postgres target as seen by real requests; never assumed.
  const { health } = useStorageTarget();
  const connection = health.status === "connected" || health.status === "unavailable" || health.status === "checking" ? health.status : "unknown";
  useEffect(() => {
    const sync = () => setMode(getActiveStorageMode());
    window.addEventListener("sketchizi:storage-mode-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sketchizi:storage-mode-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const isDevCustom = mode === "custom_postgres";
  let activeLabel = "";
  if (isDevCustom) {
    const cfg = getCustomBackendConfig();
    if (cfg.url) {
      let port = ":8090";
      try { const u = new URL(cfg.url); if (u.port) port = `:${u.port}`; } catch { /* ignore */ }
      activeLabel = `Dev · Postgres ${port}`;
    } else {
      activeLabel = "Dev · Custom DB";
    }
  }

  const connectionNote = connection === "unavailable"
    ? `Cannot reach the database${health.error ? `: ${health.error}` : "."}`
    : connection === "connected" ? "Connected" : connection === "checking" ? "Checking connection…" : "Connection not checked yet";
  const title = isDevCustom
    ? `Developer Mode active (${activeLabel}) — ${connectionNote}. Click to open the Studio Inspector`
    : "Developer Mode — Studio Inspector";
  const ariaLabel = isDevCustom ? `Developer Mode active: ${activeLabel}` : "Developer Mode";
  return { isDevCustom, activeLabel, connection, title, ariaLabel };
}

/** Top bar: Developer Mode only shows here while a custom database connection is active (it carries the live status). */
function DeveloperModeTrigger({ onClick }) {
  const { isDevCustom, activeLabel, connection, title, ariaLabel } = useDeveloperMode();
  if (!isDevCustom) return null;
  return (
    <button
      type="button"
      className="desktop-app-developer-trigger is-active is-custom_postgres"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
    >
      <DeveloperModeIcon />
      <span>{activeLabel}</span>
      <span className={`desktop-app-storage-pill-dot is-${connection}`} aria-hidden="true" />
    </button>
  );
}

/** Side rail: Developer Mode is always reachable here. */
function DeveloperModeRailButton({ onClick }) {
  const { isDevCustom, title, ariaLabel } = useDeveloperMode();
  return (
    <div className="sketchizi-header-grid desktop-app-rail-tool">
      <button
        type="button"
        className={`sketchizi-header-grid-trigger desktop-app-rail-dev${isDevCustom ? " is-active" : ""}`}
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        data-tooltip={isDevCustom ? "Developer Mode (active)" : "Developer Mode"}
      >
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      </button>
    </div>
  );
}

/** "Slides" in the menu of a canvas with frames. */
function SlidesRow({ close }) {
  if (!useCanPresent()) return null;
  return (
    <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { close(); showSlides(); }} title="See the slides and change their order">
      <CanvasActionIcon name="slides" />
      <span className="canvas-tabs-active-menu-action-copy">Slides</span>
    </button>
  );
}

export default function DesktopAppHeader({
  commands,
  gridEnabled = false,
  gridStyle = "focus",
  canvasAppearance = "clean",
  onCanvasAppearanceChange,
  isPageTab = false,
  onPhoneHome, // phones: opens the first page
  onPhoneCreate,
  onToggleZen,
  onToggleGrid,
  onGridStyleChange,
  openCommandPalette,
  onOpenWorkspaceDiagram,
  onCreateWorkspaceChapter,
  isAuthenticated,
  authUser = null,
  onOpenSignIn,
  onOpenBrowserFile,
  workspaceProjects = null,
  activeCloudProjectId = "",
  activeCloudDiagramId = "",
  onBeforeOpenPanel,
  startCollaboration,
  collaborationActive,
  sessionSlotRef,
  liveSession,
  liveTabId = "",
  liveTabStatus = "",
  collaborationCreationState = "idle",
  getElementCount,
  collaborationCreationError = "",
  nativeMenuOpen = false,
  toggleNativeMenu,
  createCollaboration,
  dismissCollaborationCreationFailure,
  libraryToggle,
  moreToolsToggle,
  setThemeMode,
  themeMode,
  canvasApi,
  aiAskOpen = false,
  canEditCanvas,
  isDarkTheme,
  saveStatus = { state: "ready", lastSavedAt: null },
  currentDocumentName = "Untitled drawing",
  currentDocumentDirty = false,
  canvasTabs = [],
  activeCanvasId,
  canvasId,
  canvasStartDate,
  canvasOriginalDate,
  canvasActivityKey = "",
  canvasTitle = "",
  onCanvasStartDateChange,
  canvasDateDisabled = false,
  onSelectCanvasTab,
  onCreateCanvasTab,
  onReorderCanvasTabs,
  onTogglePinCanvasTab,
  tabSwitcher = null,
  onCloseCanvasTab,
  closedTabs = [],
  onReopenClosedTab,
  onDeleteClosedTab,
  onClearClosedTabs,
  onCloseTodoTab,
  onRenameDocument,
  currentDocumentFileBacked = false,
  onSaveNow,
  onSaveInBrowser,
  currentDocumentInBrowser = false,
  onSaveToFile,
  onSaveAs,
  onSaveToCloud,
  isCloudDocument = false,
  cloudSaveState = "inactive",
  cloudSaveRetryable = false,
  cloudSaveRetryAt = 0,
  chapterNav = null,
  onNavigateChapter,
  onDownloadRecoveryBackup,
  onDownloadCanvas,
  onOpenExportStudio,
  onOpenByodbModal,
  onToggleMinimap,
  minimapOpen = false,
  isZenMode = false,
  children,
  onToggleAiAsk,
}) {
  const paletteShortcut = useMemo(() => getCommandPaletteShortcut(), []);
  // Keep the browser-drawn part of the installed app's title bar in the same colour as ours, from first paint on.
  useEffect(() => { applyTitleBarColor(Boolean(isDarkTheme)); }, [isDarkTheme]);
  const [openMenu, setOpenMenu] = useState(null);
  const [gridPopoverOpen, setGridPopoverOpen] = useState(false);
  const gridPopoverRef = useRef(null);
  useEffect(() => {
    if (!gridPopoverOpen) return undefined;
    const closeOutside = (event) => {
      if (!gridPopoverRef.current?.contains(event.target)) setGridPopoverOpen(false);
    };
    const forgetEscape = onEscape(() => setGridPopoverOpen(false));
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      forgetEscape();
    };
  }, [gridPopoverOpen]);
  // Keep the popover mounted briefly after closing so the asymmetric exit can play.
  const [gridPopoverMounted, setGridPopoverMounted] = useState(false);
  const [gridPopoverClosing, setGridPopoverClosing] = useState(false);
  useEffect(() => {
    if (gridPopoverOpen) {
      setGridPopoverMounted(true);
      setGridPopoverClosing(false);
      return undefined;
    }
    if (!gridPopoverMounted) return undefined;
    setGridPopoverClosing(true);
    const timer = window.setTimeout(() => { setGridPopoverMounted(false); setGridPopoverClosing(false); }, 140);
    return () => window.clearTimeout(timer);
  }, [gridPopoverOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const [availableWidth, setAvailableWidth] = useState(0);
  // The legacy header rail is no longer the default top-right UI; it stays
  // hidden (but mounted) on desktop and tablet and opens from the settings popover.
  const [headerVisible, setHeaderVisible] = useState(false);
  const [headerPinned, setHeaderPinned] = useState(false);
  // Laptop/desktop: the right utility rail stays mounted and visible as a
  // compact "avatar + •••" strip, and expands on click or hover.
  const railDesktop = true;
  const oneBar = useOneBar();
  const headerRef = useRef(null);
  useTitlebarLayoutSync(headerRef);
  const headerCollapseTimerRef = useRef(null);
  const railHoverTimerRef = useRef(null);
  const railHoverOpenedRef = useRef(false);
  const railStickyRef = useRef(false);
  const clearRailHoverTimer = () => {
    if (railHoverTimerRef.current !== null) {
      window.clearTimeout(railHoverTimerRef.current);
      railHoverTimerRef.current = null;
    }
  };
  const revealPointerEnteredFromCollapsedRef = useRef(false);
  const clearHeaderCollapseTimer = () => {
    if (headerCollapseTimerRef.current !== null) {
      window.clearTimeout(headerCollapseTimerRef.current);
      headerCollapseTimerRef.current = null;
    }
  };
  // The Saved Files popover opens from the rail: while it is open the rail never auto-collapses (the pointer is
  // in the popover, outside the rail), and closing the rail closes the popover (effect below).
  const workspacePopoverOpenRef = useRef(false);
  const scheduleHeaderCollapse = (delay = 5000) => {
    clearHeaderCollapseTimer();
    headerCollapseTimerRef.current = window.setTimeout(() => {
      headerCollapseTimerRef.current = null;
      if (!headerPinned && !workspacePopoverOpenRef.current) setHeaderVisible(false);
    }, delay);
  };
  useEffect(() => () => { clearHeaderCollapseTimer(); clearRailHoverTimer(); }, []);
  useEffect(() => {
    // Once the rail is collapsed, hover/click stickiness no longer applies.
    if (!headerVisible) { railHoverOpenedRef.current = false; railStickyRef.current = false; }
  }, [headerVisible]);
  // Esc closes the open utility rail while focus is inside it (the toggle keeps focus, so a keyboard user is
  // never left with a panel they cannot dismiss). Open popovers handle their own Esc first, so skip those.
  useEffect(() => {
    if (!headerVisible || headerPinned || typeof document === "undefined") return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const header = headerRef.current;
      if (!header || !header.contains(document.activeElement)) return;
      if (header.querySelector('[aria-expanded="true"]:not(.desktop-app-rail-toggle)')) return;
      railStickyRef.current = false;
      railHoverOpenedRef.current = false;
      setHeaderVisible(false);
      header.querySelector(".desktop-app-rail-toggle")?.focus?.();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [headerVisible, headerPinned]);
  // Hover-expand is isolated to the "..." toggle. Entering the dock itself or the
  // avatar never opens the rail; once open, moving through the revealed icons keeps
  // it open and moving back onto the avatar collapses it.
  const handleToggleHoverEnter = (event) => {
    clearHeaderCollapseTimer();
    if (event.pointerType === "mouse" && railDesktop && !headerVisible && railHoverTimerRef.current === null) {
      railHoverTimerRef.current = window.setTimeout(() => {
        railHoverTimerRef.current = null;
        railHoverOpenedRef.current = true;
        setHeaderVisible(true);
      }, 120);
    }
  };
  const handleRailPointerOver = (event) => {
    if (event.target?.closest?.(".auth-control-root")) {
      clearRailHoverTimer();
      if (railDesktop && headerVisible && !headerPinned && !railStickyRef.current) {
        railHoverOpenedRef.current = false;
        scheduleHeaderCollapse(0);
      }
      return;
    }
    clearHeaderCollapseTimer();
  };
  const handleRailPointerLeave = () => {
    clearRailHoverTimer();
    if (headerPinned || railStickyRef.current || workspacePopoverOpenRef.current) return;
    scheduleHeaderCollapse(railDesktop ? 1200 : 5000);
  };
  const toggleRail = () => {
    clearHeaderCollapseTimer();
    clearRailHoverTimer();
    if (!headerVisible) { railStickyRef.current = true; setHeaderVisible(true); return; }
    // Clicking after a hover-expand keeps the rail open instead of snapping it shut.
    if (railHoverOpenedRef.current) { railHoverOpenedRef.current = false; railStickyRef.current = true; return; }
    railStickyRef.current = false;
    setHeaderPinned(false);
    setHeaderVisible(false);
  };
  const [saveDetailsOpen, setSaveDetailsOpen] = useState(false);
  const [documentNameEditing, setDocumentNameEditing] = useState(false);
  const [storageMode, setStorageMode] = useState(() => getActiveStorageMode());
  useEffect(() => {
    const syncStorageMode = () => setStorageMode(getActiveStorageMode());
    window.addEventListener("sketchizi:storage-mode-changed", syncStorageMode);
    window.addEventListener("storage", syncStorageMode);
    return () => {
      window.removeEventListener("sketchizi:storage-mode-changed", syncStorageMode);
      window.removeEventListener("storage", syncStorageMode);
    };
  }, []);
  const isCustomPostgres = storageMode === "custom_postgres";
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const [retryTick, setRetryTick] = useState(0);
  // Repository connection dot: emerald when the cloud / Postgres target is reachable or synced, amber when it is not.
  const storageTarget = useStorageTarget();
  const repoUsesRemote = isCustomPostgres || storageTarget.mode === "neon_cloud" || isCloudDocument;
  const repoConnectionTone = !repoUsesRemote
    ? null
    : (!browserOnline || storageTarget.health.status === "unavailable")
      ? "disconnected"
      : (isCloudDocument || storageTarget.health.status === "connected") ? "connected" : null;
  useEffect(() => {
    const goOnline = () => setBrowserOnline(true);
    const goOffline = () => setBrowserOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => { window.removeEventListener("online", goOnline); window.removeEventListener("offline", goOffline); };
  }, []);
  useEffect(() => {
    if (!cloudSaveRetryAt) return undefined;
    const timer = window.setInterval(() => setRetryTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [cloudSaveRetryAt]);
  const offlineStatus = useOfflineStatus();
  const dbSyncView = getDbSyncView({
    pendingChanges: offlineStatus.counts.total,
    saveState: cloudSaveState,
    online: browserOnline,
    retryable: cloudSaveRetryable,
    retryInSec: cloudSaveRetryAt ? Math.max(1, Math.ceil((cloudSaveRetryAt - Date.now()) / 1000)) : null,
    target: storageMode === "custom_postgres" ? "postgres" : "cloud",
    // retryTick only forces a re-render each second so the countdown stays current.
    _tick: retryTick,
  });
  const [isWorkspacePopoverOpen, setIsWorkspacePopoverOpen] = useState(false);
  const localFiles = useSearchFiles({ open: isWorkspacePopoverOpen, closedTabs, reopenClosedTab: onReopenClosedTab, openBrowserFile: onOpenBrowserFile });
  workspacePopoverOpenRef.current = isWorkspacePopoverOpen;
  // Closing the rail closes the Saved Files popover that was opened from it.
  useEffect(() => {
    if (!headerVisible) setIsWorkspacePopoverOpen(false);
  }, [headerVisible]);
  // When the popover closes on its own (outside click, Esc, opening a file) a rail that was only hover-opened
  // folds away again as usual.
  const prevWorkspacePopoverOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevWorkspacePopoverOpenRef.current;
    prevWorkspacePopoverOpenRef.current = isWorkspacePopoverOpen;
    if (wasOpen && !isWorkspacePopoverOpen && headerVisible && !headerPinned && !railStickyRef.current) {
      scheduleHeaderCollapse(railDesktop ? 1200 : 5000);
    }
  }, [isWorkspacePopoverOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // The full-screen Dashboard is the one place to browse Cloud / Postgres files. It is an overlay, so the
  // canvas and every open tab stay mounted. The popover's "Dashboard ↗", the startup chooser's "Open Cloud
  // File", the Cloud Files menu tile and the cloud status bar all end up here via requestOpenDashboard().
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const openDashboardOverlay = useCallback(async () => {
    // Cloud storage is account-bound: anonymous visitors get the shared sign-in dialog and return to the
    // Dashboard afterwards. Custom Postgres (dev mode) has no account, so it opens directly.
    if (!isCustomPostgres) {
      try {
        const { authenticated } = await fetchCurrentUser();
        if (!authenticated) {
          window.dispatchEvent(new CustomEvent("sketchizi:auth-required", {
            detail: {
              message: "Sign in to open your Dashboard. Your projects and diagrams are saved to your account.",
              returnTo: DASHBOARD_RETURN_URL,
            },
          }));
          return;
        }
      } catch {
        // Sign-in status is unreachable: open anyway; the Dashboard reports the connection problem itself.
      }
    }
    onBeforeOpenPanel?.();
    setIsDashboardOpen(true);
  }, [isCustomPostgres, onBeforeOpenPanel]);
  const openDashboardOverlayRef = useRef(openDashboardOverlay);
  openDashboardOverlayRef.current = openDashboardOverlay;
  useEffect(() => subscribeDashboardRequests(() => { void openDashboardOverlayRef.current(); }), []);
  // `/?dashboard=1` (OAuth return, legacy /workspace links) opens the Dashboard once on load.
  useEffect(() => { if (consumeDashboardDeepLink()) void openDashboardOverlayRef.current(); }, []);
  // The Workspace popover anchors to whichever trigger opened it (button beside the hamburger, or the rail button).
  const workspaceAnchorRef = useRef(null);
  const activeWorkspaceTab = canvasTabs.find((tab) => tab.id === activeCanvasId);
  const activeIsTodoTab = Boolean(activeWorkspaceTab?.isTodoTab);
  const activeIsSystemDesignTab = activeWorkspaceTab?.type === "system-design";
  // The Thinking Board has its own zoom pill (bottom-left), so the header's Excalidraw zoom reset would be a second, dead control.
  const activeIsThinkingTab = activeWorkspaceTab?.type === "thinking" || activeWorkspaceTab?.mode === "thinking"
    // The Markdown tab has no Excalidraw viewport either, so the canvas zoom control would be dead there too.
    || activeWorkspaceTab?.type === "markdown" || activeWorkspaceTab?.mode === "markdown"
    || activeWorkspaceTab?.type === "network" || activeWorkspaceTab?.mode === "network";
  const activeCanvasTabName = activeWorkspaceTab?.name || currentDocumentName;
  const [documentNameDraft, setDocumentNameDraft] = useState(activeCanvasTabName);
  const cancelDocumentRenameRef = useRef(false);
  const documentNameInputRef = useRef(null);
  const openHistoryRef = useRef(null);
  useEffect(() => {
    if (!documentNameEditing) return undefined;
    // The menu or tab that started the rename can still take the focus back: keep trying for a moment until the field
    // really has it, or typing goes nowhere.
    let frame = 0;
    const giveUpAt = performance.now() + 600;
    const focusName = () => {
      const input = documentNameInputRef.current;
      if (!input) return;
      input.focus({ preventScroll: true });
      if (document.activeElement === input) { input.select(); return; }
      if (performance.now() < giveUpAt) frame = window.requestAnimationFrame(focusName);
    };
    focusName();
    return () => window.cancelAnimationFrame(frame);
  }, [documentNameEditing]);

  useEffect(() => {
    if (!aiAskOpen) return;
    // AI Ask is an independent right-side drawer. Opening it must not
    // implicitly dismiss the left-side hamburger/navigation menu.
    setGridPopoverOpen(false);
    setSaveDetailsOpen(false);
  }, [aiAskOpen]);

  useEffect(() => {
    document.title = getCanvasBrowserTitle(activeCanvasTabName);
    setSaveDetailsOpen(false);
  }, [activeCanvasTabName]);

  useEffect(() => {
    if (!documentNameEditing) setDocumentNameDraft(activeCanvasTabName);
  }, [activeCanvasTabName, documentNameEditing]);

  useEffect(() => {
    setSaveDetailsOpen(false);
    setDocumentNameEditing(false);
  }, [activeCanvasId]);
  const nativeMenuOpenLatestRef = useRef(nativeMenuOpen);
  const menuWasOpenOnPointerDownRef = useRef(null);
  nativeMenuOpenLatestRef.current = nativeMenuOpen;

  useEffect(() => {
    // The canvas-first header is for desktop and tablet layouts. Phone
    // controls retain their existing layout and interaction model.
    if (typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        !window.matchMedia("(min-width: 521px)").matches) {
      return undefined;
    }

    const collapseOnCanvasInteraction = (event) => {
      if (headerPinned || !(event.target instanceof Element)) return;
      if (event.target.closest(".desktop-canvas-region")) {
        setHeaderVisible(false);
      }
    };

    // Each floating control has its own reveal zone on desktop:
    // title group = immediately to the right of the top-left menu, account = top right,
    // control rail = right edge. Tablet retains the previous top-edge reveal.
    // Canvas wheel gestures remain dedicated to zooming and navigation.
    const revealFromEdge = (event) => {
      // The rail opens only from the settings popover (or Ctrl+Shift+H).
      void event;
    };

    const toggleHeaderShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey ||
          event.key.toLowerCase() !== "h") return;

      const target = event.target;
      if (target instanceof Element && target.closest(
        "input, textarea, select, [contenteditable='true'], .monaco-editor, .cm-editor"
      )) return;

      event.preventDefault();
      event.stopPropagation();
      setHeaderVisible((visible) => !visible);
    };

    document.addEventListener("pointerdown", collapseOnCanvasInteraction, true);
    document.addEventListener("pointermove", revealFromEdge, { passive: true });
    document.addEventListener("keydown", toggleHeaderShortcut, true);

    return () => {
      document.removeEventListener("pointerdown", collapseOnCanvasInteraction, true);
      document.removeEventListener("pointermove", revealFromEdge, { passive: true });
      document.removeEventListener("keydown", toggleHeaderShortcut, true);
    };
  }, [headerPinned]);

  useEffect(() => {
    const header = headerRef.current;
    const container = header?.parentElement;
    if (!container || typeof ResizeObserver === "undefined") return undefined;

    // Observe the containing layout, not the header's own intrinsic width.
    // A flex header can overflow while reporting its oversized content width,
    // preventing the compact state from ever activating.
    const updateWidth = () => {
      // A parent can report a width larger than the visible app viewport when
      // a descendant has a legacy min-width. Clamp to the visible layout width
      // so split-window layouts still activate the constrained header.
      const containerWidth = container.getBoundingClientRect().width;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const width = Math.round(Math.min(containerWidth, viewportWidth));
      setAvailableWidth((current) => current === width ? current : width);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    window.addEventListener("resize", updateWidth);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateWidth);
    };
  }, []);

  useEffect(() => {
    // Window capture runs before document-level outside-click handlers inside
    // Excalidraw, preserving the menu's state from before the user's click.
    const captureMenuState = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(".desktop-app-menu-trigger")) {
        menuWasOpenOnPointerDownRef.current = nativeMenuOpenLatestRef.current;
      } else {
        menuWasOpenOnPointerDownRef.current = null;
      }
    };
    window.addEventListener("pointerdown", captureMenuState, true);
    return () => window.removeEventListener("pointerdown", captureMenuState, true);
  }, []);

  useEffect(() => {
    const onCommandSearchShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.key.toLowerCase() !== "p") return;
      event.preventDefault();
      event.stopPropagation();
      setOpenMenu(null);
      openCommandPalette?.();
    };
    document.addEventListener("keydown", onCommandSearchShortcut, true);
    return () => document.removeEventListener("keydown", onCommandSearchShortcut, true);
  }, [openCommandPalette]);

  useEffect(() => {
    if (!openMenu) return undefined;
    const close = (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest(".desktop-app-nav")) return;
      setOpenMenu(null);
    };
    const forgetEscape = onEscape(() => setOpenMenu(null));
    document.addEventListener("pointerdown", close, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      forgetEscape();
    };
  }, [openMenu]);

  useEffect(() => {
    if (!saveDetailsOpen) return undefined;
    const close = (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest(".desktop-app-save-status-wrap")) return;
      setSaveDetailsOpen(false);
    };
    const forgetEscape = onEscape(() => setSaveDetailsOpen(false));
    document.addEventListener("pointerdown", close, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      forgetEscape();
    };
  }, [saveDetailsOpen]);

  const commandMap = useMemo(() => new Map(commands.map((command) => [command.id, command])), [commands]);

  const commitDocumentRename = async () => {
    if (cancelDocumentRenameRef.current) {
      cancelDocumentRenameRef.current = false;
      setDocumentNameDraft(activeCanvasTabName);
      return;
    }
    const nextName = documentNameDraft.trim();
    setDocumentNameEditing(false);
    if (!nextName || nextName === activeCanvasTabName) {
      setDocumentNameDraft(activeCanvasTabName);
      return;
    }
    try {
      await onRenameDocument?.(nextName);
    } catch {
      setDocumentNameDraft(activeCanvasTabName);
    }
  };

  const executeCommand = (command) => {
    if (!canRun(command)) return;
    setOpenMenu(null);
    command.execute?.();
  };

  const saveState = saveStatus?.state || "ready";
  const saveStateLabels = {
    restoring: "Restoring…",
    ready: "Autosave ready",
    pending: "Unsaved changes",
    saving: "Saving…",
    saved: "Autosaved in this browser",
    error: "Save issue",
  };
  const saveStateLabel = saveStateLabels[saveState] || "Local save status";
  const cloudStatusLabels = {
    loading: "Loading from Saved Files",
    pending: "Cloud changes pending",
    saving: "Saving to Saved Files",
    saved: "Saved to Saved Files",
    error: "Cloud save failed",
    conflict: "Cloud save conflict",
  };
  const localRecoveryHint = isCloudDocument || currentDocumentFileBacked || currentDocumentInBrowser ? undefined
    : "Sketchizi autosaves this canvas in this browser on this device. Local autosave is not a cloud backup, and not a saved file: save to a file or the cloud for a permanent copy. Closed tabs stay under Recently closed.";
  const documentStatusLabel = isCloudDocument
    ? (cloudStatusLabels[cloudSaveState] || "Saved Files")
    : currentDocumentFileBacked
      ? (currentDocumentDirty ? "Changes not saved to file" : "Saved to disk")
      : currentDocumentInBrowser ? BROWSER_FILE_LABEL : BROWSER_DRAFT_LABEL;
  const lastSavedLabel = saveStatus?.lastSavedAt
    ? new Date(saveStatus.lastSavedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "No successful local save yet";

  const startDocumentRename = (name) => {
    cancelDocumentRenameRef.current = false;
    setDocumentNameDraft(name);
    setDocumentNameEditing(true);
  };
  const activeTabRenameField = documentNameEditing ? (
    <input ref={documentNameInputRef} className="desktop-app-document-identity-name-input canvas-tab-rename-input" aria-label="Canvas name" maxLength={120} value={documentNameDraft} onChange={(event) => setDocumentNameDraft(event.target.value)} onBlur={commitDocumentRename} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      else if (event.key === "Escape") { event.preventDefault(); cancelDocumentRenameRef.current = true; setDocumentNameDraft(activeCanvasTabName); setDocumentNameEditing(false); }
    }} />
  ) : null;

  // A cloud or disk file stays where it is, so this browser gets a copy of it.
  const browserCopy = !currentDocumentInBrowser && (isCloudDocument || currentDocumentFileBacked);

  // The menu's cloud row: saves, retries, or opens the conflict choice, and says which when it is not simply saved.
  const cloudNeedsChoice = isCloudDocument && dbSyncView.action === "resolve";
  const cloudRow = {
    label: cloudNeedsChoice ? "Resolve conflict…" : isCustomPostgres ? "Save to Postgres" : "Save to cloud",
    title: isCloudDocument ? dbSyncView.title : isCustomPostgres ? "Persist & auto-sync to your Postgres container" : "Sync with your Saved Files",
    disabled: isCloudDocument ? dbSyncView.disabled : cloudSaveState === "loading" || cloudSaveState === "saving",
    state: !isCloudDocument || dbSyncView.key === "idle" || cloudNeedsChoice ? "" : dbSyncView.key === "saved" ? "Saved" : dbSyncView.label,
    run: () => {
      if (cloudNeedsChoice) window.dispatchEvent(new CustomEvent("sketchizi:show-cloud-conflict"));
      else onSaveToCloud?.();
    },
  };
  const historyProps = !activeIsTodoTab && canvasId ? { activityKey: canvasActivityKey || canvasId } : null;

  const collaborationStatusNote = (
    <>
      {collaborationCreationState === "creating" && (
        <div className="collaboration-header-status creating" role="status" aria-live="polite">
          <span className="collaboration-header-spinner" aria-hidden="true" />
          <span>Creating collaboration…</span>
        </div>
      )}
      {collaborationCreationState === "failed" && (
        <div className="collaboration-header-status failed" role="alert" aria-live="assertive">
          <div className="collaboration-header-status-copy">
            <strong>Collaboration failed</strong>
            <span title={collaborationCreationError || "Collaboration connection failed."}>{collaborationCreationError || "Couldn't create the collaboration. Check the collaboration server."}</span>
          </div>
          <button type="button" onClick={createCollaboration}>Try again</button>
          <button type="button" className="secondary" onClick={dismissCollaborationCreationFailure} aria-label="Dismiss collaboration failure">×</button>
        </div>
      )}
    </>
  );

  // What the bar says about saving, with its tone: "ok", "wait" (kept, but not where it belongs yet), "bad". Pressing it opens where it is kept.
  const offline = offlineStatus.online === false;
  const saveNote = isCloudDocument && cloudSaveState === "conflict" ? ["Resolve conflict", "bad"]
    : offline && saveState !== "error" ? [isCloudDocument ? "Offline, saved here" : "Offline, still saved", "wait"]
      : isCloudDocument ? { loading: ["Loading…", ""], pending: ["Saving…", ""], saving: ["Saving…", ""], saved: ["Saved to cloud", "ok"], error: ["Cloud save failed", "bad"] }[cloudSaveState] || ["Cloud file", ""]
        : saveState === "error" ? ["Save issue", "bad"]
          : currentDocumentFileBacked ? (currentDocumentDirty ? ["File not saved", "wait"] : ["Saved to file", "ok"])
            : currentDocumentInBrowser || activeIsTodoTab ? ["Saved in this browser", "ok"]
              : activeWorkspaceTab?.type === "canvas" && getElementCount?.() === 0 ? ["Nothing to save yet", ""] : ["Draft in this browser", "ok"];
  const saveSentence = isCloudDocument ? `${documentStatusLabel}. ${cloudNeedsChoice ? "It was changed somewhere else too." : "Open it on any device."}`
    : currentDocumentFileBacked ? (currentDocumentDirty ? "The file on this computer is older than what you see." : "The file on this computer is up to date.")
      : currentDocumentInBrowser || activeIsTodoTab ? "Every change is kept in this browser."
        : "Every change is kept in this browser as a draft. Save it to find it under Files.";
  // On a cloud file a refused save asks what to do before anything else.
  const savePlaces = [
    !activeIsTodoTab && { id: "browser", icon: "browser", label: browserCopy ? "This browser, as a copy" : "This browser", note: currentDocumentInBrowser ? "It is under Files, This browser" : "Stays after you close the tab",
      name: browserCopy ? "Save a copy in browser" : "Save in browser", state: saveState === "error" ? "Issue" : currentDocumentInBrowser ? "Saved" : "", bad: saveState === "error", run: () => { onSaveNow?.(); onSaveInBrowser?.(); } },
    { id: "cloud", icon: "cloud", label: cloudNeedsChoice ? "Resolve conflict…" : isCustomPostgres ? "Your database" : "Sketchizi cloud", note: "Open it on any device",
      name: cloudNeedsChoice ? "Resolve cloud conflict" : isCustomPostgres ? "Save to Custom Postgres" : "Save to Saved Files", state: cloudRow.state, bad: dbSyncView.tone === "error", disabled: cloudRow.disabled, run: cloudRow.run },
    { id: "file", icon: "files", label: oneBar ? "This computer" : "This phone", note: currentDocumentFileBacked ? "Update the file it came from" : "A file you can open again", name: currentDocumentFileBacked ? "Save" : "Save to file…", state: currentDocumentFileBacked && !currentDocumentDirty ? "Saved" : "", run: () => { if (currentDocumentFileBacked) onSaveToFile?.(); else onSaveAs?.(); } },
    currentDocumentFileBacked && { id: "file-as", icon: "files", label: "Another file", note: "A separate copy", name: "Save As", run: () => onSaveAs?.() },
  ].filter(Boolean);
  const pinnedCount = canvasTabs.filter((tab) => tab.pinned && !tab.isTodoTab).length;
  const savePin = activeIsTodoTab || !onTogglePinCanvasTab ? null : {
    pinned: Boolean(activeWorkspaceTab?.pinned), blocked: !activeWorkspaceTab?.pinned && pinnedCount >= MAX_PINNED_TABS, limit: `${MAX_PINNED_TABS} of ${MAX_PINNED_TABS}`, message: PIN_LIMIT_MESSAGE, toggle: () => onTogglePinCanvasTab(activeCanvasId),
  };
  const canShowSlides = useCanPresent();
  const runCommand = (id) => { const command = commandMap.get(id); return canRun(command) ? () => command.execute?.() : null; };

  const closeTab = (tab) => { if (tab?.isTodoTab) onCloseTodoTab?.(tab.canvasId); else if (tab) onCloseCanvasTab?.(tab.id); };
  const panels = <>
      <HamburgerAppearanceBlock setThemeMode={setThemeMode} themeMode={themeMode} isDarkTheme={isDarkTheme} canvasAppearance={canvasAppearance} onCanvasAppearanceChange={onCanvasAppearanceChange} api={canvasApi} canEdit={canEditCanvas} isPage={isPageTab} />
      <WorkspaceQuickPopover
        open={isWorkspacePopoverOpen}
        anchorRef={workspaceAnchorRef}
        isDark={Boolean(isDarkTheme)}
        activeProjectId={activeCloudProjectId}
        activeDiagramId={activeCloudDiagramId}
        onClose={() => setIsWorkspacePopoverOpen(false)}
        onOpenDiagram={onOpenWorkspaceDiagram}
        onCreateChapter={onCreateWorkspaceChapter}
        onOpenDashboard={() => { void openDashboardOverlay(); }}
        isAuthenticated={isAuthenticated}
        authUser={authUser}
        onOpenSignIn={onOpenSignIn}
        localFiles={localFiles}
        onOpenLocal={() => onCreateCanvasTab?.({ type: "open-local" })}
        onOpenNotion={() => onCreateCanvasTab?.({ type: "notion-open" })}
        onManageBrowserFiles={() => onCreateCanvasTab?.({ type: "open-browser" })}
        onDeleteDraft={onDeleteClosedTab} onDeleteAllDrafts={onClearClosedTabs}
        workspaceProjects={workspaceProjects}
      />
      <PostgresWorkspaceDashboard
        open={isDashboardOpen}
        onClose={() => setIsDashboardOpen(false)}
        onOpenChapter={onOpenWorkspaceDiagram}
        activeProjectId={activeCloudProjectId}
        activeChapterId={activeCloudDiagramId}
        isDark={Boolean(isDarkTheme)}
      />
  </>;

  if (!oneBar) {
    const drawing = canvasApi && !isPageTab;
    return <>
      <PhoneBar key={activeCanvasId} name={activeCanvasTabName} note={saveNote} tabs={canvasTabs} activeId={activeCanvasId} onSelect={onSelectCanvasTab} onCloseTab={closeTab}
        onHome={() => onPhoneHome?.("home")} onChoose={onPhoneCreate} onBeforeOpen={onBeforeOpenPanel} aiOpen={aiAskOpen} onAi={() => { onBeforeOpenPanel?.(); onToggleAiAsk?.(); }}
        details={{ status: saveSentence, places: savePlaces, onRename: activeIsTodoTab ? null : (next) => onRenameDocument?.(next), pin: savePin,
          onHistory: historyProps ? () => openHistoryRef.current?.() : null, onSlides: canShowSlides && !activeIsTodoTab ? showSlides : null, onBackup: onDownloadRecoveryBackup }}
        share={{ session: collaborationActive ? liveSession : null, starting: collaborationCreationState === "creating", signedOut: isAuthenticated === false, onStart: startCollaboration,
          onExport: activeIsTodoTab ? null : onOpenExportStudio, onPicture: () => downloadPicture(canvasApi, activeCanvasTabName, () => onOpenExportStudio?.()),
          onNotion: () => window.dispatchEvent(new CustomEvent(NOTION_PUBLISH_EVENT)), onFile: onDownloadCanvas }}
        more={{ canvas: drawing ? { gridEnabled, gridStyle, onGridStyleChange, onToggleGrid } : null, map: drawing && onToggleMinimap ? { on: minimapOpen, toggle: onToggleMinimap } : null, onFocus: onToggleZen,
          onFit: drawing ? () => fitToContent(canvasApi) : null, run: runCommand, onDev: () => onOpenByodbModal?.(), devOn: isCustomPostgres, clearApi: canEditCanvas && drawing ? canvasApi : null }} />
      <div className="ph-hidden-account"><AuthenticationControl getElementCount={getElementCount} /></div>
      <div className="desktop-app-top-controls ph-under-bar">
        <div className="session-slot" ref={sessionSlotRef} />
        <DeveloperModeTrigger onClick={() => { onBeforeOpenPanel?.(); onOpenByodbModal?.(); }} />
        {collaborationCreationState !== "idle" && <div className="ob-collab-note">{collaborationStatusNote}</div>}
        {historyProps && <CanvasStartDate variant="tab" openerRef={openHistoryRef} key={historyProps.activityKey} canvasId={canvasId} chapterKey={canvasActivityKey} title={canvasTitle} value={canvasStartDate} originalValue={canvasOriginalDate} onChange={onCanvasStartDateChange} disabled={canvasDateDisabled} api={canvasApi} />}
        {panels}
        {children ? <div className="desktop-app-global-ai-control">{children}</div> : null}
      </div>
    </>;
  }

  return (
    <>
      {oneBar ? (
        <AppMenu onOpen={() => { setOpenMenu(null); setIsWorkspacePopoverOpen(false); onBeforeOpenPanel?.(); }} run={runCommand} onOpenDev={onOpenByodbModal} devOn={isCustomPostgres} clearApi={canEditCanvas && !isPageTab ? canvasApi : null} />
      ) : (<button
        type="button"
        className={nativeMenuOpen ? "desktop-app-menu-trigger desktop-app-menu-trigger-floating active" : "desktop-app-menu-trigger desktop-app-menu-trigger-floating"}
        data-hamburger-trigger
        onClick={() => {
          const wasOpen = menuWasOpenOnPointerDownRef.current;
          menuWasOpenOnPointerDownRef.current = null;
          toggleNativeMenu?.(typeof wasOpen === "boolean" ? wasOpen : nativeMenuOpenLatestRef.current);
        }}
        aria-label={nativeMenuOpen ? "Close application menu" : "Open application menu"}
        aria-expanded={nativeMenuOpen}
        title={nativeMenuOpen ? "Close application menu" : "Open application menu"}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>)}
      {/* Saved Files / Postgres files: sits beside the hamburger, in the browser and in the installed app's title bar. */}
      <button
        type="button"
        className={`desktop-app-workspace-trigger${isCustomPostgres ? " is-db-files" : ""}${isCloudDocument ? " is-synced" : ""}${isWorkspacePopoverOpen ? " is-open" : ""}`}
        onClick={(event) => { workspaceAnchorRef.current = event.currentTarget; setOpenMenu(null); onBeforeOpenPanel?.(); setIsWorkspacePopoverOpen((open) => !open); }}
        hidden={isDashboardOpen}
        style={isDashboardOpen ? { display: "none" } : undefined}
        aria-label={isCustomPostgres ? "Open Postgres DB Files" : "Open Saved Files"}
        aria-haspopup="dialog"
        aria-expanded={isWorkspacePopoverOpen}
        title={isCustomPostgres ? "Open boards stored in Custom Postgres" : isCloudDocument ? "Saved Files (Synced)" : "Saved Files"}
      >
        {oneBar ? <><BarIcon name="files" /><span className="ob-label">Files</span></> : isWorkspacePopoverOpen ? <WorkspaceOpenIcon /> : <WorkspaceClosedIcon />}
        {repoConnectionTone && (
          <span className={`desktop-app-workspace-trigger-dot is-${repoConnectionTone}`} aria-hidden="true" />
        )}
      </button>
      <TitleBarWorkspaceNav
        tabs={canvasTabs}
        activeId={activeCanvasId}
        onSelect={onSelectCanvasTab}
        onClose={(tabId) => {
          const closingTab = canvasTabs.find((tab) => tab.id === tabId);
          closeTab(closingTab);
        }}
        closedTabs={closedTabs}
        onReopenClosedTab={onReopenClosedTab}
      />
      <header
        id="desktop-app-header"
        ref={headerRef}
        className={`desktop-app-header desktop-app-header-right-rail${availableWidth > 0 && availableWidth < 1120 ? " is-compact" : ""}${availableWidth > 0 && availableWidth < 900 ? " is-constrained" : ""}${headerVisible ? "" : " is-hidden"}${!headerVisible && railDesktop ? " is-rail-collapsed" : ""}${headerPinned ? " is-pinned" : ""}`}
        aria-hidden={!headerVisible && !railDesktop}
        data-pinned={headerPinned}
        onPointerOver={handleRailPointerOver}
        onPointerLeave={handleRailPointerLeave}
      >
      <AuthenticationControl getElementCount={getElementCount} />
      {!oneBar && <>
      <button
        type="button"
        className={`desktop-app-rail-toggle desktop-app-header-reveal-handle${headerVisible ? " is-expanded" : ""}`}
        onPointerEnter={handleToggleHoverEnter}
        onClick={toggleRail}
        aria-controls="desktop-app-header"
        aria-expanded={headerVisible}
        aria-label={headerVisible ? "Collapse utility rail" : "Expand utility rail"}
        title={headerVisible ? "Collapse utility rail" : "Expand utility rail"}
      >
        {/* Stacked down-chevrons: reads as "more drops down from here"; flips up while the rail is open. */}
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 5 6 5 6-5" opacity=".45" />
          <path d="m6 10 6 5 6-5" opacity=".7" />
          <path d="m6 15 6 5 6-5" />
        </svg>
      </button>
      <span className="desktop-app-rail-divider" aria-hidden="true" />
      <div className="desktop-app-header-island desktop-app-header-island-left">
      {libraryToggle}

      <nav className="desktop-app-nav" aria-label="Sketchizi application menu">
        {MENU_DEFINITIONS.map((menu) => {
          const commandsForMenu = (menu.ids || []).map((id) => commandMap.get(id)).filter(canRun);
          const hasItems = commandsForMenu.length > 0 || Boolean(menu.nativeActions?.length);
          if (!hasItems) return null;

          return (
            <div className="desktop-app-nav-item" key={menu.label}>
              <button
                type="button"
                className={openMenu === menu.label ? "desktop-app-nav-button desktop-app-nav-button-icon-only active" : "desktop-app-nav-button desktop-app-nav-button-icon-only"}
                aria-label={`${menu.label} options`}
                title={`${menu.label} options`}
                aria-haspopup="menu"
                aria-expanded={openMenu === menu.label}
                onClick={() => {
                  if (openMenu === menu.label) {
                    setOpenMenu(null);
                    return;
                  }
                  onBeforeOpenPanel?.();
                  setOpenMenu(menu.label);
                }}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {openMenu === menu.label ? (
                    <>
                      <path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12Z" />
                      <circle cx="12" cy="12" r="2.8" />
                    </>
                  ) : (
                    <>
                      <path d="M3.5 13.5c2.2 3.1 5.1 4.7 8.5 4.7s6.3-1.6 8.5-4.7" strokeWidth="2.4" />
                      <path d="m6.5 16.5-1.2 2M12 18.2v2M17.5 16.5l1.2 2" strokeWidth="1.9" />
                      <path d="M16.5 3.5h4l-4 4h4" strokeWidth="1.8" />
                    </>
                  )}
                </svg>
              </button>

              {openMenu === menu.label && (
                <div className="desktop-app-dropdown" role="menu" aria-label={`${menu.label} menu`}>
                  {menu.nativeActions?.map((action) => (
                    <button
                      type="button"
                      role="menuitem"
                      key={action.label}
                      onClick={() => {
                        runNativeEditAction(action.keys);
                        setOpenMenu(null);
                      }}
                    >
                      <span>{action.label}</span>
                    </button>
                  ))}
                  {menu.label === "View" && (
                    <button
                      type="button"
                      role="menuitem"
                      className="desktop-app-command-search-menuitem"
                      onClick={() => {
                        setOpenMenu(null);
                        openCommandPalette?.();
                      }}
                    >
                      <ViewCommandIcon name="search" />
                      <span className="desktop-app-dropdown-label">Search Commands</span>
                      <kbd>{paletteShortcut.secondaryLabel}</kbd>
                    </button>
                  )}
                  {menu.label === "View" && (
                    <button
                      type="button"
                      role="menuitem"
                      className="desktop-app-dropdown-command"
                      onClick={() => {
                        setOpenMenu(null);
                        window.location.assign("/resources/");
                      }}
                    >
                      <ViewCommandIcon name="search" />
                      <span className="desktop-app-dropdown-label">Guides &amp; Resources</span>
                    </button>
                  )}
                  {commandsForMenu.map((command) => (
                    <button
                      type="button"
                      role="menuitem"
                      key={command.id}
                      className="desktop-app-dropdown-command"
                      onClick={() => executeCommand(command)}
                    >
                      <ViewCommandIcon name={VIEW_COMMAND_ICONS[command.id] || "fit"} />
                      <span className="desktop-app-dropdown-label">{command.label}</span>
                      {command.shortcut && <kbd>{command.shortcut}</kbd>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <button
        type="button"
        className={`desktop-app-header-visibility-button desktop-app-header-pin-button${headerPinned ? " is-active" : ""}`}
        onClick={() => {
          clearHeaderCollapseTimer();
          setHeaderPinned((pinned) => !pinned);
          setHeaderVisible(true);
        }}
        aria-label={headerPinned ? "Unpin application header" : "Pin application header"}
        aria-pressed={headerPinned}
        data-pin-state={headerPinned ? "pinned" : "auto-hide"}
        title={headerPinned
          ? "Pinned — header stays expanded"
          : "Unpinned — header auto-hides after 5 seconds"}
      >
        <svg
          className="desktop-app-header-pin-glyph"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 4h8l-1 6 3 3v2H6v-2l3-3-1-6Z" />
          <path d="M12 15v6" />
        </svg>
      </button>

      </div>
      <div className="desktop-app-header-island desktop-app-header-island-center" role="group" aria-label="Current workspace">
      </div>
      <div className="desktop-app-header-island desktop-app-header-island-right">
      {collaborationStatusNote}

      {!collaborationActive && (
        <button
          type="button"
          className="desktop-app-start-collaboration-button"
          onClick={() => { setOpenMenu(null); startCollaboration?.(); }}
          disabled={collaborationCreationState === "creating"}
          aria-label={collaborationCreationState === "creating" ? "Creating collaboration" : "Collab"}
          title={collaborationCreationState === "creating" ? "Creating collaboration" : "Collab"}
        >
          <svg className="desktop-app-start-collaboration-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span className="desktop-app-start-collaboration-label">{collaborationCreationState === "creating" ? "Creating…" : "Collab"}</span>
        </button>
      )}

      <div className="sketchizi-header-grid desktop-app-rail-tool">
        {/* Saved Files / Postgres files, in the rail (icon only). Ctrl/Cmd+K still opens the command palette. */}
        <button
          type="button"
          className={`sketchizi-header-grid-trigger desktop-app-rail-workspace desktop-app-workspace-button is-icon-only${isCustomPostgres ? " is-db-files" : ""}${isCloudDocument ? " is-synced" : ""}${isWorkspacePopoverOpen ? " is-open" : ""}`}
          onClick={(event) => { workspaceAnchorRef.current = event.currentTarget; setOpenMenu(null); onBeforeOpenPanel?.(); setIsWorkspacePopoverOpen((open) => !open); }}
          hidden={isDashboardOpen}
          style={isDashboardOpen ? { display: "none" } : undefined}
          aria-label={isCustomPostgres ? "Open Postgres DB Files" : "Open Saved Files"}
          aria-haspopup="dialog"
          aria-expanded={isWorkspacePopoverOpen}
          title={isCustomPostgres ? "Open boards stored in Custom Postgres" : isCloudDocument ? "Saved Files (Synced)" : "Saved Files"}
          data-tooltip={isCustomPostgres ? "Postgres DB Files" : "Saved Files"}
        >
          {isWorkspacePopoverOpen ? <WorkspaceOpenIcon /> : <WorkspaceClosedIcon />}
          {repoConnectionTone && (
            <span
              className={`desktop-app-workspace-button-dot is-${repoConnectionTone}`}
              data-connection={repoConnectionTone}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      <span className="desktop-app-header-action-divider" aria-hidden="true" />

      <DeveloperModeRailButton onClick={() => { setOpenMenu(null); onBeforeOpenPanel?.(); onOpenByodbModal?.(); }} />

      <div className="sketchizi-header-grid" ref={gridPopoverRef}>
        <button type="button" className={gridEnabled ? "sketchizi-header-grid-trigger is-active" : "sketchizi-header-grid-trigger"}
          aria-label="Canvas style" title="Canvas style" aria-haspopup="dialog" aria-expanded={gridPopoverOpen}
          onClick={() => {
            setOpenMenu(null);
            if (!gridPopoverOpen) onBeforeOpenPanel?.();
            setGridPopoverOpen(!gridPopoverOpen);
          }}>
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>
          </svg>
        </button>
        {gridPopoverMounted && (
          <section className="sketchizi-header-grid-popover csp" data-state={gridPopoverClosing ? "closing" : "open"} role="dialog" aria-label="Canvas style">
            <CanvasStyleChoices canvasApi={canvasApi} gridEnabled={gridEnabled} gridStyle={gridStyle} onGridStyleChange={onGridStyleChange} onToggleGrid={onToggleGrid} />
          </section>
        )}
      </div>


      <div className="desktop-app-header-spacer" />

      <div className="desktop-app-header-actions">
        
        {moreToolsToggle}
        <button
          type="button"
          className="desktop-app-header-icon-button desktop-app-search-button"
          onClick={() => { setOpenMenu(null); openCommandPalette?.(); }}
          aria-label="Search commands"
          title={`Search commands (${paletteShortcut.label} or ${paletteShortcut.secondaryLabel})`}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10.8" cy="10.8" r="6.3" />
            <path d="m16 16 4.2 4.2" />
          </svg>
          <span className="desktop-app-search-label">Search…</span>
          <kbd className="desktop-app-search-shortcut">{paletteShortcut.label}</kbd>
        </button>

      </div>


    </div>
      </>}
    </header>
      <div
        className={`desktop-app-document-identity desktop-app-document-title-float desktop-app-canvas-tabs-topbar${currentDocumentDirty ? " is-dirty" : ""}`}
        aria-label="Canvas tabs"
      >
        <CanvasTabs
          aiPanelOpen={aiAskOpen}
          tabs={canvasTabs}
          activeId={activeCanvasId}
          liveTabId={liveTabId}
          liveTabStatus={liveTabStatus}
          onSelect={onSelectCanvasTab}
          onCreate={onCreateCanvasTab}
          closedTabs={closedTabs}
          onReopenClosedTab={onReopenClosedTab}
          onDeleteClosedTab={onDeleteClosedTab}
          onClearClosedTabs={onClearClosedTabs}
          onReorder={onReorderCanvasTabs}
          onTogglePin={onTogglePinCanvasTab}
          switcher={tabSwitcher}
          onClose={(tabId) => {
            const closingTab = canvasTabs.find((tab) => tab.id === tabId);
            closeTab(closingTab);
          }}
          onRename={(tabId) => {
            const renamedTab = canvasTabs.find((tab) => tab.id === tabId);
            startDocumentRename(renamedTab?.name || activeCanvasTabName);
          }}
          activeStatusClass={`is-${isCloudDocument ? cloudSaveState : currentDocumentFileBacked ? (currentDocumentDirty ? (saveState === "error" ? "error" : "pending") : "saved") : saveState === "error" ? "error" : currentDocumentInBrowser ? "saved" : "draft"}`}
          activeStatusLabel={documentStatusLabel}
          previewWorkspaceName={workspaceNameFromDbUri(getCustomBackendConfig().dbUri)}
          previewStorageLabel={isCustomPostgres ? "Postgres" : "Cloud"}
          activeRenameField={activeTabRenameField}
          activeMenu={oneBar ? null : ({ close, pin }) => (
            <div className="canvas-tabs-active-menu-content">
              <div className="canvas-tabs-active-menu-heading" title={localRecoveryHint}>
                <strong>{activeCanvasTabName}</strong>
                <span className="canvas-tabs-active-menu-status">
                  {isCloudDocument && <span className={`canvas-tab-status-dot is-${cloudSaveState}`} aria-hidden="true" />}
                  {!isCloudDocument && !currentDocumentFileBacked && ["pending", "saving", "saved", "error"].includes(saveState) && (
                    <span className={`desktop-app-document-identity-dirty-dot is-${saveState === "saved" ? (currentDocumentInBrowser ? "saved" : "draft") : saveState}`} aria-hidden="true" />
                  )}
                  <span className="canvas-tabs-active-menu-status-detail">{isCloudDocument
                    ? (cloudStatusLabels[cloudSaveState] || "Saved Files")
                    : currentDocumentFileBacked ? (currentDocumentDirty ? "Unsaved file changes" : "Saved to disk")
                      : currentDocumentInBrowser && ["saved", "ready"].includes(saveState) ? BROWSER_FILE_LABEL
                      : saveState === "saved" ? "Autosaved in this browser only" : `Browser draft · ${saveStateLabel}`}</span>
                </span>
              </div>

              {/* One line per action; what each one does is its tooltip. A state shows only when it needs attention. */}
              {/* The Todo tab has no name, pin, history or file of its own: these would act on the canvas underneath. */}
              {!activeIsTodoTab && <section className="canvas-tabs-active-menu-actions" aria-label="This tab">
                <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { close(); startDocumentRename(activeCanvasTabName); }} aria-label="Rename canvas" title="Rename (or double-click the tab)">
                  <CanvasActionIcon name="rename" />
                  <span className="canvas-tabs-active-menu-action-copy">Rename</span>
                </button>
                {pin && (
                  <button type="button" className="canvas-tabs-active-menu-action-button" onClick={pin.toggle} aria-disabled={pin.blocked || undefined} title={pin.blocked ? PIN_LIMIT_MESSAGE : "Pinned tabs stay first and cannot be closed by accident"}>
                    <CanvasActionIcon name="pin" />
                    <span className="canvas-tabs-active-menu-action-copy">{pin.pinned ? "Unpin tab" : "Pin tab"}</span>
                    {pin.blocked && <span className="canvas-tabs-action-state">{MAX_PINNED_TABS} of {MAX_PINNED_TABS} pinned</span>}
                  </button>
                )}
                <SlidesRow close={close} />
                {historyProps && <VersionHistoryRow {...historyProps} onOpen={() => { close(); openHistoryRef.current?.(); }} />}
              </section>}

              <section className="canvas-tabs-active-menu-actions" aria-label="Save and sync">
                {!activeIsTodoTab && (
                  <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { onSaveNow?.(); onSaveInBrowser?.(); }} aria-label={browserCopy ? "Save a copy in browser" : "Save in browser"} title={browserCopy ? "Keep a separate copy in this browser" : "Stays in this browser until you delete it, also when the tab is closed. Open it from + → This browser"}>
                    <CanvasActionIcon name="browser" />
                    <span className="canvas-tabs-active-menu-action-copy">{browserCopy ? "Save a copy in browser" : "Save in browser"}</span>
                    {saveState === "error" ? <span className="canvas-tabs-action-state is-error">Issue</span> : currentDocumentInBrowser && <span className="canvas-tabs-action-state is-saved">Saved</span>}
                  </button>
                )}
                <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { if (cloudNeedsChoice) close(); cloudRow.run(); }} disabled={cloudRow.disabled} aria-label={cloudNeedsChoice ? "Resolve cloud conflict" : isCustomPostgres ? "Save to Custom Postgres" : "Save to Saved Files"} title={cloudRow.title}>
                  <CanvasActionIcon name="cloud" />
                  <span className="canvas-tabs-active-menu-action-copy">{cloudRow.label}</span>
                  {cloudRow.state && <span className={`canvas-tabs-action-state is-${dbSyncView.tone}`}>{cloudRow.state}</span>}
                </button>
              </section>

              <section className="canvas-tabs-active-menu-actions" aria-label="Download and export">
                <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { if (currentDocumentFileBacked) onSaveToFile?.(); else onSaveAs?.(); setSaveDetailsOpen(false); }} aria-label={currentDocumentFileBacked ? "Save" : "Save to file…"} title={currentDocumentFileBacked ? "Save changes to this file" : "Choose where to save this canvas"}>
                  <CanvasActionIcon name="file" />
                  <span className="canvas-tabs-active-menu-action-copy">{currentDocumentFileBacked ? "Save" : "Save to file…"}</span>
                </button>
                {currentDocumentFileBacked && (
                  <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => onSaveAs?.()} aria-label="Save As" title="Save a separate copy to another file">
                    <CanvasActionIcon name="file" />
                    <span className="canvas-tabs-active-menu-action-copy">Save As…</span>
                  </button>
                )}
                {!activeIsTodoTab && <CanvasTabDownload icon={<CanvasActionIcon name="download" />} name={activeCanvasTabName} api={canvasApi} onDownload={onDownloadCanvas} />}
                <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => onDownloadRecoveryBackup?.()} aria-label="Download recovery backup" title="Download a portable backup of this canvas">
                  <CanvasActionIcon name="backup" />
                  <span className="canvas-tabs-active-menu-action-copy">Recovery backup</span>
                </button>
                <button type="button" className="canvas-tabs-active-menu-action-button" onClick={() => { setSaveDetailsOpen(false); onOpenExportStudio?.(); }} aria-label="Export studio" title="Choose PNG, SVG, clipboard and export settings">
                  <CanvasActionIcon name="export" />
                  <span className="canvas-tabs-active-menu-action-copy">Export studio...</span>
                  <kbd className="canvas-tabs-export-shortcut-hint" aria-label="Control or Command plus Shift plus E">Ctrl+Shift+E</kbd>
                </button>
              </section>
            </div>
          )}
          activeHistory={historyProps ? <CanvasStartDate variant="tab" openerRef={openHistoryRef} key={historyProps.activityKey} canvasId={canvasId} chapterKey={canvasActivityKey} title={canvasTitle} value={canvasStartDate} originalValue={canvasOriginalDate} onChange={onCanvasStartDateChange} disabled={canvasDateDisabled} api={canvasApi} /> : null}
          showAddButton
        />
      </div>

      <div className="desktop-app-top-controls">
        {/* A shared session puts its people, chat and invite buttons here (see CollaborationUI). */}
        <div className="session-slot" ref={sessionSlotRef} />
        {/* Chapter position lives with the view controls, not inside the tab track. */}
        {chapterNav && (
          <span className="desktop-app-chapter-badge" title={`File ${chapterNav.index + 1} of ${chapterNav.total} in this project`}>
            <span aria-hidden="true">{chapterNav.index + 1}/{chapterNav.total}</span>
            <span className="desktop-app-chapter-badge-sr">File {chapterNav.index + 1} of {chapterNav.total}</span>
          </span>
        )}
        <DeveloperModeTrigger onClick={() => { setOpenMenu(null); onBeforeOpenPanel?.(); onOpenByodbModal?.(); }} />
        {oneBar && <>
          <BarPopover name={`save${saveNote[1] ? ` is-${saveNote[1]}` : ""}`} label={`${saveNote[0]}. Canvas options`} panelLabel="Canvas options" panelClassName="ob-save-panel" onOpen={() => { setOpenMenu(null); onBeforeOpenPanel?.(); }}
            button={<>{saveNote[1] && <i className="ob-dot" aria-hidden="true" />}<span>{saveNote[0]}</span></>}>
            {(close) => (
              <SavePanel key={activeCanvasId} close={close} name={activeCanvasTabName} status={saveSentence} places={savePlaces} onRename={activeIsTodoTab ? null : (next) => onRenameDocument?.(next)} pin={savePin}
                onSlides={canShowSlides && !activeIsTodoTab ? showSlides : null} onBackup={onDownloadRecoveryBackup}
                history={historyProps && <VersionHistoryRow {...historyProps} onOpen={() => { close(); openHistoryRef.current?.(); }} />} />
            )}
          </BarPopover>
          <button type="button" className="ob-button ob-icon" onClick={() => { setOpenMenu(null); openCommandPalette?.(); }} aria-label="Search commands" title={`Search everything (${paletteShortcut.label})`}><BarIcon name="search" /></button>
          {collaborationCreationState !== "idle" && <div className="ob-collab-note">{collaborationStatusNote}</div>}
        </>}
        {/* Save to Notion works for every document tab (canvas, pages, frames, system design, thinking, markdown). */}
        {!oneBar && !activeIsTodoTab && <NotionTabButton />}
        {!oneBar && !activeIsTodoTab && !activeIsThinkingTab && canvasApi && (
          <CanvasZoomControl
            api={canvasApi}
            onReset={() => executeCommand(commandMap.get("view.reset-zoom"))}
          />
        )}
        {/* AI Assistant, on every tab: between zoom and the account. The icon spells "AI", so it needs no label. */}
        <button
          type="button"
          className={`desktop-app-ai-trigger${aiAskOpen ? " is-open" : ""}`}
          onClick={() => { setOpenMenu(null); onToggleAiAsk?.(); }}
          title="AI Assistant · Alt+A"
          aria-label="AI Assistant"
          aria-keyshortcuts="Alt+A"
          aria-expanded={Boolean(aiAskOpen)}
        >
          {oneBar ? <><BarIcon name="spark" /><span className="ob-label">Ask AI</span></> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1.8 20.5 6.5 8l4.7 12.5M3.5 16.2h6M15 8v12.5" />
            <path className="desktop-app-ai-trigger-spark" d="M20 1c.5 2.7 1.3 3.5 4 4-2.7.5-3.5 1.3-4 4-.5-2.7-1.3-3.5-4-4 2.7-.5 3.5-1.3 4-4Z" fill="currentColor" stroke="none" />
          </svg>}
        </button>
        {oneBar && (
          <ShareMenu
            onOpen={() => { setOpenMenu(null); onBeforeOpenPanel?.(); }}
            session={collaborationActive ? liveSession : null} starting={collaborationCreationState === "creating"} signedOut={isAuthenticated === false} onStart={startCollaboration}
            canPublish={!activeIsTodoTab} onExport={activeIsTodoTab ? null : onOpenExportStudio} exportShortcut="Ctrl Shift E"
            download={!activeIsTodoTab && <CanvasTabDownload icon={<BarIcon name="files" />} label="Download as a Sketchizi file" name={activeCanvasTabName} api={canvasApi} onDownload={onDownloadCanvas} />}
          />
        )}
      {/* Theme + canvas background live inside the hamburger menu (portaled into its injected slot). */}
      {panels}
      {children ? <div className="desktop-app-global-ai-control">{children}</div> : null}
      </div>
    </>
  );
}
