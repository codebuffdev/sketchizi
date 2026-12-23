import { notionOpenFailure, readNotionOpenLink, stripNotionOpenLink } from "./features/notion/notionLinkParams.js";
import { decideCloseTabShortcut, isCloseTabShortcut, isReopenTabShortcut, latestClosedTabId } from "./features/workspace/closeTabShortcut.js";
import { planComposeDiagram, composeCardDetails } from "./features/docker-compose/composeDiagramLayout.js";
import { useStorageTarget } from "./services/storage/useStorageTarget.js";
import { createTrailingCoalescer, isCoalescibleTextEdit, textEditSignature } from "./features/canvas/textEditCoalescing.js";
import { isShapeCreationActive, isTransformGestureActive, selectedIdsKey } from "./features/canvas/transformGesture.js";
import { getCustomBackendConfig } from "./services/storage/storageAdapter.js";
import AuthenticationControl from "./features/auth/AuthenticationControl.jsx";
import { deriveWelcomeDevFooter } from "./features/workspace/welcomeDevFooter.js";
import { describeKubernetesResource, getIngressBackendServiceNames, getIngressTlsSecretNames } from "./features/kubernetes-studio/kubernetesManifestModel.js";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import IconLibraryPanel from "./IconLibraryPanel";
import PropertiesPanel from "./PropertiesPanel";
import { CaptureUpdateAction, convertToExcalidrawElements, getCommonBounds, newElementWith, restoreElements } from "@excalidraw/excalidraw";
import { usePanelState } from "./features/navigation/usePanelState";
import { useNativeSketchiziMenu } from "./features/navigation/useNativeSketchiziMenu";
import { registerExportStudioShortcut } from "./features/navigation/exportStudioShortcut.js";
import { useMoreTools } from "./features/navigation/useMoreTools";
import { useSketchiziPreferences } from "./features/navigation/useSketchiziPreferences";
import { sceneFromEmbedSvg } from "./features/links/embedToCanvas.js";
import { countLiveElements, describeClosedAt, findClosedByOriginalId } from "./features/workspace/closedTabs.js";
import { WELCOME_CATEGORIES, filterWelcomeGroups } from "./features/workspace/welcomeCatalog.js";
import { getCommandPaletteShortcut, isCommandPaletteShortcut } from "./features/commands/platformShortcut.js";
import { getInitialThemeMode } from "./features/navigation/themePreference.js";
import { applyCanvasAppearance, getCanvasAppearanceFromBackground, getCanvasAppearanceRoughness } from "./features/navigation/canvasAppearance.js";
import { useSketchiziEscape, useSketchiziCanvasDismissal } from "./features/navigation/useSketchiziEscape";
import { useDrawerPresence } from "./features/navigation/useDrawerPresence";
import { useDocumentPersistence } from "./hooks/useDocumentPersistence";
import { useSystemDesignWorkspace } from "./features/system-design/useSystemDesignWorkspace.js"; import { useSystemDesignIconAssignment } from "./features/system-design/useSystemDesignIconAssignment.js";
import { useWorkspaceTabState } from "./hooks/useWorkspaceTabState";
import { useWorkspaceTabs } from "./hooks/useWorkspaceTabs";
import { useTabSwitcher } from "./hooks/useTabSwitcher";
import useHudAutoFade from "./features/hud/useHudAutoFade.js";
import { getWorkspaceTabMode } from "./features/workspace/WorkspaceModeIcon.jsx";
// These stylesheets belong to the lazy tab components below (and what they import). They stay here so the cascade order does not depend on which tab opens first.
import "./features/thinking/BrainDumpPanel.css";
import "./features/thinking/mindmap/MindMapLayer.css";
import "./features/thinking/thinking.css";
import "./features/thinking/thinking-frameworks.css";
import "./features/thinking/sketch-layer.css";
import "./features/notion/notion.css";
import "./features/notion/notion-save.css";
import "./features/notion/notion-topbar.css";
import "./features/markdown/markdown-tab.css";
import NotionTabPublish from "./features/notion/NotionTabPublish.jsx";
import NotionOpenDialog from "./features/notion/NotionOpenDialog.jsx";
import { useNotionLiveSync } from "./features/notion/NotionLiveBar.jsx";
import { createNotionLive, findLiveTab } from "./features/notion/notionLive.js";
import { notionClient } from "./features/notion/notionClient.js";
import { rememberOpened } from "./features/notion/notionOpenModel.js";
import FrameNavigator from "./features/frames/FrameNavigator.jsx";
import { useCollaboration } from "./features/collaboration/useCollaboration";
import { useFileManager } from "./features/files/useFileManager";
import FileNameDialogHost from "./features/files/FileNameDialog.jsx";
import { useIconCatalog } from "./features/icon-library/useIconCatalog";
import { umlIcons } from "./umlLibrary";
import { mindMapIcons } from "./mindMapLibrary";
import { awsIcons, awsCategories, awsCategoryCounts, awsCategoryRepresentatives, AWS_CATALOG_LOGO, AWS_CATALOG_LOGO_DARK } from "./awsArchitectureLibrary";
import { kubernetesIcons, kubernetesCategories, kubernetesCategoryCounts, kubernetesCategoryRepresentatives } from "./kubernetesArchitectureLibrary";
import { useCanvasTools } from "./features/canvas/useCanvasTools";
import { useToolStylePresets } from "./features/canvas/useToolStylePresets";
import { useExcalidrawScene } from "./features/canvas/useExcalidrawScene";
import SketchiziCanvas from "./components/app/SketchiziCanvas";
import FloatingTimerDial from "./features/tasks/FloatingTimerDial.jsx";
import TaskNoticeHost from "./features/tasks/TaskNoticeHost.jsx";
import { requestOpenTask } from "./features/tasks/taskNavigation.js";
import { taskStore } from "./features/tasks/taskStore.js";
import { useTaskStore } from "./features/tasks/useTaskStore.js";
import "./styles/canvas-tab-close-dialog.css";
import CollaborationUI from "./components/app/CollaborationUI";
import MoreTools from "./components/app/MoreTools";
import { useIconInsertion } from "./features/icon-library/useIconInsertion";
import { useCommandPalette } from "./features/navigation/useCommandPalette";
import { createSketchiziCommandRegistry } from "./features/commands/commandRegistry";
import { insertArchitecturePack as insertArchitecturePackIntoScene } from "./features/templates/architecturePackInsertion";
const ThinkingBoard = lazy(() => import("./features/thinking/ThinkingBoard.jsx"));
const MarkdownTab = lazy(() => import("./features/markdown/MarkdownTab.jsx"));
const TaskManager = lazy(() => import("./features/tasks/TaskManager.jsx"));
const CreateDesignScreen = lazy(() => import("./features/design/ui/CreateDesignScreen.jsx"));
import { createProfileForTemplate, createTemplateElements } from "./features/design/templates/templateRegistry.js";
import { withDesignProfile } from "./features/design/model/designDocument.js";
import { getAwsResourceDefinitionById } from "./awsResourceDefinitions";
import { getKubernetesResourceDefinitionById } from "./kubernetesResourceDefinitions";
import { getNetworkingResourceDefinitionById } from "./networkingResourceDefinitions.js";
import { workspaceClient } from "./features/workspace/workspaceClient.js";
import { hasMountableCanvas } from "./features/workspace/tabClose.js";
import { findDuplicateTabName } from "./features/workspace/tabLabel.js";
import { resolveStorageMode } from "./features/canvas/imageImport/imageSizePolicy.js";
import CloudOptimizeModal from "./features/canvas/imageImport/CloudOptimizeModal.jsx";
const CloudSaveDialog = lazy(() => import("./features/workspace/CloudSaveDialog.jsx"));
const DeveloperStudioInspector = lazy(() => import("./features/workspace/DeveloperStudioInspector.jsx"));
const StorageTargetNotice = lazy(() => import("./features/workspace/StorageTargetNotice.jsx"));
import { isCloudSceneRestoring } from "./features/workspace/cloudSavePolicy.js";
import { getSelectedAwsResource, updateAwsResource } from "./features/aws-resources/awsResourceService";
import { getSelectedKubernetesResource, updateKubernetesResource } from "./features/kubernetes-resources/kubernetesResourceService";
import { getSelectedNetworkingResource, updateNetworkingResource } from "./features/networking/networkingResourceService.js";
import { AWS_RELATIONSHIP_TYPES, getAwsRelationship, updateRelationshipType } from "./features/aws-relationships/awsRelationshipService";
import { KUBERNETES_RELATIONSHIP_TYPES, getKubernetesRelationship, getKubernetesRelationshipGuidance, updateKubernetesRelationshipMetadata } from "./features/kubernetes-relationships/kubernetesRelationshipService";
import CommandPalette from "./components/app/CommandPalette";
import LinkPicker from "./components/app/LinkPicker";
import { buildLinkAddress, parseLinkAddress, toMarkdownLink } from "./features/links/linkAddress.js";
import { ensureAnchor, readAnchors } from "./features/links/anchors.js";
import { backlinksFor, buildLinkIndex, describeAddress, resolveStatus } from "./features/links/linkIndex.js";
import SplitPane from "./features/links/SplitPane.jsx";
import { getActiveSelectedElementIds } from "./features/canvas/selectedElementIds.js";
import { flashElement, getMarkdownEditor, notifyLinkHost, setLinkHost, setPendingReveal } from "./features/links/linkBridge.js";
import { withMarkdownText } from "./features/markdown/markdownDocModel.js";
import DesktopAppHeader from "./components/app/DesktopAppHeader";
import GridSetupDialog from "./components/app/GridSetupDialog.jsx";
import "./styles/grid-setup-dialog.css";
import { forceRefreshCsrfToken } from "./features/auth/csrfClient.js";
const SystemDesignStudio = lazy(() => import("./features/system-design/SystemDesignStudio.jsx"));
const DockerComposeStudio = lazy(() => import("./features/docker-compose/ui/DockerComposeStudio.jsx"));
const KubernetesStudio = lazy(() => import("./features/kubernetes-studio/ui/KubernetesStudio.jsx"));
const ArchitectureTemplatesModal = lazy(() => import("./components/app/ArchitectureTemplatesModal"));
const ExportStudioModal = lazy(() => import("./components/app/ExportStudioModal"));
import AiAskPanel from "./features/ai/AiAskPanel.jsx";
import { getTabCloudMeta } from "./features/workspace/tabCloudState.js";
import ZenHud from "./components/app/ZenHud.jsx";
import { applyCanvasSpellcheck, clearLegacySpellcheckPreference } from "./features/canvas/nativeSpellcheck.js";
import { startPeriodicBackendWarmup, wakeBackendOnPageLoad } from "./features/backend/backendWarmup.js";
import "./styles/ai-ask.css";
import "./features/design/design.css";
import "./features/workspace/workspace.css";
import "./styles/startup-canvas-chooser.css";
import packageJson from "../package.json";
import { getLocalDateString } from "./features/canvas/canvasStartDate.js";
import { chapterActivityStore, createSceneObserver } from "./features/canvas/chapterActivity.js";
import { attachWelcomeIngestGuard, elementsAddedSince } from "./features/canvas/welcomeSurfaceGuard.js";
import { deleteDocument } from "./persistence.js";
import { archiveDeletedDocument } from "./features/notion/notionClient.js";
import "./styles/canvas-tabs.css";
import "./styles/canvas-tabs-dock.css";
import "./styles/todo-canvas-polish.css";
import "./features/tasks/tasks.css";
import "./styles/canvas-top-controls.css";
import "./styles/hud-capsules.css";
import "./styles/map-dock.css";
import "./styles/edge-drawer-motion.css";
import "./styles/smart-studio.css";
import "./styles/steel-mist.css"; // Steel Mist accent tokens + tab/menu/dock polish (before the final sheet)
import "./styles/canvas-tab-hover-preview.css"; // inactive-tab hover lift + name pop-out card
import "./styles/zen-exit-collision.css"; // Zen: hide Excalidraw's native exit pill; our Zen toggle stays fixed
import "./styles/hamburger-always-available.css"; // hamburger trigger/drawer usable on the Todo tab and with the Map open
import "./styles/canvas-tab-stable.css"; // active tab never resizes: its controls float under it on hover instead of widening the pill
import "./styles/canvas-tabs-graphite.css"; // Graphite tabs: the one visual layer for the tab strip (replaces pill/track/v2/refined/v3/unified/v4)
import "./styles/ai-trigger-icon.css"; // icon-only AI Assistant trigger (extra-class selectors beat earlier HUD rules)
import "./styles/compact-hud.css"; // compact laptop HUD + auto-fade (after every other HUD sheet)
import "./styles/narrow-hud.css"; // phones / narrow windows: the compact HUD sized for touch
import "./styles/drawing-dock.css"; // drawing tools + options bar (the only sheet that styles them)
import "./styles/responsive-fluid.css"; // must stay the LAST stylesheet import

// Welcome screen cards. Descriptions are real text (not CSS pseudo-content) so they are readable by assistive tech.
const STARTUP_CANVAS_CHOICES = [
  { mode: "infinite", accent: "infinity", tag: "Freeform", art: <><rect x="2" y="2" width="96" height="80" rx="7" /><circle cx="22" cy="32" r="5" /><rect x="52" y="14" width="10" height="10" rx="2" /><rect x="68" y="50" width="10" height="10" rx="2" /><rect x="42" y="56" width="10" height="10" rx="2" /><path d="M27 31C38 30 42 19 52 19M27 35c8 6 12 14 15 21M52 61h16" /><path d="M4 44c5-3 9-5 14-7" strokeDasharray="3 3" /></>, label: "Infinity", description: "A freeform canvas with no page boundaries.", icon: <path d="M3 12c2.2-5.8 5.2-5.8 9 0s6.8 5.8 9 0c-2.2-5.8-5.2-5.8-9 0S5.2 17.8 3 12Z" /> },
  { mode: "pages", accent: "pages", tag: "Structured", art: <><path d="M6 8h34l10 10v62H6z" /><path d="M40 8v10h10" /><rect x="12" y="24" width="26" height="16" rx="2" /><path d="M12 48h30M12 56h30M12 64h20" /><path d="M56 22h18l10 10v48H56z" /><path d="M74 22v10h10" /><path d="M62 42h16M62 50h16M62 58h10" /></>, label: "Pages", description: "Organize your work across separate pages.", icon: <><rect x="5" y="3.5" width="12" height="15" rx="1.5" /><path d="M8 7.5h6M8 11h6M8 14.5h4" /><path d="M9 20.5h10a1 1 0 0 0 1-1v-13" /></> },
  { mode: "todo", accent: "todo", tag: "Tasks", art: <><rect x="2" y="4" width="96" height="74" rx="6" /><path d="M10 12h18M42 12h18M74 12h18" /><rect x="8" y="20" width="22" height="14" rx="3" /><rect x="40" y="20" width="22" height="14" rx="3" /><rect x="72" y="20" width="22" height="14" rx="3" /><rect x="8" y="40" width="22" height="14" rx="3" /><rect x="40" y="40" width="22" height="14" rx="3" /><rect x="8" y="60" width="22" height="14" rx="3" /><path d="m47 27 3 3 6-6" /></>, label: "Todo", description: "Plan and track tasks for your canvas.", icon: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" /></> },
  { mode: "system-design", accent: "system", tag: "Architecture", art: <><ellipse cx="20" cy="32" rx="16" ry="6" /><path d="M4 32v18c0 3.3 7 6 16 6s16-2.7 16-6V32" /><rect x="66" y="4" width="30" height="26" rx="3" /><path d="M66 13h30M66 22h30" /><rect x="66" y="46" width="30" height="26" rx="3" /><path d="M66 55h30M66 64h30" /><path d="M36 40h8c8 0 8-23 16-23h6M36 46h8c8 0 8 29 16 29h6" /></>, className: "startup-canvas-option-system-design", label: "System Design", description: "Architect systems, simulate load & export stacks.", icon: <><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-4h12v4" /></> },
  { mode: "storyboards", accent: "story", tag: "Sequential", art: <><rect x="4" y="6" width="28" height="22" rx="3" /><rect x="36" y="6" width="28" height="22" rx="3" /><rect x="68" y="6" width="28" height="22" rx="3" /><path d="M6 34h24M38 34h24M70 34h24" /><rect x="4" y="42" width="28" height="22" rx="3" /><rect x="36" y="42" width="28" height="22" rx="3" /><rect x="68" y="42" width="28" height="22" rx="3" /><path d="M6 70h24M38 70h24M70 70h24" /></>, className: "startup-canvas-option-storyboards", label: "Storyboards", description: "Sequence multi-frame boards & step-by-step walkthroughs.", icon: <><rect x="3" y="4" width="18" height="11" rx="1.5" /><path d="M3 19.5h4.5M9.75 19.5h4.5M16.5 19.5H21" /></> },
  { mode: "thinking", accent: "thinking", tag: "Brainstorm", art: <><rect x="34" y="30" width="32" height="16" rx="8" /><rect x="2" y="10" width="16" height="9" rx="4.5" /><rect x="2" y="57" width="16" height="9" rx="4.5" /><rect x="80" y="6" width="18" height="9" rx="4.5" /><rect x="80" y="34" width="18" height="9" rx="4.5" /><rect x="80" y="62" width="18" height="9" rx="4.5" /><path d="M34 38C26 38 24 15 18 15M34 38C26 38 24 62 18 62M66 38C74 38 74 11 80 11M66 38h14M66 38C74 38 74 66 80 66" /></>, className: "startup-canvas-option-thinking", label: "Thinking Board", description: "Brainstorm, connect ideas, and map out messy thoughts.", icon: <><circle cx="5.5" cy="12" r="2.4" /><circle cx="18.5" cy="5.5" r="2.4" /><circle cx="18.5" cy="18.5" r="2.4" /><path d="M7.8 11c4-.3 5-4.5 9-4.6M7.8 13c4 .3 5 4.5 9 4.7" /></> },
  { mode: "markdown", accent: "markdown", tag: "Documentation", art: <><rect x="14" y="2" width="72" height="80" rx="5" /><path d="m24 14-5 4 5 4M36 14l5 4-5 4M32 12l-3 12" /><path d="M20 34h20" strokeWidth="3" /><path d="M46 34h20M20 43h46M20 52h34" /><path d="m24 64-5 4 5 4M36 64l5 4-5 4" /></>, className: "startup-canvas-option-markdown", label: "Markdown", description: "Write Markdown with a live, MarkText-style preview.", icon: <><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M6 15V9l3 3.5L12 9v6M16.5 9v6m0 0-2-2m2 2 2-2" /></> },
];

function App() {
  useHudAutoFade();
  const iconCatalog = useIconCatalog();
  const [iconLibraryInitialSource, setIconLibraryInitialSource] = useState("all");
  const { activeCategory, setActiveCategory, activeAwsCategory, setActiveAwsCategory, activeKubernetesCategory, setActiveKubernetesCategory, search, setSearch, eraserCatalog, eraserSyncing, eraserSyncProgress, eraserSyncError, eraserCachedCount, remoteLoading, remoteError, favorites, recentIcons, searchRef, iconListRef, iconDisplayLimit, setIconDisplayLimit, visibleIcons, networkingIcons, syncEraserLibrary, isFavorite, toggleFavorite, markRecentlyUsed } = iconCatalog;
  const [connectionMode, setConnectionMode] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);
  const isZenModeRef = useRef(false);
  const exitZenMode = useCallback(() => setIsZenMode(false), []);
  const [canvasPageContext, setCanvasPageContext] = useState(() => {
    try {
      const restoredMode = localStorage.getItem("sketchizi.active-workspace-tab-mode") || localStorage.getItem("sketchizi.canvasView");
      return { mode: restoredMode === "pages" ? "pages" : "infinite", page: null, pageCount: 0 };
    } catch { return { mode: "infinite", page: null, pageCount: 0 }; }
  });
  const [startupChooserOpen, setStartupChooserOpen] = useState(false);
  // Welcome screen: category tab / intent chip and the search box filter the canvas cards.
  const [welcomeCategory, setWelcomeCategory] = useState("all");
  const [welcomeQuery, setWelcomeQuery] = useState("");
  const welcomeSearchRef = useRef(null);
  const [byodbModalOpen, setByodbModalOpen] = useState(false);
  const { mode: activeStorageMode } = useStorageTarget();
  // Welcome screen docked Developer bar: re-derived on every render, so it updates the moment Developer Mode is entered.
  const welcomeDev = deriveWelcomeDevFooter({ mode: activeStorageMode, url: getCustomBackendConfig().url });
  const startupChoiceMadeRef = useRef(false);
  const startupAutoOpenRef = useRef(false); // the chooser was opened by the empty-scene check, not by a person asking for it
  const hasOpenTabsRef = useRef(false);
  const tabsReadyRef = useRef(false);
  const [designStudioOpen, setDesignStudioOpen] = useState(false);
  const [dockerStudioOpen, setDockerStudioOpen] = useState(false);
  const [kubernetesStudioOpen, setKubernetesStudioOpen] = useState(false);
  const [selectedConnector, setSelectedConnector] = useState(null);
  const [gridEnabled, setGridEnabled] = useState(() => {
    try {
      const stored = window.localStorage.getItem("sketchizi-grid-enabled");
      return stored === null ? true : stored === "true";
    } catch { return true; }
  });
  const [gridStyle, setGridStyle] = useState(() => {
    try {
      const stored = window.localStorage.getItem("sketchizi-grid-style");
      // "ruled" (Ruled Paper) was retired; a stored value falls back to the plain Grid.
      return ["normal", "focus", "local", "dots"].includes(stored) ? stored : "normal";
    } catch { return "normal"; }
  });
  useEffect(() => {
    try { window.localStorage.setItem("sketchizi-grid-style", gridStyle); } catch { /* Private browsing. */ }
  }, [gridStyle]);
  useEffect(() => {
    try { window.localStorage.setItem("sketchizi-grid-enabled", String(gridEnabled)); } catch { /* Private browsing. */ }
  }, [gridEnabled]);
  const [canvasAppearance, setCanvasAppearance] = useState(() => getInitialThemeMode() === "dark" ? "sketch" : "clean");
  const [gridSize, setGridSize] = useState(20);
  const [selectedCount, setSelectedCount] = useState(0);
  const [selectedElements, setSelectedElements] = useState([]);
  const lastSelectionSignature = useRef("");
  const clearCanvasSelection = useCallback(() => {
    // Keep the scene callback's de-duplication key in sync with the explicit
    // clear, otherwise a stale signature can leave React's dock selection stuck.
    lastSelectionSignature.current = "";
    setSelectedElements([]);
    setSelectedCount(0);
    apiRef.current?.updateScene?.({
      appState: {
        selectedElementIds: {},
        selectedGroupIds: {},
        selectedLinearElement: null,
        activeTool: { type: "selection" },
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, []);
  const apiRef = useRef(null);
  const globalThemeRef = useRef(getInitialThemeMode() === "dark" ? "dark" : "light");
  const setCurrentFileRef = useRef(null);
  const [apiReady, setApiReady] = useState(false);
  const {
    canvasTabs,
    setCanvasTabs,
    closeTabPrompt,
    setCloseTabPrompt,
    dontAskDraftChecked,
    setDontAskDraftChecked,
    closedTabs,
    setClosedTabs,
    closedTabsRef,
    closedTabToast,
    setClosedTabToast,
    closedTabToastTimerRef,
    skipDraftPromptRef,
    activeCanvasId,
    setActiveCanvasId,
    activeWorkspaceTabId,
    setActiveWorkspaceTabId,
    canvasTabsReady,
    setCanvasTabsReady,
    canvasTabsRef,
    activeCanvasIdRef,
    canvasTabsRestoredRef,
    canvasTabsSaveTimerRef,
    commitCanvasTabs,
    startupTabs,
  } = useWorkspaceTabState();
  // toolPresetsByCanvasId: the last style chosen for each drawing tool, kept per
  // canvas tab (and saved in the tab snapshot), restored when that tool is re-picked.
  const toolStyles = useToolStylePresets({ apiRef, activeCanvasIdRef });
  const handleExcalidrawAPI = useCallback((api) => { apiRef.current = api || null; setApiReady(Boolean(api)); }, []);

  const [minimapOpen, setMinimapOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [exportStudioOpen, setExportStudioOpen] = useState(false);
  // `minimapOpen` is the Map's *pinned* state (M key, command palette, View
  // menu, Map pill click). Hover-peeking is local to MapDock.
  const toggleMapPinned = useCallback(() => setMinimapOpen((open) => !open), []);
  const closeMap = useCallback(() => setMinimapOpen(false), []);
  const nativeMenuOpenRef = useRef(false);
  const [nativeMenuOpen, setNativeMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((text, kind = "success") => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ text, kind, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => setToast(null), kind === "error" ? 5000 : 2800);
  }, []);

  const closeNativeMenu = useCallback(() => {
    const api = apiRef.current;
    // Keep React state, the ref, and Excalidraw's own menu state synchronized.
    // The native menu can be open even if its outside-click handler already
    // changed the ref before a different catalog is activated.
    nativeMenuOpenRef.current = false;
    setNativeMenuOpen(false);
    if (api?.updateScene) {
      api.updateScene({ appState: { openMenu: null }, captureUpdate: CaptureUpdateAction.NEVER });
    }
  }, []);

  // Toggle Excalidraw's menu state directly instead of synthesizing a click on
  // its native trigger. The native outside-click handler may close the menu
  // before this header button's click fires; the header passes the state
  // captured at pointer-down so that a single click still closes it.
  const toggleNativeMenu = useCallback((wasOpen = nativeMenuOpenRef.current) => {
    const api = apiRef.current;
    if (!api?.updateScene) return;
    const shouldOpen = !Boolean(wasOpen);
    nativeMenuOpenRef.current = shouldOpen;
    setNativeMenuOpen(shouldOpen);
    api.updateScene({
      appState: { openMenu: shouldOpen ? "canvas" : null },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, []);

  const panelState = usePanelState({ apiRef, nativeMenuOpen, closeNativeMenu });
  const commandPalette = useCommandPalette({ closeNativeMenu });
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerTick, setLinkPickerTick] = useState(0);
  const [linkPickerMode, setLinkPickerMode] = useState("link"); // "link" | "diagram" (pick a canvas to embed)
  const linkFromEditorRef = useRef(false);
  const linkFromElementRef = useRef(""); // the selected canvas shape the link will be attached to
  const diagramPickRef = useRef(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitTarget, setSplitTarget] = useState(null); // { tabId, elementId }

  /** Opens "Link to…": remembers the caret in a Markdown doc, or the selected canvas shape, as the place the link goes. */
  const openLinkPickerNow = useCallback((mode = "link", onDiagram = null) => {
    linkFromEditorRef.current = mode === "link" && Boolean(getMarkdownEditor()?.capture());
    const selected = mode === "link" && !getMarkdownEditor() ? getActiveSelectedElementIds(apiRef.current?.getAppState?.().selectedElementIds) : [];
    linkFromElementRef.current = selected.length === 1 ? selected[0] : "";
    diagramPickRef.current = onDiagram;
    setLinkPickerMode(mode);
    setLinkPickerTick((n) => n + 1);
    setLinkPickerOpen(true);
  }, []);
  const toggleSplitView = useCallback(() => setSplitOpen((open) => !open), []);
  const linkPickerOpenRef = useRef(false);
  linkPickerOpenRef.current = linkPickerOpen;
  useEffect(() => {
    // Ctrl/Cmd+Shift+L opens "Link to…"; Ctrl/Cmd+Shift+\ toggles the split view next to a document.
    const onKey = (event) => {
      if (!event.shiftKey || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "l") {
        event.preventDefault();
        if (linkPickerOpenRef.current) setLinkPickerOpen(false); else openLinkPickerNow("link");
      } else if (key === "\\" || key === "|") {
        event.preventDefault();
        toggleSplitView();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [openLinkPickerNow, toggleSplitView]);
  const { commandPaletteOpen, closeCommandPalette } = commandPalette;

  const {
    activeLeftPanel, activeRightPanel, activeTransientPanel, legacyPanelClasses,
    isRightRailPinned, isIconLibraryPinned, setIconLibraryPinned,
    openPanel, togglePanel, closePanel, closeLeftPanel,
    closeMostRecentDrawer, dismissUnpinnedDrawersFromCanvas,
    aiAskOpen, setAiAskOpen, toggleAiAsk,
    libraryOpen, propertiesOpen, moreToolsOpen, shortcutHelpOpen,
  } = panelState;
  const rightRailOpen = propertiesOpen;
  const libraryPresence = useDrawerPresence(libraryOpen);
  // Icon Library hygiene: whichever way the drawer closes (x button, Escape,
  // canvas click, toggle, lost edit permission) the next open starts with an
  // empty search and the input focused. Opens that prefill a query on purpose
  // (assigning an icon to a System Design node) set it before opening, and
  // since we only clear on close that prefill is preserved.
  const prevLibraryOpenRef = useRef(libraryOpen);
  useEffect(() => {
    const wasOpen = prevLibraryOpenRef.current;
    prevLibraryOpenRef.current = libraryOpen;
    if (libraryOpen === wasOpen) return undefined;
    if (!libraryOpen) {
      setSearch("");
      setIconDisplayLimit(120);
      return undefined;
    }
    const focusSearch = () => searchRef.current?.focus({ preventScroll: true });
    const frame = requestAnimationFrame(focusSearch);
    // The drawer slides in; retry once in case the input was not focusable yet.
    const retry = window.setTimeout(() => {
      if (document.activeElement !== searchRef.current) focusSearch();
    }, 120);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(retry); };
  }, [libraryOpen, searchRef, setSearch, setIconDisplayLimit]);
  const rightRailPresence = useDrawerPresence(rightRailOpen);
  // Remember which right-rail panel was showing so it can finish its exit animation.
  const lastRightRailPanelRef = useRef("properties");
  if (rightRailOpen) lastRightRailPanelRef.current = "properties";
  const renderedRightRailPanel = lastRightRailPanelRef.current;

  // The hamburger menu and the icon library share the left edge; usePanelState
  // swaps them there. Nothing on the right edge is touched.

  useEffect(() => {
    wakeBackendOnPageLoad();
    return startPeriodicBackendWarmup();
  }, []);

  useEffect(() => {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.get("aiAsk") !== "1") return;
    setAiAskOpen(true);
    currentUrl.searchParams.delete("aiAsk");
    window.history.replaceState(window.history.state, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
  }, []);

  const {
    documentMetadataRef,
    savedSketch,
    setSavedSketch,
    sketchReady,
    storageError,
    setStorageError,
    saveStatus,
    saveTimerRef,
    persistSketchNow,
    retryLocalSave,
    resetLocalSketch,
    downloadRecoveryBackup,
    downloadCanvasFile,
    cloudDiagramId,
    cloudProjectId,
    cloudSessionRef,
    cloudSaveTimerRef,
    cloudSaveQueueRef,
    cloudLoadStartedRef,
    cloudHydrationPendingTabIdRef,
    cloudRestoringTabIdRef,
    cloudDetachedRef,
    cloudDetached,
    setCloudDetached,
    cloudSceneReadyRef,
    cloudSaveState,
    setCloudSaveState,
    cloudDocumentName,
    setCloudDocumentName,
    cloudRevisionRegistryRef,
    cloudFingerprintsRef,
    cloudConflictDismissed,
    setCloudConflictDismissed,
    cloudSaveStateRef,
    chapterNav,
    cloudSaveDialogOpen,
    setCloudSaveDialogOpen,
    cloudOptimizePrompt,
    confirmCloudOptimize,
    keepCloudLocalOnly,
    saveDrawingToCloud,
    queueSketchSave,
    saveThinkingBoardToCloud,
    saveMarkdownDocToCloud,
    saveCloudDiagramNow,
    navigateToChapter,
    fileManagerBridgeRef,
  } = useDocumentPersistence({
    activeCanvasIdRef,
    apiReady,
    apiRef,
    canvasTabsReady,
    canvasTabsRef,
    commitCanvasTabs,
    setCanvasTabs,
    setCurrentFileRef,
    showToast,
  });

  useEffect(() => {
    if (!nativeMenuOpen) return;
    // Keep the native hamburger menu mutually exclusive with modal and
    // floating tool surfaces that are opened outside usePanelState.
    // The Map is a non-modal pill/popover and must not dismiss the menu: the
    // hamburger stays usable while the Map is open.
    if (
      templatesModalOpen ||
      exportStudioOpen ||
      designStudioOpen ||
      dockerStudioOpen ||
      kubernetesStudioOpen ||
      cloudSaveDialogOpen ||
      commandPaletteOpen
    ) {
      closeNativeMenu();
    }
  }, [
    nativeMenuOpen,
    templatesModalOpen,
    exportStudioOpen,
    designStudioOpen,
    dockerStudioOpen,
    kubernetesStudioOpen,
    cloudSaveDialogOpen,
    commandPaletteOpen,
    closeNativeMenu,
  ]);

  // Outside-click dismissal owned by the shell. Excalidraw's own handler only
  // runs while its canvas is the active view, so on the Todo tab (or with the
  // Map open) a click elsewhere could leave the drawer stuck open.
  useEffect(() => {
    if (!nativeMenuOpen) return undefined;
    const onPointerDown = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest(".dropdown-menu, [data-hamburger-trigger]")) return;
      closeNativeMenu();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [nativeMenuOpen, closeNativeMenu]);

  const createDesignFromStudio = useCallback(({ templateId, name, ruleMode = "guided", templateOptions = {} }) => {
    const api = apiRef.current;
    if (!api?.updateScene || !sketchReady) {
      showToast("The editor is still initializing. Please try again in a moment.", "error");
      return;
    }
    try {
      const currentElements = api.getSceneElements?.() || [];
      if (currentElements.some((element) => !element.isDeleted)) {
        const confirmed = window.confirm("Creating a new design will replace the current canvas. Make sure the current drawing is saved or exported before continuing. Continue?");
        if (!confirmed) return;
      }
      const profile = createProfileForTemplate(templateId, { name, ruleMode, templateOptions });
      const elements = createTemplateElements(templateId, templateOptions);
      documentMetadataRef.current = {
        ...(documentMetadataRef.current || {}),
        extensions: withDesignProfile(documentMetadataRef.current?.extensions || {}, profile),
      };
      api.updateScene({
        elements,
        appState: { selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      if (elements.length && typeof api.scrollToContent === "function") {
        api.scrollToContent(elements, { fitToContent: true, animate: false });
      }
      queueSketchSave(elements, api.getAppState?.() || {});
      setDesignStudioOpen(false);
      showToast(`Created ${profile.name}`);
    } catch (error) {
      showToast(error?.message || "Unable to create this design. Your current drawing has been preserved.", "error");
    }
  }, [sketchReady, queueSketchSave, showToast]);

  const collaboration = useCollaboration({ apiRef, showToast, closeNativeMenu, sketchReady, apiReady });
  const { collaborationRef, collaborationRemoteUpdateRef, collaborationRoomId, collaborationClientId, collaborationOpen, setCollaborationOpen, collaborationMode, setCollaborationMode, collaborationDraftName, setCollaborationDraftName, collaborationDisplayName, setCollaborationDisplayName, collaborationSessionName, collaborationRoom, collaborationLink, collaborationStatus, collaborationJoinState, collaborationHostRecovery, collaborationEndedSession, setCollaborationEndedSession, collaborationUsers, collaborationParticipants, collaborationError, collaborationRole, collaborationPermission, collaborationRequestState, collaborationRequests, collaborationAuthorship, chatMessages, chatError, sendChatMessage, connectCollaboration, startCollaboration, createCollaboration, leaveOrEndCollaboration, requestEditAccess, decideEditRequest, revokeEditAccess, updateCollaborationCursor, markLocalViewportNavigation } = collaboration;

  // Filled by useWorkspaceTabs: lets Recent files focus/create editor tabs.
  const recentFileTabsRef = useRef(null);
  const fileManager = useFileManager({
    apiRef, closeNativeMenu, showToast, queueSketchSave, saveTimerRef, resetLocalSketch, setSavedSketch, documentMetadataRef,
    lastSelectionSignature, startCollaboration, recentFileTabsRef,
  });
  const { recentFiles, recentFolders, currentFolder, currentFolderFiles, currentFile, currentFileRef, getCurrentFileSceneSignature, setCurrentFile, documentDirty, markCurrentDocumentChanged, fileActionsRef, refreshCurrentFolderFiles, handleFileError, replacementPrompt, resolveReplacementPrompt } = fileManager;
  setCurrentFileRef.current = setCurrentFile;
  // Late-bind the file-manager values the persistence hook reads (see useDocumentPersistence).
  fileManagerBridgeRef.current = { currentFileRef, getCurrentFileSceneSignature };

  const systemDesignRef = useRef(null);

  const {
    persistCanvasTabs,
    persistSystemDesignState,
    updateActiveCanvasStartDate,
    openTodoTab,
    closeTodoTab,
    updateCanvasTodoItems,
    updateThinkingBoard,
    updateMarkdownDoc,
    updateNotionLive,
    persistActiveCanvasSnapshot,
    switchCanvasTab,
    selectWorkspaceTab,
    setActiveCanvasTabType,
    createCanvasTab,
    reopenClosedTab,
    openSceneAsNewCanvas,
    deleteClosedTab,
    clearClosedTabs,
    performCloseCanvasTab,
    closeCanvasTab,
    saveAndCloseTab,
    reorderCanvasTabs,
    togglePinCanvasTab,
    openDashboard,
    openWorkspaceDiagram,
    createWorkspaceChapter,
  } = useWorkspaceTabs({
    activeCanvasId,
    activeCanvasIdRef,
    apiReady,
    apiRef,
    canvasTabsRef,
    canvasTabsRestoredRef,
    canvasTabsSaveTimerRef,
    closeTabPrompt,
    closedTabToastTimerRef,
    closedTabsRef,
    cloudDetachedRef,
    cloudDiagramId,
    cloudDocumentName,
    cloudFingerprintsRef,
    cloudHydrationPendingTabIdRef,
    cloudLoadStartedRef,
    cloudRestoringTabIdRef,
    cloudRevisionRegistryRef,
    cloudSaveQueueRef,
    cloudSaveState,
    cloudSaveStateRef,
    cloudSaveTimerRef,
    cloudSceneReadyRef,
    cloudSessionRef,
    currentFile,
    currentFileRef,
    documentDirty,
    documentMetadataRef,
    fileActionsRef,
    getCurrentFileSceneSignature,
    globalThemeRef,
    handleExcalidrawAPI,
    markCurrentDocumentChanged,
    retryLocalSave,
    saveCloudDiagramNow,
    saveStatus,
    setActiveCanvasId,
    setActiveWorkspaceTabId,
    setCanvasTabs,
    setCanvasTabsReady,
    setCloseTabPrompt,
    setClosedTabToast,
    setClosedTabs,
    setCloudDetached,
    setCloudDocumentName,
    setCloudSaveState,
    setCurrentFile,
    setCurrentFileRef,
    setDontAskDraftChecked,
    setSavedSketch,
    setStartupChooserOpen,
    showToast,
    sketchReady,
    skipDraftPromptRef,
    startupChoiceMadeRef,
    startupTabs,
    toolStyles,
    systemDesignRef,
    recentFileTabsRef,
  });

  const { switcher: tabSwitcher } = useTabSwitcher({
    canvasTabsRef,
    activeCanvasIdRef,
    canvasTabsRestoredRef,
    selectWorkspaceTab,
    blocked: Boolean(closeTabPrompt),
  });

  const handlePageContextChange = useCallback((context) => {
    setCanvasPageContext(context);
  }, []);

  const handleWorkspaceModeChange = useCallback((mode) => {
    const activeTab = canvasTabsRef.current.find(tab => tab.id === activeCanvasIdRef.current);
    if (mode === "pages" && activeTab?.type !== "pages") setActiveCanvasTabType("pages");
    else if (mode === "infinite" && (activeTab?.type === "pages" || activeTab?.type === "page")) setActiveCanvasTabType("canvas");
  }, [setActiveCanvasTabType]);

  const handleDeleteOnlyPagesNotebook = useCallback(async () => {
    const tabId = activeCanvasIdRef.current;
    const activeTab = canvasTabsRef.current.find(tab => tab.id === tabId);
    if (!tabId || !activeTab) return false;
    try {
      const tabsBeforeClose = canvasTabsRef.current;
      const tabIndex = tabsBeforeClose.findIndex(tab => tab.id === activeTab.id);
      const nextTab = tabsBeforeClose[tabIndex - 1] || tabsBeforeClose.find(tab => tab.id !== activeTab.id);
      const nextTabHasPages = Array.isArray(nextTab?.snapshot?.elements) &&
        nextTab.snapshot.elements.some(element => element?.type === "frame" && element.customData?.sketchiziPage && !element.isDeleted);
      const needsFreshCanvas = tabsBeforeClose.length <= 1;
      await deleteDocument(activeTab.id);
      // Deleting a document never deletes its Notion pages: only its publishing links are archived.
      archiveDeletedDocument(`local:${activeTab.id}`);
      if (needsFreshCanvas) createCanvasTab({ name: "Canvas 1" });
      performCloseCanvasTab(activeTab.id, { keepDraft: false });
      if (needsFreshCanvas || !nextTabHasPages) {
        window.dispatchEvent(new CustomEvent("sketchizi:choose-canvas-mode", { detail: { mode: "infinite" } }));
      }
      await commitCanvasTabs();
      return true;
    } catch (error) {
      showToast(error?.message || "Unable to delete this notebook.", "error");
      return false;
    }
  }, [commitCanvasTabs, createCanvasTab, performCloseCanvasTab, showToast]);

  const renameActiveDocument = useCallback(async (name) => {
    const normalizedName = String(name || "").trim();
    if (!normalizedName) throw new Error("Enter a name for this canvas.");
    if (normalizedName.length > 120) throw new Error("Canvas names must be 120 characters or fewer.");
    const duplicateTab = findDuplicateTabName(canvasTabsRef.current, normalizedName, activeCanvasIdRef.current);
    if (duplicateTab) {
      const error = new Error(`Another open canvas is already named "${duplicateTab.name}". Choose a different name.`);
      showToast(error.message, "error");
      throw error;
    }
    if (cloudSessionRef.current.active && !cloudDetachedRef.current) {
      if (!cloudSessionRef.current.active) throw new Error("The Saved Files document is still loading.");
      try {
        const previousName = cloudSessionRef.current.name;
        const result = await workspaceClient.updateDiagram(cloudSessionRef.current.diagramId, { name: normalizedName });
        const diagram = result?.diagram || result;
        const savedName = diagram?.name || normalizedName;
        cloudSessionRef.current.name = savedName;
        setCloudDocumentName(savedName);
        if (savedName !== previousName) chapterActivityStore.recordEdit(cloudSessionRef.current.diagramId, { renamed: true });
        chapterActivityStore.mergeServer(cloudSessionRef.current.diagramId, { createdAt: diagram?.createdAt, updatedAt: diagram?.updatedAt, activityHistory: diagram?.activityHistory, document: diagram?.document });
        const renamedTabs = canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current ? { ...tab, name: savedName } : tab);
        persistCanvasTabs(renamedTabs);
        showToast("Canvas renamed");
      } catch (error) {
        showToast(error?.message || "Unable to rename this cloud canvas.", "error");
        throw error;
      }
      return;
    }
    const rename = fileActionsRef.current.renameCurrentDocument;
    if (typeof rename !== "function") throw new Error("Canvas rename is not available right now.");
    const previousLocalName = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current)?.name;
    await rename(normalizedName);
    if (previousLocalName !== undefined && previousLocalName !== normalizedName) chapterActivityStore.recordEdit(activeCanvasIdRef.current, { renamed: true });
    const renamedTabs = canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current ? { ...tab, name: normalizedName } : tab);
    persistCanvasTabs(renamedTabs);
  }, [cloudDiagramId, showToast, persistCanvasTabs]);

  const openCollaborationDetails = useCallback(() => {
    const activeCollaboration = Boolean(
      collaborationRoom &&
      collaborationRole &&
      collaborationStatus !== "disconnected",
    );
    if (activeCollaboration) setCollaborationMode("active");
    setCollaborationOpen(true);
  }, [collaborationRole, collaborationRoom, collaborationStatus, setCollaborationMode, setCollaborationOpen]);

  const collaborationCanEdit = (!collaborationRoom && !collaborationEndedSession) || collaborationEndedSession?.returned === true || (Boolean(collaborationRoom) && collaborationStatus === "connected" && collaborationHostRecovery?.state !== "recovering" && (collaborationPermission === "host" || collaborationPermission === "editor"));
  const moreTools = useMoreTools({ apiRef, moreToolsOpen, togglePanel, closePanel, canEdit: collaborationCanEdit });
  const { anchor: moreToolsAnchor, position: positionMoreToolsButton, activate: activateMoreTool } = moreTools;
  const iconInsertion = useIconInsertion({ apiRef, gridEnabled, gridSize, markRecentlyUsed, canEdit: collaborationCanEdit, systemDesignRef, showToast });
  const { draggingIcon, handleDragStart, handleIconMouseDown, handleIconPointerDown, handleIconClick, handleDragOver, handleDrop, createStarterMindMap } = iconInsertion;

  const canvasTools = useCanvasTools({ apiRef, gridEnabled, setGridEnabled, gridSize, setGridSize, connectionMode, setConnectionMode, selectedConnector, setSelectedConnector, selectedElements, canEdit: collaborationCanEdit, toolStylePresets: toolStyles });
  const { toggleGrid, activateArrowTool, activateSelectionTool, applyToSelected, applyToSelectedArrow, updateSingleSelected, firstSelected, hasTextSelection, hasArrowSelection, hasShapeSelection } = canvasTools;

  /* ---- per-tab background grid ---- */
  // Each canvas tab remembers its own pattern ({ style, enabled }) so choosing Dots
  // on one tab no longer changes every other tab. Tabs saved before this existed
  // simply keep the last-used pattern until someone changes it on that tab.
  const gridTabIdRef = useRef(null);
  useEffect(() => {
    if (!canvasTabsReady || !activeCanvasId) return;
    if (gridTabIdRef.current === activeCanvasId) return;
    // The tab being left keeps the pattern it was showing, even if it predates per-tab grids.
    const previousId = gridTabIdRef.current;
    const previousTab = previousId ? canvasTabsRef.current.find((tab) => tab.id === previousId) : null;
    if (previousTab && !previousTab.grid && getWorkspaceTabMode(previousTab) === "canvas") {
      persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === previousId
        ? { ...tab, grid: { style: gridStyle, enabled: gridEnabled } }
        : tab));
    }
    gridTabIdRef.current = activeCanvasId;
    const tabGrid = canvasTabsRef.current.find((tab) => tab.id === activeCanvasId)?.grid;
    if (!tabGrid) return;
    if (["normal", "focus", "local", "dots"].includes(tabGrid.style)) setGridStyle(tabGrid.style);
    if (typeof tabGrid.enabled === "boolean") setGridEnabled(tabGrid.enabled);
  }, [activeCanvasId, canvasTabsReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const tabId = activeCanvasIdRef.current;
    if (!tabId || gridTabIdRef.current !== tabId) return; // a tab switch is still applying that tab's grid
    const tab = canvasTabsRef.current.find((item) => item.id === tabId);
    if (!tab || getWorkspaceTabMode(tab) !== "canvas") return;
    if (tab.grid?.style === gridStyle && tab.grid?.enabled === gridEnabled) return;
    persistCanvasTabs(canvasTabsRef.current.map((item) => item.id === tabId
      ? { ...item, grid: { style: gridStyle, enabled: gridEnabled } }
      : item));
  }, [gridStyle, gridEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // New Infinity tabs carry `gridSetupPending` until the person picks a grid.
  // The Todo workspace sits on top of a canvas tab but has its own dotted background, so it never asks for a grid.
  const gridSetupTab = canvasTabsReady && apiReady && collaborationCanEdit && !startupChooserOpen
    && !String(activeWorkspaceTabId || "").startsWith("todo:")
    ? canvasTabs.find((tab) => tab.id === activeCanvasId && tab.gridSetupPending && getWorkspaceTabMode(tab) === "canvas") || null
    : null;
  const gridSetupInitialRef = useRef(null);
  if (gridSetupTab && gridSetupInitialRef.current?.tabId !== gridSetupTab.id) {
    let snap = false;
    try { snap = Boolean(apiRef.current?.getAppState?.()?.gridModeEnabled); } catch { /* Canvas not ready. */ }
    gridSetupInitialRef.current = { tabId: gridSetupTab.id, style: gridStyle, enabled: gridEnabled, snap };
  }
  const previewGridSetup = useCallback(({ style, enabled }) => {
    setGridStyle(style);
    setGridEnabled(enabled);
  }, []);
  const confirmGridSetup = useCallback(({ style, enabled, snap }) => {
    const tabId = gridSetupInitialRef.current?.tabId || activeCanvasIdRef.current;
    setGridStyle(style);
    setGridEnabled(enabled);
    try { apiRef.current?.updateScene?.({ appState: { gridModeEnabled: Boolean(snap) }, captureUpdate: CaptureUpdateAction.NEVER }); } catch { /* Canvas not ready. */ }
    persistCanvasTabs(canvasTabsRef.current.map((tab) => {
      if (tab.id !== tabId) return tab;
      const { gridSetupPending: _done, ...rest } = tab;
      return { ...rest, grid: { style, enabled } };
    }));
    gridSetupInitialRef.current = null;
  }, [persistCanvasTabs]);
  const selectedAwsResource = getSelectedAwsResource(selectedElements);
  const selectedAwsResourceDefinition = getAwsResourceDefinitionById(selectedAwsResource?.definitionId);
  const selectedKubernetesResource = getSelectedKubernetesResource(selectedElements);
  const selectedKubernetesResourceDefinition = getKubernetesResourceDefinitionById(selectedKubernetesResource?.definitionId);
  const selectedNetworkingResource = getSelectedNetworkingResource(selectedElements);
  const selectedNetworkingResourceDefinition = getNetworkingResourceDefinitionById(selectedNetworkingResource?.definitionId);
  const selectedAwsRelationship = selectedElements.length === 1 ? getAwsRelationship(selectedElements[0]) : null;
  const selectedKubernetesRelationship = selectedElements.length === 1 ? getKubernetesRelationship(selectedElements[0]) : null;
  const selectedKubernetesRelationshipGuidance = selectedKubernetesRelationship && selectedElements.length === 1
    ? getKubernetesRelationshipGuidance(selectedElements[0], apiRef.current?.getSceneElements?.() || selectedElements)
    : null;
  const selectedArchitectureRelationship = (() => {
    const connector = selectedElements.length === 1 && ["arrow", "line"].includes(selectedElements[0]?.type) ? selectedElements[0] : null;
    if (!connector) return null;
    if (connector.customData?.architectureRelationship) return { ...connector.customData.architectureRelationship, elementId: connector.id };
    const scene = apiRef.current?.getSceneElements?.() || [];
    const endpoints = [connector.startBinding?.elementId, connector.endBinding?.elementId].map((id) => scene.find((element) => element.id === id)).filter(Boolean);
    const providerOf = (element) => element?.customData?.awsResource ? "aws" : element?.customData?.kubernetesResource ? "kubernetes" : element?.customData?.networkingResource ? "networking" : null;
    const providers = new Set(endpoints.map(providerOf).filter(Boolean));
    return (providers.size > 1 || providers.has("networking")) ? { relationshipId: `architecture:${connector.id}`, relationshipType: "traffic-flow", elementId: connector.id } : null;
  })();
  const updateSelectedAwsResource = useCallback((patch) => {
    if (!collaborationCanEdit || !selectedAwsResource?.awsResourceId) return;
    updateAwsResource(apiRef.current, selectedAwsResource.awsResourceId, patch);
  }, [collaborationCanEdit, selectedAwsResource?.awsResourceId]);
  const updateSelectedKubernetesResource = useCallback((patch) => {
    if (!collaborationCanEdit || !selectedKubernetesResource?.kubernetesResourceId) return;
    updateKubernetesResource(apiRef.current, selectedKubernetesResource.kubernetesResourceId, patch);
  }, [collaborationCanEdit, selectedKubernetesResource?.kubernetesResourceId]);
  const updateSelectedNetworkingResource = useCallback((patch) => {
    if (!collaborationCanEdit || !selectedNetworkingResource?.networkingResourceId) return;
    const result = updateNetworkingResource(apiRef.current, selectedNetworkingResource.networkingResourceId, patch);
    if (result?.error) showToast(result.error, "error");
  }, [collaborationCanEdit, selectedNetworkingResource?.networkingResourceId, showToast]);
  const updateSelectedArchitectureRelationshipType = useCallback((relationshipType) => {
    if (!collaborationCanEdit || !selectedArchitectureRelationship?.elementId || !apiRef.current) return;
    const allowed = ["traffic-flow", "contains", "routes-to", "depends-on", "connects-to"];
    if (!allowed.includes(relationshipType)) return;
    const elements = apiRef.current.getSceneElementsIncludingDeleted();
    const next = elements.map((element) => element.id !== selectedArchitectureRelationship.elementId ? element : ({ ...element, customData: { ...(element.customData || {}), architectureRelationship: { relationshipId: `architecture:${element.id}`, relationshipType } }, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() }));
    apiRef.current.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }, [collaborationCanEdit, selectedArchitectureRelationship?.elementId]);
  const updateSelectedAwsRelationshipType = useCallback((relationshipType) => {
    if (!collaborationCanEdit || !selectedAwsRelationship?.relationshipId || !apiRef.current) return;
    const currentElements = apiRef.current.getSceneElements();
    const result = updateRelationshipType(currentElements, selectedAwsRelationship.relationshipId, relationshipType);
    if (!result.changed) return;
    apiRef.current.updateScene({ elements: result.elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }, [collaborationCanEdit, selectedAwsRelationship?.relationshipId]);
  const updateSelectedKubernetesRelationshipType = useCallback((relationshipType) => {
    if (!collaborationCanEdit || !selectedKubernetesRelationship?.relationshipId || !apiRef.current) return;
    const currentElements = apiRef.current.getSceneElements();
    const result = updateKubernetesRelationshipMetadata(currentElements, selectedKubernetesRelationship.relationshipId, { relationshipType });
    if (!result.changed) return;
    apiRef.current.updateScene({ elements: result.elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }, [collaborationCanEdit, selectedKubernetesRelationship?.relationshipId]);

  useSketchiziEscape({
    activeTransientPanel,
    closePanel,
    closeMostRecentDrawer,
    isZenMode,
    exitZenMode,
    commandPaletteOpen,
    closeCommandPalette,
    minimapOpen,
    setMinimapOpen,
    nativeMenuOpen,
    closeNativeMenu,
    designStudioOpen,
    setDesignStudioOpen,
    templatesModalOpen,
    setTemplatesModalOpen,
    exportStudioOpen,
    setExportStudioOpen,
    collaborationOpen,
    setCollaborationOpen,
    connectionMode,
    activateSelectionTool,
    searchRef,
    apiRef,
  });
  useSketchiziCanvasDismissal({ dismissUnpinnedDrawersFromCanvas });
  useEffect(() => {
    if (!collaborationCanEdit && libraryOpen) closePanel("icon-library");
  }, [closePanel, collaborationCanEdit, libraryOpen]);
  const preferences = useSketchiziPreferences({
    apiRef, apiReady, closePanel, openPanel, togglePanel, connectionMode, selectedCount, toggleGrid,
    activateSelectionTool, setMinimapOpen, searchRef, saveTimerRef, fileActionsRef, setStorageError, sketchReady, savedSketch, canEdit: collaborationCanEdit,
    canvasAppearance, setCanvasAppearance,
  });
  const { themeMode, setThemeMode, isDarkTheme } = preferences;
  const openTaskCount = useTaskStore((state) => state.tasks.reduce((n, t) => n + (t.status === "DONE" ? 0 : 1), 0));
  skipDraftPromptRef.current = preferences.skipLocalDraftPrompt;
  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return undefined;
    // Native spellcheck stays on for every canvas text editor (spellcheck="true").
    clearLegacySpellcheckPreference();
    applyCanvasSpellcheck(document);
    const observer = new MutationObserver(() => applyCanvasSpellcheck(document));
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  globalThemeRef.current = isDarkTheme ? "dark" : "light";
  useEffect(() => {
    if (!savedSketch) return;
    const hasElements = (savedSketch.elements || []).some((element) => element && !element.isDeleted && !element.deleted);
    const roughness = savedSketch.appState?.currentItemRoughness;
    const background = String(savedSketch.appState?.viewBackgroundColor || "").trim();
    const hasExplicitAppearance = background.toLowerCase() === "#1b382f" ||
      (typeof roughness === "number" && (roughness === 0 || roughness >= 2));
    if (hasElements || hasExplicitAppearance) {
      setCanvasAppearance(getCanvasAppearanceFromBackground(background, roughness));
    } else {
      setCanvasAppearance(isDarkTheme ? "sketch" : "clean");
    }
  }, [isDarkTheme, savedSketch]);
  const handleCanvasAppearanceChange = useCallback((appearance) => {
    if (!collaborationCanEdit) return;
    setCanvasAppearance(appearance);
    // Sketch / Clean / Chalkboard restyle the whole canvas, so they replace the
    // roughness remembered per tool. Colours, widths and dashes are untouched.
    toolStyles.applyCanvasRoughness(getCanvasAppearanceRoughness(appearance));
    if (appearance === "clean") preferences.useThemeDefaultBackground();
    else applyCanvasAppearance(apiRef.current, appearance, isDarkTheme);
  }, [collaborationCanEdit, isDarkTheme, preferences.useThemeDefaultBackground, toolStyles]);
  const insertCatalogIconAtViewportCenter = (icon) => {
    if (!icon) return;
    iconInsertion.handleIconInsertAtCenter(icon);
  };
  const systemDesign = useSystemDesignWorkspace({ apiRef, apiReady, activeCanvasId, gridEnabled, setGridEnabled, gridSize, canEdit: collaborationCanEdit, canvasTabsRef, activeCanvasIdRef, persistSystemDesignState });
  systemDesignRef.current = systemDesign; if (apiRef.current) apiRef.current.systemDesignWorkspace = systemDesign;
  const { target: iconAssignmentTarget, open: openSystemDesignIconLibrary, assign: assignSystemDesignNodeIcon, close: closeIconLibrary } = useSystemDesignIconAssignment({
    systemDesign, setInitialSource: setIconLibraryInitialSource, setSearch, searchRef, openPanel, closePanel, markRecentlyUsed,
  });
  const commands = createSketchiziCommandRegistry({
    apiRef,
    openLinkPicker: () => openLinkPickerNow("link"),
    toggleSplitView,
    canEdit: collaborationCanEdit,
    selectedCount,
    themeMode,
    setThemeMode,
    gridEnabled,
    toggleGrid,
    setMinimapOpen,
    fitDiagram: preferences.fitDiagram,
    activateMoreTool,
    openPanel,
    startCollaboration,
    leaveOrEndCollaboration,
    requestEditAccess,
    collaborationRoom,
    collaborationPermission,
    currentFolder,
    fileActionsRef,
    reopenClosedTab,
    closedTabCount: closedTabs.length,
    openKubernetesStudio: () => setKubernetesStudioOpen(true),
    openDockerComposeStudio: () => setDockerStudioOpen(true),
    toggleSystemDesignStudio: systemDesign.toggle,
    systemDesignStudioOpen: systemDesign.enabled,
    openIconLibrary: () => { if (!libraryOpen) togglePanel("icon-library"); requestAnimationFrame(() => searchRef.current?.focus()); },
    insertCatalogIcon: insertCatalogIconAtViewportCenter,
    insertArchitecturePack: (pack) => insertArchitecturePackIntoScene(apiRef.current, pack, { captureUpdate: CaptureUpdateAction.IMMEDIATELY }),
    openArchitectureTemplates: () => setTemplatesModalOpen(true),
    openDesignTemplates: () => setDesignStudioOpen(true),
  });
  useNativeSketchiziMenu({ apiRef, fileActionsRef, openDashboard, closedTabs, reopenClosedTab, deleteClosedTab, clearClosedTabs, currentFolder, currentFolderFiles, recentFiles, recentFolders, refreshCurrentFolderFiles, handleFileError, useThemeDefaultBackground: preferences.useThemeDefaultBackground, markCanvasBackgroundCustom: preferences.markCanvasBackgroundCustom });
  const handleExcalidrawChange = useExcalidrawScene({
    apiRef, nativeMenuOpenRef, setNativeMenuOpen, onNativeMenuOpen: closeLeftPanel, lastSelectionSignature,
    setSelectedCount, setSelectedElements, setSelectedConnector, queueSketchSave,
    collaborationRemoteUpdateRef, collaborationRef, canEdit: collaborationCanEdit,
    onDocumentSceneChange: markCurrentDocumentChanged,
    toolStylePresets: toolStyles,
  });
  const syncStartupChooser = useCallback((elements, useRestoredFallback = false, appState = null) => {
    if (cloudDiagramId || !collaborationCanEdit) return;
    // Changing text-tool defaults or editing an existing text element can emit
    // transient empty-scene updates. Those are not a request to choose a canvas.
    if (appState?.activeTool?.type === "text" || appState?.editingElement) return;
    const hasLiveElements = (Array.isArray(elements) ? elements : []).some((element) => element && !element.isDeleted && !element.deleted);
    const hasRestoredElements = useRestoredFallback && (savedSketch?.elements || []).some((element) => element && !element.isDeleted && !element.deleted);
    // With every tab closed nothing is open, whatever a late scene update still carries: the effect below shows the chooser.
    if (tabsReadyRef.current && !hasOpenTabsRef.current) return;
    if (hasLiveElements || hasRestoredElements) {
      // Existing content means startup is already past the canvas-choice step.
      // Keep this latched: transient empty-scene updates during canvas interaction
      // must not reopen the chooser.
      startupChoiceMadeRef.current = true;
      setStartupChooserOpen(false);
      return;
    }
    // A restored Markdown / Thinking / other non-drawing tab has an empty Excalidraw scene: that is not a request to pick a canvas.
    if (!tabsReadyRef.current) return; // wait until the saved tabs are known; the effect below re-runs this once they are
    if (hasOpenTabsRef.current) { startupChoiceMadeRef.current = true; return; }
    if (!startupChoiceMadeRef.current) { startupAutoOpenRef.current = true; setStartupChooserOpen(true); }
  }, [cloudDiagramId, collaborationCanEdit, savedSketch]);

  useEffect(() => {
    if (!sketchReady || !apiReady || cloudDiagramId || !collaborationCanEdit) return;
    syncStartupChooser(apiRef.current?.getSceneElements?.() || [], true);
  }, [apiReady, canvasTabsReady, cloudDiagramId, collaborationCanEdit, savedSketch, sketchReady, syncStartupChooser]);

  const sceneActivityObserverRef = useRef(null);
  if (!sceneActivityObserverRef.current) sceneActivityObserverRef.current = createSceneObserver();

  // Typing in a text box emits a full-scene onChange per keystroke. Running the whole pipeline below on
  // each one is what makes letters lag, so plain typing is coalesced and the pipeline runs once typing
  // pauses (or at least every half second). Everything that is not plain typing still runs immediately.
  const lastTextEditSignatureRef = useRef(null);
  const textEditPipelineRunRef = useRef(null);
  const textEditCoalescerRef = useRef(null);
  if (!textEditCoalescerRef.current) {
    textEditCoalescerRef.current = createTrailingCoalescer((elements, appState, tabId) => textEditPipelineRunRef.current?.(elements, appState, tabId));
  }

  // Moving, resizing or rotating emits an onChange for every pointer sample. The full pipeline (relationship
  // sync, whole-scene serialisation for dirty tracking, autosave and collaboration diffing) is not needed
  // to make the element follow the pointer, so while a transform gesture is running it is coalesced and
  // runs once the gesture settles. When collaborating it keeps a short cadence so peers still see motion.
  const lastGestureSelectionRef = useRef("");
  const transformCoalescerRef = useRef(null);
  if (!transformCoalescerRef.current) {
    transformCoalescerRef.current = createTrailingCoalescer(
      (elements, appState, tabId) => textEditPipelineRunRef.current?.(elements, appState, tabId),
      { idleMs: 120, maxWaitMs: () => (collaborationRef.current?.joined ? 150 : 2000) },
    );
  }

  // The scene/state pipeline for one Excalidraw change.
  const runSceneChangePipeline = useCallback((elements, appState) => {
    syncStartupChooser(elements, false, appState);
    handleExcalidrawChange(elements, appState);
    persistActiveCanvasSnapshot(elements, appState);
    // Persistent chapter activity: only a real element edit by this editor (never an open, reload, scene
    // restore or remote collaborator update) moves "Last edited" and extends today's session.
    {
      const session = cloudSessionRef.current;
      const activityKey = session.active && !cloudDetachedRef.current ? (session.diagramId || activeCanvasIdRef.current) : activeCanvasIdRef.current;
      const observed = activityKey ? sceneActivityObserverRef.current.observe(activityKey, elements) : null;
      if (observed && collaborationCanEdit && !collaborationRemoteUpdateRef.current) chapterActivityStore.recordEdit(activityKey, { delta: observed.delta });
    }
    if (cloudSessionRef.current.active && !cloudDetachedRef.current) queueSketchSave(elements, appState);
  }, [collaborationCanEdit, handleExcalidrawChange, persistActiveCanvasSnapshot, queueSketchSave, syncStartupChooser]);

  textEditPipelineRunRef.current = (elements, appState, tabId) => {
    // A deferred run belongs to the tab it was typed in, and never runs while that cloud scene restores.
    if (tabId !== activeCanvasIdRef.current) return;
    if (isCloudSceneRestoring({ restoringTabId: cloudRestoringTabIdRef.current, activeTabId: activeCanvasIdRef.current, sceneReady: cloudSceneReadyRef.current })) return;
    runSceneChangePipeline(elements, appState);
  };

  useEffect(() => {
    const coalescer = textEditCoalescerRef.current;
    const transformCoalescer = transformCoalescerRef.current;
    const flushPending = () => { coalescer.flush(); transformCoalescer.flush(); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flushPending(); };
    window.addEventListener("pagehide", flushPending);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flushPending);
      document.removeEventListener("visibilitychange", onVisibility);
      coalescer.cancel();
      transformCoalescer.cancel();
    };
  }, []);

  // Save the live background with the scene instead of forcing a theme color.
  const handleThemeAwareExcalidrawChange = useCallback((elements, appState) => {
    // Loading a cloud document calls updateScene while the editor is still
    // reconciling the restored scene. Ignore those restoration callbacks:
    // running the normal scene/state pipeline against an intermediate scene
    // can feed React updates back into Excalidraw and trigger update-depth
    // error #185. Normal edits resume as soon as the cloud scene is ready.
    if (isCloudSceneRestoring({ restoringTabId: cloudRestoringTabIdRef.current, activeTabId: activeCanvasIdRef.current, sceneReady: cloudSceneReadyRef.current })) return;

    // Excalidraw emits intermediate onChange snapshots for every freehand
    // pointer sample. Defer scene analysis, collaboration broadcasts, minimap
    // updates and persistence until the completed stroke callback arrives.
    // Keeping that work out of the pointer stream reduces pen latency.
    if (appState?.newElement?.type === "freedraw") return;

    // Mid move / resize / rotate of the same selection, or pulling out a new shape: only the latest scene is kept and the pipeline
    // waits for the gesture to settle. A change of selection (the pointer-down that picks the element)
    // and the final change when the gesture ends both fall through and run immediately.
    const selectionKey = selectedIdsKey(appState);
    const selectionUnchanged = selectionKey === lastGestureSelectionRef.current;
    lastGestureSelectionRef.current = selectionKey;
    const transforming = isTransformGestureActive(appState) && selectionUnchanged;
    const creating = isShapeCreationActive(appState) && selectionUnchanged;
    if ((transforming || creating) && !collaborationRemoteUpdateRef.current) {
      transformCoalescerRef.current.schedule(elements, appState, activeCanvasIdRef.current);
      return;
    }
    transformCoalescerRef.current.cancel();

    const coalescer = textEditCoalescerRef.current;
    const typing = isCoalescibleTextEdit(lastTextEditSignatureRef.current, appState);
    lastTextEditSignatureRef.current = textEditSignature(appState);
    if (typing && !collaborationRemoteUpdateRef.current) {
      coalescer.schedule(elements, appState, activeCanvasIdRef.current);
      return;
    }
    if (typing) {
      // A collaborator's update arrives flagged only for the duration of this call, so it cannot be deferred.
      // Keep any pending local typing run, refreshed with the newest scene.
      runSceneChangePipeline(elements, appState);
      if (coalescer.hasPending()) coalescer.schedule(elements, appState, activeCanvasIdRef.current);
      return;
    }
    coalescer.cancel();
    runSceneChangePipeline(elements, appState);
  }, [collaborationRemoteUpdateRef, runSceneChangePipeline]);

  // Block paste/drop from reaching the canvas under the launch modal, and remember what the scene held when
  // the modal opened so anything that still slips in while it is open can be removed on choice.
  const chooserBaselineIdsRef = useRef(new Set());
  useEffect(() => attachWelcomeIngestGuard(window), []);
  useEffect(() => {
    if (!startupChooserOpen) return;
    const scene = apiRef.current?.getSceneElementsIncludingDeleted?.() || apiRef.current?.getSceneElements?.() || [];
    chooserBaselineIdsRef.current = new Set(scene.map((element) => element.id));
  }, [startupChooserOpen]);

  // Infinity must start strictly blank: elements [], no selection, default viewport.
  const resetActiveCanvasToBlank = useCallback(() => {
    const api = apiRef.current;
    const tabId = activeCanvasIdRef.current;
    // Absorb the reset into the activity baseline so it never counts as an edit ("Created just now" stays).
    sceneActivityObserverRef.current?.reset();
    if (api?.updateScene) {
      const all = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
      const leaked = elementsAddedSince(chooserBaselineIdsRef.current, all).filter((element) => !element.isDeleted);
      const leakedIds = new Set(leaked.map((element) => element.id));
      api.updateScene({
        ...(leaked.length ? { elements: all.filter((element) => !leakedIds.has(element.id)) } : {}),
        appState: { selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null, scrollX: 0, scrollY: 0, zoom: { value: 1 } },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      if (leaked.length) {
        api.history?.clear?.();
        // Persist the clean scene so a refresh cannot bring the leaked element back.
        queueSketchSave(api.getSceneElementsIncludingDeleted?.() || [], api.getAppState?.() || {});
      }
    }
    chapterActivityStore.reset(tabId);
  }, [queueSketchSave]);

  const chooseStartupCanvas = useCallback((mode) => {
    const hadCanvasTab = canvasTabsRef.current.length > 0;
    startupChoiceMadeRef.current = true;
    // Storyboards always opens its own tab (stored as "frames") with Frame 1 centred; no throwaway blank canvas first.
    if (mode === "storyboards") {
      setStartupChooserOpen(false);
      createCanvasTab({ type: "frames" });
      return;
    }
    // Thinking Board is a DOM workspace on its own tab, so like Storyboards it never borrows a blank canvas.
    if (mode === "thinking") {
      setStartupChooserOpen(false);
      createCanvasTab({ type: "thinking" });
      return;
    }
    // Markdown is a DOM editor on its own tab, so it never borrows a blank canvas either.
    if (mode === "markdown") {
      setStartupChooserOpen(false);
      createCanvasTab({ type: "markdown" });
      return;
    }
    // Closing the final tab leaves the workspace empty. Create a fresh canvas
    // when the user makes their next startup-canvas choice.
    if (canvasTabsRef.current.length === 0) createCanvasTab({ type: mode === "pages" ? "pages" : "canvas" });
    else if (mode === "pages" || mode === "infinite") setActiveCanvasTabType(mode === "pages" ? "pages" : "canvas");
    setStartupChooserOpen(false);
    if (mode === "todo") {
      openTodoTab();
      return;
    }
    if (mode === "system-design") {
      systemDesign.open();
      return;
    }
    if (mode === "infinite" && hadCanvasTab) resetActiveCanvasToBlank();
    window.dispatchEvent(new CustomEvent("sketchizi:choose-canvas-mode", { detail: { mode } }));
  }, [createCanvasTab, openTodoTab, resetActiveCanvasToBlank, setActiveCanvasTabType, systemDesign.open]);

  // "Open Local File" from the welcome screen: make sure a canvas exists, then
  // hand off to the normal file-open flow once its editor is mounted.
  const openLocalFileFromStartup = useCallback(() => {
    startupChoiceMadeRef.current = true;
    if (canvasTabsRef.current.length === 0) createCanvasTab({ gridSetup: false });
    setStartupChooserOpen(false);
    const startedAt = Date.now();
    const attempt = () => {
      if (apiRef.current) { fileActionsRef.current.openDrawingFromDisk?.(); return; }
      if (Date.now() - startedAt < 3000) window.requestAnimationFrame(attempt);
    };
    window.requestAnimationFrame(attempt);
  }, [createCanvasTab, fileActionsRef, activeCanvasIdRef, canvasTabsRef, persistCanvasTabs, currentFileRef]);

  useEffect(() => {
    const handleWorkspaceCanvasChoice = (event) => {
      const mode = event.detail?.mode;
      if (mode === "infinite" || mode === "pages" || mode === "todo" || mode === "system-design" || mode === "storyboards" || mode === "thinking" || mode === "markdown") chooseStartupCanvas(mode);
    };
    window.addEventListener("sketchizi:workspace-canvas-choice", handleWorkspaceCanvasChoice);
    return () => window.removeEventListener("sketchizi:workspace-canvas-choice", handleWorkspaceCanvasChoice);
  }, [chooseStartupCanvas]);

  // Hamburger Workspace tiles create a fresh editor tab rather than changing
  // the mode or contents of the currently active tab. Cloud Files opens the
  // Dashboard overlay instead.
  useEffect(() => {
    const createWorkspaceTab = (event) => {
      const mode = event.detail?.mode;
      if (mode !== "infinite" && mode !== "pages") return;
      startupChoiceMadeRef.current = true;
      setStartupChooserOpen(false);
      const existingTabs = canvasTabsRef.current;
      const nextName = mode === "pages"
        ? `Page ${existingTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^Page (\\d+)$/)?.[1] || 0)), 0) + 1}`
        : null;
      createCanvasTab({ ...(nextName ? { name: nextName } : {}), type: mode === "pages" ? "pages" : "canvas" });
    };
    const openLocalFileInNewTab = () => {
      startupChoiceMadeRef.current = true;
      setStartupChooserOpen(false);
      createCanvasTab({ gridSetup: false });
      const createdId = activeCanvasIdRef.current;
      persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === createdId ? { ...tab, type: "canvas" } : tab));
      window.requestAnimationFrame(() => {
        Promise.resolve(fileActionsRef.current.openDrawingFromDisk?.()).then(() => {
          const openedName = currentFileRef.current?.name;
          if (!openedName) return;
          const cleanName = openedName.replace(/\.(sketchizi|excalidraw|json)$/i, "");
          persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === createdId ? { ...tab, name: cleanName } : tab));
        });
      });
    };
    window.addEventListener("sketchizi:workspace-create-tab", createWorkspaceTab);
    window.addEventListener("sketchizi:workspace-open-local-file", openLocalFileInNewTab);
    return () => {
      window.removeEventListener("sketchizi:workspace-create-tab", createWorkspaceTab);
      window.removeEventListener("sketchizi:workspace-open-local-file", openLocalFileInNewTab);
    };
  }, [createCanvasTab, fileActionsRef, activeCanvasIdRef, canvasTabsRef, persistCanvasTabs, currentFileRef]);

  const applyKubernetesResourceYaml = useCallback((resource) => {
    const api = apiRef.current;
    if (!api?.updateScene || !collaborationCanEdit || !resource?.manifest) {
      throw new Error("The canvas is not ready for Kubernetes resource updates.");
    }
    const current = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    const targetElements = current.filter((element) => {
      if (element.isDeleted) return false;
      const metadata = element.customData?.kubernetesManifestResource;
      return metadata?.properties?.manifestResourceId === resource.id;
    });
    if (!targetElements.length) {
      showToast("This resource is not on the canvas yet. Create the diagram first, then edit its YAML.", "warning");
      return;
    }
    const manifest = resource.manifest;
    const kind = String(manifest.kind || resource.kind);
    const name = String(manifest.metadata?.name || resource.name);
    const namespace = String(manifest.metadata?.namespace || (kind === "Namespace" ? name : "default"));
    const apiVersion = String(manifest.apiVersion || resource.apiVersion);
    const spec = manifest.spec || {};
    const workloadKinds = ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"];
    const podSpec = kind === "CronJob" ? spec.jobTemplate?.spec?.template?.spec
      : kind === "Job" ? spec.template?.spec
      : ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet"].includes(kind) ? spec.template?.spec
      : spec;
    // Null-safe summaries (shared with diagram creation) so sparse manifests cannot throw here.
    const { images, ports, selector, hosts, dataKeys } = describeKubernetesResource({ kind, manifest });
    const details = [
      `Namespace: ${namespace}`,
      workloadKinds.includes(kind) ? `Replicas: ${spec.replicas ?? (kind === "DaemonSet" ? "node-managed" : 1)}` : "",
      images.length ? `Images: ${images.join(", ")}` : "",
      kind === "Service" ? `Type: ${spec.type || "ClusterIP"}` : "",
      ports.length ? `Ports: ${ports.join(", ")}` : "",
      selector.length ? `Selector: ${selector.join(", ")}` : "",
      kind === "Ingress" ? `Hosts: ${hosts.join(", ") || "default backend"}` : "",
      kind === "ConfigMap" ? `Keys: ${dataKeys.join(", ")}` : "",
      apiVersion,
    ].filter(Boolean).join("\n");
    // Remove generated connectors involving this resource before its metadata changes.
    // Their reciprocal card bindings must be removed too, otherwise Excalidraw can retain stale
    // boundElements references after the YAML is reapplied.
    const staleRelationshipIds = new Set(current
      .filter((element) => !element.isDeleted
        && element.type === "arrow"
        && (element.customData?.kubernetesRelationship?.fromResourceId === resource.id
          || element.customData?.kubernetesRelationship?.toResourceId === resource.id))
      .map((element) => element.id));
    const updated = current.map((element) => {
      if (element.isDeleted) return element;
      if (staleRelationshipIds.has(element.id)) return { ...element, isDeleted: true, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 0x7fffffff), updated: Date.now() };
      const metadata = element.customData?.kubernetesManifestResource;
      if (metadata?.properties?.manifestResourceId !== resource.id) {
        if (!Array.isArray(element.boundElements) || !element.boundElements.some((bound) => staleRelationshipIds.has(bound.id))) return element;
        return { ...element, boundElements: element.boundElements.filter((bound) => !staleRelationshipIds.has(bound.id)), version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 0x7fffffff), updated: Date.now() };
      }
      const isTitle = element.type === "text" && String(element.text || "").startsWith(kind + "\n");
      const isDetails = element.type === "text" && String(element.text || "").startsWith("Namespace:");
      return {
        ...element,
        ...(isTitle ? { text: `${kind}\n${name}` } : {}),
        ...(isDetails ? { text: details } : {}),
        customData: {
          ...element.customData,
          kubernetesManifestResource: {
            ...metadata,
            resourceType: kind.toLowerCase(),
            properties: { ...metadata.properties, name, namespace, apiVersion, manifestResourceId: resource.id },
            manifest,
          },
        },
        version: (element.version || 0) + 1,
        versionNonce: Math.floor(Math.random() * 0x7fffffff),
        updated: Date.now(),
      };
    });
    // Rebuild the supported generated relationships from the current canvas manifests.
    // Keep card coordinates and authored connectors; only regenerate Kubernetes-tagged arrows.
    const liveElements = updated.filter((element) => !element.isDeleted);
    const cards = new Map();
    liveElements.forEach((element) => {
      const metadata = element.customData?.kubernetesManifestResource;
      const resourceId = metadata?.properties?.manifestResourceId;
      if (!resourceId || element.type !== "rectangle") return;
      cards.set(resourceId, {
        id: resourceId,
        kind: metadata.manifest?.kind || metadata.resourceType,
        name: metadata.manifest?.metadata?.name || metadata.properties?.name,
        namespace: metadata.manifest?.metadata?.namespace || metadata.properties?.namespace || "default",
        manifest: metadata.manifest || {},
        element,
      });
    });
    const allResources = [...cards.values()];
    const byName = (kind, name, namespace) => allResources.find((item) => item.kind === kind && item.name === name && item.namespace === (namespace || "default"));
    const matches = (selector, labels) => Boolean(selector && labels && Object.entries(selector).every(([key, value]) => labels[key] === value));
    const labelsFor = (item) => item.kind === "Pod" ? item.manifest.metadata?.labels
      : item.manifest.spec?.template?.metadata?.labels || item.manifest.spec?.selector?.matchLabels || {};
    const relationships = [];
    const addLink = (from, to, label, color = "#22a6b9") => {
      if (!from || !to || from.id === to.id || relationships.some((link) => link.from.id === from.id && link.to.id === to.id && link.label === label)) return;
      relationships.push({ from, to, label, color });
    };
    const workloads = allResources.filter((item) => ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"].includes(item.kind));
    const services = allResources.filter((item) => item.kind === "Service");
    services.forEach((service) => {
      const selector = service.manifest.spec?.selector;
      if (!selector || !Object.keys(selector).length) return;
      workloads.filter((workload) => workload.namespace === service.namespace && matches(selector, labelsFor(workload)))
        .forEach((workload) => addLink(service, workload, "routes to"));
    });
    allResources.filter((item) => item.kind === "Ingress").forEach((ingress) => {
      const names = new Set((ingress.manifest.spec?.rules || []).flatMap((rule) => (rule.http?.paths || []).map((path) => path.backend?.service?.name).filter(Boolean)));
      const defaultName = ingress.manifest.spec?.defaultBackend?.service?.name;
      if (defaultName) names.add(defaultName);
      names.forEach((serviceName) => addLink(ingress, byName("Service", serviceName, ingress.namespace), "routes to", "#9b78ef"));
    });
    allResources.filter((item) => item.kind === "Namespace").forEach((namespace) => {
      allResources.filter((item) => item.id !== namespace.id && item.namespace === namespace.name
        && ["Ingress", "Service", "Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"].includes(item.kind))
        .forEach((item) => addLink(namespace, item, "contains", "#6e91c9"));
    });
    workloads.forEach((workload) => {
      const podSpec = workload.manifest.spec?.template?.spec || workload.manifest.spec || {};
      const refs = new Map();
      const remember = (resourceKind, resourceName) => { if (resourceName) refs.set(resourceKind + "/" + resourceName, resourceKind); };
      (podSpec.volumes || []).forEach((volume) => {
        remember("PersistentVolumeClaim", volume.persistentVolumeClaim?.claimName);
        remember("ConfigMap", volume.configMap?.name);
        remember("Secret", volume.secret?.secretName);
        (volume.projected?.sources || []).forEach((source) => { remember("ConfigMap", source.configMap?.name); remember("Secret", source.secret?.name); });
      });
      [...(podSpec.initContainers || []), ...(podSpec.containers || [])].forEach((container) => {
        (container.envFrom || []).forEach((entry) => { remember("ConfigMap", entry.configMapRef?.name); remember("Secret", entry.secretRef?.name); });
        (container.env || []).forEach((entry) => { remember("ConfigMap", entry.valueFrom?.configMapKeyRef?.name); remember("Secret", entry.valueFrom?.secretKeyRef?.name); });
      });
      refs.forEach((resourceKind, key) => {
        const resourceName = key.slice(resourceKind.length + 1);
        const target = byName(resourceKind, resourceName, workload.namespace);
        if (target) addLink(workload, target, resourceKind === "PersistentVolumeClaim" ? "mounts" : "uses", "#c59b4d");
      });
    });
    allResources.filter((item) => item.kind === "NetworkPolicy").forEach((policy) => {
      const selector = policy.manifest.spec?.podSelector?.matchLabels || {};
      workloads.filter((workload) => workload.namespace === policy.namespace && (!Object.keys(selector).length || matches(selector, labelsFor(workload))))
        .forEach((workload) => addLink(policy, workload, "applies to", "#b68bea"));
    });
    allResources.filter((item) => item.kind === "ServiceMonitor").forEach((monitor) => {
      const selector = monitor.manifest.spec?.selector?.matchLabels || {};
      services.filter((service) => service.namespace === monitor.namespace && (!Object.keys(selector).length || matches(selector, service.manifest.metadata?.labels || {})))
        .forEach((service) => addLink(monitor, service, "monitors", "#b68bea"));
    });
    allResources.filter((claim) => claim.kind === "PersistentVolumeClaim").forEach((claim) => {
      const volume = allResources.find((item) => item.kind === "PersistentVolume" && item.manifest.spec?.claimRef?.name === claim.name
        && (!item.manifest.spec.claimRef.namespace || item.manifest.spec.claimRef.namespace === claim.namespace));
      if (volume) addLink(claim, volume, "bound to", "#c59b4d");
    });
    workloads.forEach((workload) => {
      const podSpec = workload.manifest.spec?.template?.spec || workload.manifest.spec || {};
      const templateLabels = workload.manifest.spec?.template?.metadata?.labels || workload.manifest.metadata?.labels || {};
      const account = podSpec.serviceAccountName && byName("ServiceAccount", podSpec.serviceAccountName, workload.namespace);
      if (account) addLink(workload, account, "uses identity", "#b68bea");
      const hpa = allResources.find((item) => item.kind === "HorizontalPodAutoscaler" && item.namespace === workload.namespace
        && item.manifest.spec?.scaleTargetRef?.name === workload.name
        && (!item.manifest.spec.scaleTargetRef.kind || item.manifest.spec.scaleTargetRef.kind === workload.kind));
      if (hpa) addLink(hpa, workload, "scales", "#b68bea");
      const pdb = allResources.find((item) => item.kind === "PodDisruptionBudget" && item.namespace === workload.namespace
        && matches(item.manifest.spec?.selector?.matchLabels || {}, templateLabels));
      if (pdb) addLink(pdb, workload, "protects", "#b68bea");
      if (workload.kind === "CronJob") {
        const jobSpec = workload.manifest.spec?.jobTemplate?.spec?.template?.spec || {};
        const names = new Set([
          ...(jobSpec.volumes || []).flatMap((volume) => [volume.configMap?.name, volume.secret?.secretName, volume.persistentVolumeClaim?.claimName].filter(Boolean)),
          ...(jobSpec.containers || []).flatMap((container) => [
            ...(container.envFrom || []).flatMap((entry) => [entry.configMapRef?.name, entry.secretRef?.name].filter(Boolean)),
            ...(container.env || []).flatMap((entry) => [entry.valueFrom?.configMapKeyRef?.name, entry.valueFrom?.secretKeyRef?.name].filter(Boolean)),
          ]),
        ]);
        allResources.filter((item) => names.has(item.name) && item.namespace === workload.namespace && ["ConfigMap", "Secret", "PersistentVolumeClaim"].includes(item.kind))
          .forEach((item) => addLink(workload, item, item.kind === "PersistentVolumeClaim" ? "mounts" : "uses", "#c59b4d"));
      }
    });
    allResources.filter((binding) => ["RoleBinding", "ClusterRoleBinding"].includes(binding.kind)).forEach((binding) => {
      const roleRef = binding.manifest.roleRef;
      if (roleRef?.name) {
        const role = allResources.find((item) => item.kind === roleRef.kind && item.name === roleRef.name
          && (binding.kind === "ClusterRoleBinding" || item.namespace === binding.namespace));
        if (role) addLink(binding, role, "grants role", "#b68bea");
      }
      (binding.manifest.subjects || []).filter((subject) => subject.kind === "ServiceAccount").forEach((subject) => {
        const account = byName("ServiceAccount", subject.name, subject.namespace || binding.namespace);
        if (account) addLink(binding, account, "binds identity", "#b68bea");
      });
    });
    const relationshipArrows = relationships.map(({ from, to, label, color }) => {
      const source = from.element;
      const target = to.element;
      const sx = source.x + source.width / 2;
      const sy = source.y + source.height / 2;
      const tx = target.x + target.width / 2;
      const ty = target.y + target.height / 2;
      const dx = tx - sx;
      const dy = ty - sy;
      const sourceScale = 1 / Math.max(Math.abs(dx) / Math.max(source.width / 2, 1), Math.abs(dy) / Math.max(source.height / 2, 1), 1);
      const targetScale = 1 / Math.max(Math.abs(dx) / Math.max(target.width / 2, 1), Math.abs(dy) / Math.max(target.height / 2, 1), 1);
      const startPoint = { x: sx + dx * sourceScale, y: sy + dy * sourceScale };
      const endPoint = { x: tx - dx * targetScale, y: ty - dy * targetScale };
      const x = Math.min(startPoint.x, endPoint.x);
      const y = Math.min(startPoint.y, endPoint.y);
      const id = `k8s-link-${Math.random().toString(36).slice(2, 13)}`;
      source.boundElements = [...(source.boundElements || []), { id, type: "arrow" }];
      target.boundElements = [...(target.boundElements || []), { id, type: "arrow" }];
      return {
        id, type: "arrow", x, y, width: Math.abs(endPoint.x - startPoint.x), height: Math.abs(endPoint.y - startPoint.y),
        points: [[startPoint.x - x, startPoint.y - y], [endPoint.x - x, endPoint.y - y]],
        start: { id: source.id }, end: { id: target.id },
        startBinding: { elementId: source.id, focus: 0, gap: 0 }, endBinding: { elementId: target.id, focus: 0, gap: 0 },
        strokeColor: color, strokeWidth: 2, roughness: 0, endArrowhead: "triangle",
        customData: { kubernetesRelationship: { fromResourceId: from.id, toResourceId: to.id, label } },
        label: { text: label, fontSize: 11 },
        version: 1, versionNonce: Math.floor(Math.random() * 0x7fffffff), updated: Date.now(), isDeleted: false,
        fillStyle: "solid", strokeStyle: "solid", roundness: { type: 2 }, opacity: 100, angle: 0,
        groupIds: [], frameId: null, boundElements: null, link: null, locked: false,
      };
    });
    const finalElements = [...updated, ...relationshipArrows];
    api.updateScene({ elements: finalElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || finalElements, api.getAppState?.() || {});
    showToast(`Updated ${kind}/${name} and rebuilt ${relationshipArrows.length} generated Kubernetes relationships.`);
  }, [collaborationCanEdit, queueSketchSave, showToast]);

  const createKubernetesDiagram = useCallback(async (resources, { appendToCanvas = false } = {}) => {
    const api = apiRef.current;
    if (!api?.updateScene || !collaborationCanEdit) {
      showToast("The editor is not ready or you do not have permission to edit.", "error");
      return false;
    }
    if (!Array.isArray(resources) || !resources.length) {
      showToast("No Kubernetes resources were found in the YAML.", "error");
      return false;
    }

    const cardWidth = 284;
    const cardHeight = 132;
    const gapX = 92;
    const gapY = 78;
    const positions = new Map();
    const normalizedIconToken = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const iconAliases = {
      EndpointSlice: ["endpointslice", "endpoints"], PersistentVolumeClaim: ["persistentvolumeclaim", "pvc"],
      PersistentVolume: ["persistentvolume", "pv"], StorageClass: ["storageclass"], HorizontalPodAutoscaler: ["horizontalpodautoscaler", "hpa"],
      NetworkPolicy: ["networkpolicy"], ServiceAccount: ["serviceaccount"], ClusterRoleBinding: ["clusterrolebinding"],
      ClusterRole: ["clusterrole"], RoleBinding: ["rolebinding"], CustomResourceDefinition: ["customresourcedefinition", "crd"],
      PodSecurityPolicy: ["podsecuritypolicy"], ConfigMap: ["configmap"], CronJob: ["cronjob"],
      ResourceQuota: ["resourcequota"], LimitRange: ["limitrange"],
      ServiceMonitor: ["servicemonitor", "service"], PodDisruptionBudget: ["poddisruptionbudget", "pdb", "pod"], Deployment: ["deployment"], StatefulSet: ["statefulset"], DaemonSet: ["daemonset"],
      ReplicaSet: ["replicaset"], Service: ["service"], Ingress: ["ingress"], Pod: ["pod"], Namespace: ["namespace"],
      Secret: ["secret"], Job: ["job"], Node: ["node"], Role: ["role"],
    };
    const iconForKind = (kind) => {
      const tokens = new Set([normalizedIconToken(kind), ...(iconAliases[kind] || [])]);
      const candidates = kubernetesIcons.map((icon) => {
        const id = normalizedIconToken(String(icon.id || "").replace(/^k8s:/, ""));
        const name = normalizedIconToken(icon.name);
        const srcName = normalizedIconToken(String(icon.src || "").split(/[/?#]/).filter(Boolean).pop() || "");
        const category = normalizedIconToken(icon.category);
        const exact = tokens.has(id) || tokens.has(name) || tokens.has(srcName);
        const partial = [...tokens].some((token) => token.length >= 4 && (id.endsWith(token) || name === token || name.startsWith(token) || srcName === token || srcName.startsWith(token)));
        return { icon, score: exact ? 100 : partial ? 60 : category === "kubernetes" && [...tokens].some((token) => id.includes(token)) ? 30 : 0 };
      }).sort((a, b) => b.score - a.score);
      return candidates[0]?.score ? candidates[0].icon : null;
    };
    const layoutRank = (resource) => {
      const kind = resource.kind;
      if (kind === "Ingress" || kind === "Gateway" || kind === "HTTPRoute") return 0;
      if (kind === "Service") return 1;
      if (["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"].includes(kind)) return 2;
      if (["PersistentVolumeClaim", "PersistentVolume", "StorageClass", "ConfigMap", "Secret", "ServiceAccount"].includes(kind)) return 3;
      if (["HorizontalPodAutoscaler", "PodDisruptionBudget", "NetworkPolicy"].includes(kind)) return 4;
      return 5;
    };
    const buckets = new Map();
    resources.forEach((resource) => {
      const rank = layoutRank(resource);
      if (!buckets.has(rank)) buckets.set(rank, []);
      buckets.get(rank).push(resource);
    });
    const resourcePositions = new Map();
    const maxPerRow = 4;
    let nextLayoutY = 90;
    [...buckets.entries()].sort((a, b) => a[0] - b[0]).forEach(([rank, items]) => {
      // Stable ordering makes regenerated diagrams easier to compare and groups
      // similarly named resources instead of following YAML document order.
      items.sort((a, b) => String(a.namespace || "default").localeCompare(String(b.namespace || "default"))
        || String(a.kind).localeCompare(String(b.kind))
        || String(a.name).localeCompare(String(b.name)));
      const rowCount = Math.ceil(items.length / maxPerRow);
      items.forEach((resource, index) => {
        const row = Math.floor(index / maxPerRow);
        const column = index % maxPerRow;
        const x = 120 + column * (cardWidth + gapX);
        const y = nextLayoutY + row * (cardHeight + 42);
        resourcePositions.set(resource.id, { x, y, rank, row, column });
        positions.set(resource.id, { x, y });
      });
      nextLayoutY += rowCount * (cardHeight + 42) + 84;
    });

    const iconAssets = await Promise.all(resources.map(async (resource) => {
      const { x, y } = positions.get(resource.id);
      const icon = iconForKind(resource.kind);
      if (!icon) return { resource, x, y, icon: null, fileId: null };
      try {
        const response = await fetch(icon.src, { cache: "force-cache" });
        if (!response.ok) throw new Error(`Kubernetes icon request failed (${response.status})`);
        const svg = await response.text();
        const dataURL = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
        const fileId = `k8s-import-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        return { resource, x, y, icon, fileId, dataURL };
      } catch (error) {
        showToast(`Could not load the ${resource.kind} icon; using a labeled resource card instead.`, "warning");
        return { resource, x, y, icon, fileId: null };
      }
    }));

    const fileAssets = iconAssets.filter((asset) => asset.dataURL).map((asset) => ({
      id: asset.fileId, dataURL: asset.dataURL, mimeType: "image/svg+xml", created: Date.now(), lastRetrieved: Date.now(),
    }));
    if (fileAssets.length) api.addFiles(fileAssets);

    const nodes = [];
    const resourceRectangles = new Map();
    const resourceElementIds = new Map(resources.map((resource) => [resource.id, `k8s-resource-${Math.random().toString(36).slice(2, 13)}`]));
    const labelsMatch = (selector, labels) => selector && labels && Object.entries(selector).length > 0
      && Object.entries(selector).every(([key, value]) => labels[key] === value);
    iconAssets.forEach(({ resource, x, y, icon, fileId }) => {
      const manifest = resource.manifest || {};
      const spec = manifest.spec || {};
      const resourceElementId = resourceElementIds.get(resource.id);
      const resourceGroup = `k8s-import-${appendToCanvas ? resourceElementId : resource.id}`;
      const workloadKinds = ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"];
      const podSpec = resource.kind === "CronJob" ? spec.jobTemplate?.spec?.template?.spec
        : resource.kind === "Job" ? spec.template?.spec
        : ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet"].includes(resource.kind) ? spec.template?.spec
        : spec;
      // Null-safe summaries: sparse manifests (empty containers, odd list shapes) must not crash diagram creation.
      const { images, ports, selector, hosts, dataKeys } = describeKubernetesResource(resource);
      const details = [
        `Namespace: ${resource.namespace || "default"}`,
        workloadKinds.includes(resource.kind) ? `Replicas: ${spec.replicas ?? (resource.kind === "DaemonSet" ? "node-managed" : 1)}` : "",
        images.length ? `Images: ${images.join(", ")}` : "",
        resource.kind === "Service" ? `Type: ${spec.type || "ClusterIP"}` : "",
        ports.length ? `Ports: ${ports.join(", ")}` : "",
        selector.length ? `Selector: ${selector.join(", ")}` : "",
        resource.kind === "Ingress" ? `Hosts: ${hosts.join(", ") || "default backend"}` : "",
        resource.kind === "ConfigMap" ? `Keys: ${dataKeys.join(", ")}` : "",
        resource.apiVersion || "",
      ].filter(Boolean).slice(0, 5).join("\n");
      const metadata = {
        provider: "kubernetes", resourceType: String(resource.kind || "resource").toLowerCase(),
        catalog: "kubernetes", importedFromYaml: !appendToCanvas,
        properties: { name: resource.name, namespace: resource.namespace || "default", apiVersion: resource.apiVersion, manifestResourceId: resource.id },
        manifest,
      };
      const resourceMetadata = appendToCanvas ? { kubernetesPracticeResource: metadata } : { kubernetesManifestResource: metadata };
      const resourceRectangle = {
        id: resourceElementId,
        type: "rectangle", x, y, width: cardWidth, height: cardHeight,
        boundElements: [],
        strokeColor: resource.kind === "Service" ? "#0891b2" : resource.kind === "Ingress" ? "#805ad5" : "#4779bf",
        backgroundColor: resource.kind === "Service" ? "#e6f8fb" : resource.kind === "Ingress" ? "#f1eaff" : "#eaf2ff",
        fillStyle: "solid", strokeWidth: 1.5, roughness: 0, roundness: { type: 3 },
        groupIds: [resourceGroup],
        customData: { diagramIcon: true, iconId: icon?.id || null, iconName: icon?.name || resource.kind, iconCategory: icon?.category || "Kubernetes", iconSource: "kubernetes", ...resourceMetadata },
      };
      resourceRectangles.set(resource.id, resourceRectangle);
      nodes.push(resourceRectangle);
      if (fileId) {
        nodes.push({
          type: "image", x: x + 16, y: y + 31, width: 52, height: 52, fileId,
          groupIds: [resourceGroup],
          customData: { diagramIcon: true, iconId: icon.id, iconName: icon.name, iconCategory: icon.category, iconSource: "kubernetes", ...resourceMetadata },
        });
      } else {
        nodes.push({
          type: "text", x: x + 16, y: y + 34, width: 66, height: 44, text: String(resource.kind).replace(/([a-z])([A-Z])/g, "$1 $2").split(/\s+/).map((part) => part.slice(0, 1)).join("").slice(0, 4).toUpperCase(),
          fontSize: 15, fontFamily: 2, textAlign: "center", verticalAlign: "middle", strokeColor: "#9fc5ff",
          groupIds: [resourceGroup], customData: { diagramIcon: true, iconSource: "kubernetes", ...resourceMetadata },
        });
      }
      nodes.push({
        type: "text", x: x + 82, y: y + 14, width: cardWidth - 98, height: 38,
        text: `${resource.kind}\n${resource.name}`, fontSize: 15, fontFamily: 2, textAlign: "left",
        verticalAlign: "top", strokeColor: "#182b45", backgroundColor: "transparent", autoResize: false,
        groupIds: [resourceGroup], customData: { diagramIcon: true, iconSource: "kubernetes", ...resourceMetadata },
      });
      nodes.push({
        type: "text", x: x + 82, y: y + 54, width: cardWidth - 98, height: 70,
        text: details, fontSize: 11, fontFamily: 2, textAlign: "left",
        verticalAlign: "top", strokeColor: "#475b73", backgroundColor: "transparent", autoResize: false,
        groupIds: [resourceGroup], customData: { diagramIcon: true, iconSource: "kubernetes", ...resourceMetadata },
      });
    });

    const edges = [];
    const edgePairs = new Set();
    const addRelationship = (fromResource, toResource, label, color = "#22a6b9") => {
      if (!fromResource || !toResource || fromResource.id === toResource.id) return;
      const pairKey = `${fromResource.id}->${toResource.id}:${label}`;
      if (edgePairs.has(pairKey)) return;
      edgePairs.add(pairKey);
      const from = positions.get(fromResource.id);
      const to = positions.get(toResource.id);
      const fromElementId = resourceElementIds.get(fromResource.id);
      const toElementId = resourceElementIds.get(toResource.id);
      const fromRectangle = resourceRectangles.get(fromResource.id);
      const toRectangle = resourceRectangles.get(toResource.id);
      if (!from || !to || !fromElementId || !toElementId || !fromRectangle || !toRectangle) return;
      const fromCenter = { x: from.x + cardWidth / 2, y: from.y + cardHeight / 2 };
      const toCenter = { x: to.x + cardWidth / 2, y: to.y + cardHeight / 2 };
      const dx = toCenter.x - fromCenter.x;
      const dy = toCenter.y - fromCenter.y;
      if (Math.abs(dx) + Math.abs(dy) < 1) return;
      const fromScale = 1 / Math.max(Math.abs(dx) / (cardWidth / 2), Math.abs(dy) / (cardHeight / 2));
      const toScale = 1 / Math.max(Math.abs(dx) / (cardWidth / 2), Math.abs(dy) / (cardHeight / 2));
      const startPoint = { x: fromCenter.x + dx * fromScale, y: fromCenter.y + dy * fromScale };
      const endPoint = { x: toCenter.x - dx * toScale, y: toCenter.y - dy * toScale };
      const left = Math.min(startPoint.x, endPoint.x);
      const top = Math.min(startPoint.y, endPoint.y);
      const arrowId = `k8s-link-${Math.random().toString(36).slice(2, 13)}`;
      // Excalidraw requires both arrow bindings and reciprocal boundElements
      // on the resource cards; without both, moving a card leaves a detached line.
      fromRectangle.boundElements.push({ id: arrowId, type: "arrow" });
      toRectangle.boundElements.push({ id: arrowId, type: "arrow" });
      edges.push({
        id: arrowId,
        type: "arrow", x: left, y: top,
        width: Math.abs(endPoint.x - startPoint.x), height: Math.abs(endPoint.y - startPoint.y),
        points: [[startPoint.x - left, startPoint.y - top], [endPoint.x - left, endPoint.y - top]],
        // Skeleton API uses start/end IDs to create real Excalidraw bindings.
        start: { id: fromElementId },
        end: { id: toElementId },
        startBinding: { elementId: fromElementId, focus: 0, gap: 0 },
        endBinding: { elementId: toElementId, focus: 0, gap: 0 },
        strokeColor: color, strokeWidth: 2, roughness: 0, endArrowhead: "triangle",
        customData: { [appendToCanvas ? "kubernetesPracticeRelationship" : "kubernetesRelationship"]: { fromResourceId: fromResource.id, toResourceId: toResource.id, label } },
        label: { text: label, fontSize: 11 },
      });
    };
    const workloads = resources.filter((resource) => ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"].includes(resource.kind));
    const services = resources.filter((resource) => resource.kind === "Service");
    const ingressResources = resources.filter((resource) => resource.kind === "Ingress");
    services.forEach((service) => {
      const selector = service.manifest?.spec?.selector;
      if (selector && Object.keys(selector).length) {
        workloads.forEach((workload) => {
          const labels = workload.kind === "Pod"
            ? workload.manifest?.metadata?.labels
            : workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.spec?.selector?.matchLabels;
          // A Service only selects pods in its own namespace.
          if (workload.namespace === service.namespace && labelsMatch(selector, labels)) addRelationship(service, workload, "routes to");
        });
      }
    });
    ingressResources.forEach((ingress) => {
      // Supports networking.k8s.io/v1 backends (backend.service.name) and legacy serviceName,
      // tolerating null rules/paths instead of crashing.
      getIngressBackendServiceNames(ingress.manifest).forEach((name) => addRelationship(ingress, services.find((service) => service.name === name && service.namespace === ingress.namespace), "routes to", "#9b78ef"));
      getIngressTlsSecretNames(ingress.manifest).forEach((secretName) => addRelationship(ingress, resources.find((resource) => resource.kind === "Secret" && resource.name === secretName && resource.namespace === ingress.namespace), "uses", "#9b78ef"));
    });
    resources.filter((resource) => resource.kind === "Namespace").forEach((namespace) => {
      // Namespace membership applies to every namespaced object, not just the
      // common networking and workload kinds. Omitted metadata.namespace means
      // the default namespace; cluster-scoped resources are deliberately excluded.
      const clusterScopedKinds = new Set([
        "Namespace", "Node", "PersistentVolume", "StorageClass", "ClusterRole",
        "ClusterRoleBinding", "CustomResourceDefinition",
      ]);
      resources.filter((resource) => resource.id !== namespace.id
        && !clusterScopedKinds.has(resource.kind)
        && (resource.manifest?.metadata?.namespace || "default") === namespace.name)
        .forEach((resource) => addRelationship(namespace, resource, "contains", "#6e91c9"));
    });
    resources.filter((resource) => resource.kind === "NetworkPolicy").forEach((policy) => {
      const selector = policy.manifest?.spec?.podSelector?.matchLabels || {};
      workloads.filter((workload) => workload.namespace === policy.namespace).forEach((workload) => {
        const labels = workload.kind === "Pod" ? workload.manifest?.metadata?.labels
          : workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.spec?.selector?.matchLabels;
        if (Object.keys(selector).length === 0 || labelsMatch(selector, labels)) addRelationship(policy, workload, "applies to", "#b68bea");
      });
    });
    resources.filter((resource) => resource.kind === "ServiceMonitor").forEach((monitor) => {
      const selector = monitor.manifest?.spec?.selector?.matchLabels || {};
      services.filter((service) => service.namespace === monitor.namespace).forEach((service) => {
        const labels = service.manifest?.metadata?.labels || {};
        if (Object.keys(selector).length === 0 || labelsMatch(selector, labels)) addRelationship(monitor, service, "monitors", "#b68bea");
      });
    });
    resources.filter((resource) => resource.kind === "PersistentVolumeClaim").forEach((claim) => {
      const volume = resources.find((resource) => resource.kind === "PersistentVolume"
        && resource.manifest?.spec?.claimRef?.name === claim.name
        && (!resource.manifest?.spec?.claimRef?.namespace || resource.manifest.spec.claimRef.namespace === claim.namespace));
      if (volume) addRelationship(claim, volume, "bound to", "#c59b4d");
      const storageClassName = claim.manifest?.spec?.storageClassName;
      if (storageClassName) {
        const storageClass = resources.find((resource) => resource.kind === "StorageClass" && resource.name === storageClassName);
        if (storageClass) addRelationship(claim, storageClass, "provisioned by", "#c59b4d");
      }
    });
    resources.filter((resource) => resource.kind === "StatefulSet").forEach((statefulSet) => {
      const serviceName = statefulSet.manifest?.spec?.serviceName;
      if (!serviceName) return;
      const service = services.find((candidate) => candidate.name === serviceName && candidate.namespace === statefulSet.namespace);
      if (service) addRelationship(statefulSet, service, "governed by", "#22a6b9");
    });
    resources.filter((resource) => resource.kind === "Pod" && resource.manifest?.spec?.nodeName).forEach((pod) => {
      const node = resources.find((candidate) => candidate.kind === "Node" && candidate.name === pod.manifest.spec.nodeName);
      if (node) addRelationship(pod, node, "runs on", "#6e91c9");
    });
    workloads.forEach((workload) => {
      const podSpec = workload.kind === "CronJob"
        ? workload.manifest?.spec?.jobTemplate?.spec?.template?.spec || {}
        : workload.manifest?.spec?.template?.spec || workload.manifest?.spec || {};
      const podTemplateLabels = workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.metadata?.labels || {};
      const referencedResources = new Map();
      const remember = (kind, name) => { if (name) referencedResources.set(kind + "/" + name, { kind, name }); };
      (podSpec.volumes || []).forEach((volume) => {
        remember("PersistentVolumeClaim", volume.persistentVolumeClaim?.claimName);
        remember("ConfigMap", volume.configMap?.name);
        remember("Secret", volume.secret?.secretName);
        (volume.projected?.sources || []).forEach((source) => {
          remember("ConfigMap", source.configMap?.name);
          remember("Secret", source.secret?.name);
        });
      });
      [...(podSpec.initContainers || []), ...(podSpec.containers || []), ...(podSpec.ephemeralContainers || [])].forEach((container) => {
        (container.envFrom || []).forEach((item) => {
          remember("ConfigMap", item.configMapRef?.name);
          remember("Secret", item.secretRef?.name);
        });
        (container.env || []).forEach((item) => {
          remember("ConfigMap", item.valueFrom?.configMapKeyRef?.name);
          remember("Secret", item.valueFrom?.secretKeyRef?.name);
        });
      });
      resources.filter((resource) => referencedResources.has(resource.kind + "/" + resource.name)
        && resource.namespace === workload.namespace
        && ["ConfigMap", "Secret", "PersistentVolumeClaim"].includes(resource.kind))
        .forEach((resource) => addRelationship(workload, resource, resource.kind === "PersistentVolumeClaim" ? "mounts" : "uses", "#c59b4d"));
      if (podSpec.serviceAccountName) {
        const account = resources.find((resource) => resource.kind === "ServiceAccount" && resource.name === podSpec.serviceAccountName && resource.namespace === workload.namespace);
        if (account) addRelationship(workload, account, "uses identity", "#b68bea");
      }
      const hpa = resources.find((resource) => resource.kind === "HorizontalPodAutoscaler"
        && resource.namespace === workload.namespace
        && resource.manifest?.spec?.scaleTargetRef?.name === workload.name
        && (!resource.manifest.spec.scaleTargetRef.kind || resource.manifest.spec.scaleTargetRef.kind === workload.kind));
      if (hpa) addRelationship(hpa, workload, "scales", "#b68bea");
      const pdb = resources.find((resource) => resource.kind === "PodDisruptionBudget"
        && resource.namespace === workload.namespace
        && labelsMatch(resource.manifest?.spec?.selector?.matchLabels, podTemplateLabels));
      if (pdb) addRelationship(pdb, workload, "protects", "#b68bea");
      if (workload.kind === "CronJob") {
        const jobTemplate = workload.manifest?.spec?.jobTemplate?.spec?.template?.spec || {};
        const cronReferences = new Set([
          ...(jobTemplate.volumes || []).flatMap((volume) => [volume.configMap?.name, volume.secret?.secretName, volume.persistentVolumeClaim?.claimName].filter(Boolean)),
          ...(jobTemplate.containers || []).flatMap((container) => [
            ...(container.envFrom || []).flatMap((item) => [item.configMapRef?.name, item.secretRef?.name].filter(Boolean)),
          ]),
        ]);
        resources.filter((resource) => cronReferences.has(resource.name) && resource.namespace === workload.namespace
          && ["ConfigMap", "Secret", "PersistentVolumeClaim"].includes(resource.kind))
          .forEach((resource) => addRelationship(workload, resource, "uses", "#c59b4d"));
      }
    });
    resources.filter((resource) => ["RoleBinding", "ClusterRoleBinding"].includes(resource.kind)).forEach((binding) => {
      const roleRef = binding.manifest?.roleRef;
      if (roleRef?.name) {
        const targetKind = roleRef.kind;
        const target = resources.find((resource) => resource.kind === targetKind && resource.name === roleRef.name
          && (binding.kind === "ClusterRoleBinding" || targetKind === "ClusterRole" || resource.namespace === binding.namespace));
        if (target) addRelationship(binding, target, "grants role", "#b68bea");
      }
      (binding.manifest?.subjects || []).filter((subject) => subject.kind === "ServiceAccount").forEach((subject) => {
        const account = resources.find((resource) => resource.kind === "ServiceAccount" && resource.name === subject.name
          && resource.namespace === (subject.namespace || binding.namespace));
        if (account) addRelationship(binding, account, "binds identity", "#b68bea");
      });
    });

    const existing = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    if (appendToCanvas) {
      const drawings = existing.filter((element) => !element.isDeleted);
      if (drawings.length) {
        const [, top, right] = getCommonBounds(drawings);
        [...edges, ...nodes].forEach((element) => {
          element.x += right + gapX - 120;
          element.y += top - 90;
        });
      }
    }

    // Preserve authored element IDs so the arrow start/end references remain
    // valid when the skeletons are converted into fully qualified elements.
    const converted = convertToExcalidrawElements([...edges, ...nodes], { regenerateIds: false });
    const created = restoreElements(converted, null, { deleteInvisibleElements: true });

    // Reapply connector bindings after Excalidraw normalizes the imported
    // skeletons. This ensures the final restored elements reference the exact
    // IDs of the rectangle cards that are inserted into the scene.
    const createdById = new Map(created.map((element) => [element.id, element]));
    edges.forEach((edge) => {
      const arrow = createdById.get(edge.id);
      const startElement = createdById.get(edge.startBinding?.elementId);
      const endElement = createdById.get(edge.endBinding?.elementId);
      if (!arrow || !startElement || !endElement) return;
      arrow.startBinding = { elementId: startElement.id, focus: edge.startBinding?.focus ?? 0, gap: 0 };
      arrow.endBinding = { elementId: endElement.id, focus: edge.endBinding?.focus ?? 0, gap: 0 };
      startElement.boundElements = [
        ...(startElement.boundElements || []).filter((binding) => binding.id !== arrow.id),
        { id: arrow.id, type: "arrow" },
      ];
      endElement.boundElements = [
        ...(endElement.boundElements || []).filter((binding) => binding.id !== arrow.id),
        { id: arrow.id, type: "arrow" },
      ];
    });
    const importedResourceIds = new Set(appendToCanvas ? [] : existing.filter((element) => {
      const metadata = element.customData?.kubernetesManifestResource;
      return !element.isDeleted && Boolean(metadata?.importedFromYaml || metadata?.properties?.importedFromYaml);
    }).map((element) => element.customData?.kubernetesManifestResource?.properties?.manifestResourceId).filter(Boolean));
    const staleRelationshipIds = new Set(appendToCanvas ? [] : existing.filter((element) => {
      const relationship = element.customData?.kubernetesRelationship;
      return !element.isDeleted && element.type === "arrow" && relationship
        && (importedResourceIds.has(relationship.fromResourceId) || importedResourceIds.has(relationship.toResourceId));
    }).map((element) => element.id));
    const retained = appendToCanvas ? existing : existing.filter((element) => {
      if (element.isDeleted) return true;
      const metadata = element.customData?.kubernetesManifestResource;
      if (metadata?.importedFromYaml || metadata?.properties?.importedFromYaml) return false;
      if (staleRelationshipIds.has(element.id)) return false;
      return true;
    }).map((element) => {
      if (!Array.isArray(element.boundElements) || !element.boundElements.some((binding) => staleRelationshipIds.has(binding.id))) return element;
      return { ...element, boundElements: element.boundElements.filter((binding) => !staleRelationshipIds.has(binding.id)), version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() };
    });
    api.updateScene({
      elements: [...retained, ...created],
      appState: { ...api.getAppState(), selectedElementIds: Object.fromEntries(created.map((element) => [element.id, true])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    api.scrollToContent?.(created, { fitToContent: true, animate: true });
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || created, api.getAppState?.() || {});
    showToast(`Created Kubernetes diagram with ${resources.length} resources`);
    return true;
  }, [collaborationCanEdit, queueSketchSave, showToast]);

  const createComposeDiagram = useCallback(async (composeDocument) => {
    const api = apiRef.current;
    if (!api?.updateScene || !collaborationCanEdit) return;
    // Services declared without a body (`web:`) must not crash icon matching or card details.
    const services = Object.entries(composeDocument.services || {}).map(([name, service]) => [name, service && typeof service === "object" && !Array.isArray(service) ? service : {}]);
    if (!services.length) {
      showToast("Add at least one service before creating a diagram.", "error");
      return;
    }

    const layout = planComposeDiagram(composeDocument);
    const { positions, edges, resources, cardWidth, cardHeight, left, top, resourceWidth, resourceHeight } = layout;
    const skeleton = [];
    const projectName = composeDocument.name || "Docker Compose project";
    skeleton.push({
      type: "rectangle", x: left - 40, y: top - 90, width: layout.width, height: layout.height,
      strokeColor: "#64748b", backgroundColor: "transparent", fillStyle: "solid",
      strokeStyle: "dashed"
    });
    skeleton.push({ type: "text", x: left - 24, y: top - 68, text: "COMPOSE  /  " + projectName, fontSize: 18, fontFamily: 2, strokeColor: "#a7b6cb" });
    // Place arrows between card edges, not through their labels.
    edges.forEach(({ from, to }) => {
      const start = positions.get(from), end = positions.get(to);
      if (!start || !end) return;
      const rightward = end.x > start.x;
      const x1 = rightward ? start.x + cardWidth : start.x;
      const x2 = rightward ? end.x : end.x + cardWidth;
      const y1 = start.y + cardHeight / 2, y2 = end.y + cardHeight / 2;
      skeleton.push({
        type: "arrow", x: x1, y: y1, width: x2 - x1, height: y2 - y1,
        points: [[0, 0], [x2 - x1, y2 - y1]], strokeColor: "#8aa3c1", strokeWidth: 2,
        endArrowhead: "arrow"
      });
    });

    // Prefer recognizable artwork from Sketchizi's own icon catalogs. The
    // bundled service icons remain a fallback for services without a catalog match.
    const libraryIcons = [...eraserCatalog, ...awsIcons, ...kubernetesIcons, ...networkingIcons, ...umlIcons, ...mindMapIcons];
    const iconTermsForService = (name, service) => {
      const value = `${name} ${service.image || ""} ${service.build?.context || ""}`.toLowerCase();
      if (/postgres|postgresql/.test(value)) return ["postgres", "postgresql", "database", "sql"];
      if (/mysql|mariadb/.test(value)) return ["mysql", "mariadb", "database", "sql"];
      if (/mongo/.test(value)) return ["mongodb", "mongo", "document database"];
      if (/redis/.test(value)) return ["redis", "cache", "in-memory database"];
      if (/rabbitmq|kafka|queue|messaging/.test(value)) return ["rabbitmq", "message queue", "messaging", "kafka"];
      if (/prometheus|grafana|loki|monitor|observability/.test(value)) return ["prometheus", "grafana", "monitoring", "observability", "logging"];
      if (/traefik|nginx|haproxy|envoy|proxy|gateway|ingress/.test(value)) return ["nginx", "proxy", "load balancer", "gateway", "web server"];
      if (/node|frontend|web|ui/.test(value)) return ["node.js", "web application", "frontend", "web server", "application"];
      if (/docker|container/.test(value)) return ["docker", "container"];
      return [name.toLowerCase(), "server", "application", "container"];
    };
    const findLibraryIcon = (name, service) => {
      const terms = iconTermsForService(name, service);
      let best = null;
      let bestScore = 0;
      for (const icon of libraryIcons) {
        if (!icon?.src || typeof icon.src !== "string") continue;
        const haystack = [icon.name, icon.id, icon.category, icon.subtitle, ...(icon.tags || []), ...(icon.searchAliases || [])].filter(Boolean).join(" ").toLowerCase();
        let score = 0;
        for (const term of terms) {
          if (haystack === term) score += 12;
          else if (haystack.includes(term)) score += term.length > 5 ? 5 : 2;
        }
        if (score > bestScore) { best = icon; bestScore = score; }
      }
      return bestScore ? best : null;
    };
    const fallbackIconForService = (service) => {
      const image = String(service.image || service.build?.context || "").toLowerCase();
      if (image.includes("nginx")) return "/icons/web-server.svg";
      if (image.includes("node")) return "/icons/node.svg";
      if (image.includes("postgres")) return "/icons/postgres.svg";
      if (image.includes("redis")) return "/icons/redis.svg";
      if (image.includes("mysql")) return "/icons/mysql.svg";
      if (image.includes("mariadb")) return "/icons/mariadb.svg";
      if (image.includes("mongo")) return "/icons/mongodb.svg";
      if (image.includes("rabbitmq")) return "/icons/queue.svg";
      if (image.includes("traefik") || image.includes("haproxy") || image.includes("envoy")) return "/icons/proxy.svg";
      if (image.includes("prometheus") || image.includes("grafana")) return "/icons/monitoring.svg";
      if (image.includes("docker")) return "/icons/docker.svg";
      return "/icons/container.svg";
    };
    const serviceIconSources = new Map(services.map(([name, service]) => {
      const libraryIcon = findLibraryIcon(name, service);
      return [name, libraryIcon?.src || fallbackIconForService(service)];
    }));
    const iconAssets = new Map();
    await Promise.all(services.map(async ([name]) => {
      const source = serviceIconSources.get(name);
      if (iconAssets.has(source)) return;
      try {
        if (source.startsWith("data:image/")) {
          iconAssets.set(source, { fileId: `compose-icon-${iconAssets.size}`, dataURL: source, mimeType: source.match(/^data:([^;,]+)/)?.[1] || "image/svg+xml" });
          return;
        }
        const response = await fetch(source);
        if (!response.ok) return;
        const blob = await response.blob();
        const dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        iconAssets.set(source, {
          fileId: "compose-icon-" + iconAssets.size,
          dataURL,
          mimeType: blob.type || "image/svg+xml"
        });
      } catch {
        // The diagram can still be generated if an optional icon fails to load.
      }
    }));
    if (iconAssets.size && typeof api.addFiles === "function") {
      api.addFiles(Array.from(iconAssets.values()).map((asset) => ({
        id: asset.fileId,
        dataURL: asset.dataURL,
        mimeType: asset.mimeType || "image/svg+xml",
        created: Date.now()
      })));
    }

    // Explicit text elements avoid Excalidraw label-theme overrides and allow reliable contrast.
    const addText = (x, y, text, fontSize, color, width = 240) => skeleton.push({
      type: "text", x, y, text, fontSize, fontFamily: 2, strokeColor: color,
      width, textAlign: "left"
    });
    services.forEach(([name, service]) => {
      const { x, y } = positions.get(name);
      const iconAsset = iconAssets.get(serviceIconSources.get(name));
      const details = composeCardDetails(service);
      skeleton.push({
        type: "rectangle", x, y, width: cardWidth, height: cardHeight,
        strokeColor: "#6685bd", backgroundColor: "#18263b", fillStyle: "solid",
        strokeWidth: 2, roundness: { type: 3 }
      });
      skeleton.push({ type: "line", x: x + 12, y: y + 41, width: cardWidth - 24, height: 0, points: [[0, 0], [cardWidth - 24, 0]], strokeColor: "#344b68", strokeWidth: 1 });
      addText(x + 16, y + 13, name, 20, "#f1f5ff", cardWidth - 76);
      details.forEach((detail, index) => addText(x + 16, y + 50 + index * 23, detail, 13, "#c1d1e9", cardWidth - 32));
      if (iconAsset) skeleton.push({
        type: "image", x: x + cardWidth - 43, y: y + 8,
        width: 28, height: 28, fileId: iconAsset.fileId, status: "saved", scale: [1, 1]
      });
    });
    // Resource membership is a real relationship: connect each network or named
    // volume to its members, with thin orthogonal paths behind the resource cards.
    resources.forEach((resource) => {
      const pos = layout.resourcePositions.get(resource.kind + ":" + resource.name);
      if (!pos) return;
      const resourceCenterX = pos.x + resourceWidth / 2;
      resource.members.forEach((member) => {
        const servicePos = positions.get(member);
        if (!servicePos) return;
        const startX = servicePos.x + cardWidth / 2;
        const startY = servicePos.y + cardHeight;
        const endY = pos.y;
        const midY = startY + Math.max(14, (endY - startY) / 2);
        skeleton.push({
          type: "line", x: startX, y: startY, width: resourceCenterX - startX, height: endY - startY,
          points: [[0, 0], [0, midY - startY], [resourceCenterX - startX, midY - startY], [resourceCenterX - startX, endY - startY]],
          strokeColor: resource.kind === "VOLUME" ? "#2dd4bf" : "#38bdf8", strokeWidth: 1.5, strokeStyle: resource.kind === "VOLUME" ? "solid" : "dashed"
        });
      });
    });
    resources.forEach((resource) => {
      const pos = layout.resourcePositions.get(resource.kind + ":" + resource.name);
      if (!pos) return;
      const { x, y } = pos;
      const accent = resource.kind === "VOLUME" ? "#2dd4bf" : "#38bdf8";
      skeleton.push({
        type: "rectangle", x, y, width: resourceWidth, height: resourceHeight,
        strokeColor: accent, backgroundColor: "#142b39",
        fillStyle: "solid", strokeWidth: 1, roundness: { type: 3 }
      });
      addText(x + 12, y + 9, resource.kind + " · " + resource.name, 13, "#e2f3ff", resourceWidth - 24);
      addText(x + 12, y + 35, resource.members.join(" · "), 12, "#a6c8da", resourceWidth - 24);
    });

    // Excalidraw inverts element colors in dark mode. Pre-invert our authored
    // palette so the visible diagram keeps its intended dark cards and light text.
    const invertHex = (value) => {
      if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return value;
      return "#" + [1, 3, 5].map((index) => (255 - parseInt(value.slice(index, index + 2), 16)).toString(16).padStart(2, "0")).join("");
    };
    if (api.getAppState?.().theme === "dark") {
      skeleton.forEach((element) => {
        if (element.type === "image") return;
        element.strokeColor = invertHex(element.strokeColor);
        element.backgroundColor = invertHex(element.backgroundColor);
      });
    }
    // Tag generated cards so the Smart Studio pill can recognise a Compose board.
    skeleton.forEach((element) => {
      element.customData = { ...(element.customData || {}), composeDiagram: true };
    });
    const elements = convertToExcalidrawElements(skeleton);
    api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    api.scrollToContent?.(elements, { fitToContent: true, animate: true });
    setDockerStudioOpen(false);
    showToast("Compose architecture diagram created. Select any element to edit it.");
  }, [collaborationCanEdit, showToast]);

  const moreToolsToggle = collaborationCanEdit ? (
    <MoreTools
      open={moreToolsOpen}
      anchor={moreToolsAnchor}
      position={positionMoreToolsButton}
      activateTool={activateMoreTool}
      openPanel={openPanel}
      toggle={togglePanel}
      canEdit={collaborationCanEdit}
      placement="header"
      onOpenKubernetesStudio={() => { togglePanel("more-tools"); setKubernetesStudioOpen(true); }}
      onOpenDockerComposeStudio={() => { togglePanel("more-tools"); setDockerStudioOpen(true); }}
      onOpenIconLibrary={() => { togglePanel("more-tools"); if (!libraryOpen) togglePanel("icon-library"); requestAnimationFrame(() => searchRef.current?.focus()); }}
    />
  ) : null;

  isZenModeRef.current = isZenMode;
  // Zen is for canvas tabs only: the Todo tab never shows the pill and can't enter Zen.
  const isTodoTabActive = String(activeWorkspaceTabId || "").startsWith("todo:");
  // Thinking Board is a React workspace on its own tab; the Excalidraw canvas stays mounted but hidden, like Todo.
  const activeThinkingTab = !isTodoTabActive && canvasTabsReady
    ? canvasTabs.find((tab) => tab.id === activeCanvasId && getWorkspaceTabMode(tab) === "thinking") || null
    : null;
  const isThinkingTabActive = Boolean(activeThinkingTab);
  // Markdown is a React workspace on its own tab too; the Excalidraw canvas stays mounted but hidden.
  const activeMarkdownTab = !isTodoTabActive && canvasTabsReady
    ? canvasTabs.find((tab) => tab.id === activeCanvasId && getWorkspaceTabMode(tab) === "markdown") || null
    : null;
  const isMarkdownTabActive = Boolean(activeMarkdownTab);

  /* ---- Open from Notion: a Markdown tab that stays in sync with a Notion page ---- */
  const [notionOpenDialog, setNotionOpenDialog] = useState(false);
  const notionLive = useNotionLiveSync({ tab: activeMarkdownTab, active: isMarkdownTabActive && !startupChooserOpen, onUpdateLive: updateNotionLive });
  const openNotionPageInTab = useCallback(({ title, markdown, notionLive: live }) => {
    const existing = findLiveTab(canvasTabsRef.current, live.pageId);
    if (existing) { selectWorkspaceTab(existing.id); showToast(`“${existing.name}” is already open.`); return; }
    createCanvasTab({ name: title, type: "markdown", markdownText: markdown, extra: { notionLive: live } });
  }, [canvasTabsRef, createCanvasTab, selectWorkspaceTab, showToast]);
  // A Notion page link clicked inside a synced document (sub-pages, linked pages) opens as its own synced tab.
  const notionLinkOpeningRef = useRef(false);
  const openNotionLinkInTab = useCallback(async (href) => {
    const match = /([0-9a-f]{32})(?:[?#].*)?$/i.exec(String(href || "").replace(/-/g, ""));
    if (!match) { window.open(href, "_blank", "noopener,noreferrer"); return; }
    const existing = findLiveTab(canvasTabsRef.current, match[1]);
    if (existing) { selectWorkspaceTab(existing.id); return; }
    if (notionLinkOpeningRef.current) return;
    notionLinkOpeningRef.current = true;
    showToast("Opening the page from Notion…");
    try {
      const opened = await notionClient.livePage(match[1]);
      const again = findLiveTab(canvasTabsRef.current, opened.pageId);
      if (again) { selectWorkspaceTab(again.id); return; }
      rememberOpened({ id: opened.pageId, title: opened.title, url: opened.url });
      createCanvasTab({ name: opened.title || "Untitled", type: "markdown", markdownText: opened.markdown || "", extra: { notionLive: createNotionLive(opened) } });
    } catch (error) {
      showToast(error?.code === "notion_page_not_accessible"
        ? "Sketchizi can't open that page: share it with Sketchizi in Notion first."
        : error?.message || "Could not open that Notion page.", "error");
    } finally {
      notionLinkOpeningRef.current = false;
    }
  }, [canvasTabsRef, createCanvasTab, selectWorkspaceTab, showToast]);
  // Web links in a synced document open in a new browser tab. Files stored in Notion (PDFs, attachments) have links
  // that expire after about an hour, so those get a fresh link first; the tab is opened right away so the browser
  // does not block it as a pop-up.
  const openExternalLinkFromNotion = useCallback((href) => {
    const match = /#sketchizi-block=([0-9a-f]{32})$/i.exec(href || "");
    if (!match) { window.open(href, "_blank", "noopener,noreferrer"); return; }
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    notionClient.liveFile(match[1])
      .then(({ url }) => { if (tab) tab.location.replace(url); else window.open(url, "_blank", "noopener,noreferrer"); })
      .catch((error) => {
        const fallback = href.replace(/#sketchizi-block=[0-9a-f]{32}$/i, "");
        if (tab) tab.location.replace(fallback);
        showToast(error?.message ? `Couldn't refresh the file link: ${error.message}` : "Couldn't refresh the file link.", "error");
      });
  }, [showToast]);
  const createCanvasTabOrOpenNotion = useCallback((options) => {
    if (options?.type === "notion-open") { setNotionOpenDialog(true); return null; }
    return createCanvasTab(options);
  }, [createCanvasTab]);

  /* ---- what AI Ask reads on this tab ---- */
  const aiTabMode = isTodoTabActive ? "todo" : canvasTabsReady ? getWorkspaceTabMode(canvasTabs.find((tab) => tab.id === activeCanvasId)) : canvasPageContext.mode === "pages" ? "pages" : "canvas";
  const getAiTabContent = useCallback(() => {
    if (aiTabMode === "todo") return { tasks: taskStore.getState() };
    if (activeThinkingTab) return { board: activeThinkingTab.thinkingBoard };
    // The open editor can be ahead of the saved copy.
    if (activeMarkdownTab) return { title: activeMarkdownTab.name, markdown: getMarkdownEditor()?.getText() ?? activeMarkdownTab.markdownDoc?.text ?? "" };
    return {};
  }, [aiTabMode, activeThinkingTab, activeMarkdownTab]);

  /* ---- links between tabs ("Link to…", click-through, backlinks) ---- */
  // The active Markdown editor keeps unsaved text in its own state, so the picker reads that instead of the saved copy.
  const linkPickerTabs = useMemo(() => {
    const editor = linkPickerOpen && isMarkdownTabActive ? getMarkdownEditor() : null;
    if (!editor) return canvasTabs;
    return canvasTabs.map((tab) => tab.id === activeMarkdownTab.id ? { ...tab, markdownDoc: { ...tab.markdownDoc, text: editor.getText() } } : tab);
  }, [canvasTabs, linkPickerOpen, linkPickerTick, isMarkdownTabActive, activeMarkdownTab]); // eslint-disable-line react-hooks/exhaustive-deps
  const linkIndex = useMemo(() => buildLinkIndex(canvasTabs), [canvasTabs]);
  const markdownBacklinks = useMemo(() => {
    if (!activeMarkdownTab) return null;
    const seen = new Set();
    const items = [];
    for (const link of backlinksFor(linkIndex, activeMarkdownTab.id)) {
      if (link.sourceTabId === activeMarkdownTab.id || seen.has(link.sourceTabId)) continue;
      seen.add(link.sourceTabId);
      const source = canvasTabs.find((tab) => tab.id === link.sourceTabId);
      items.push({ key: link.sourceTabId, label: source?.name || "Untitled", address: buildLinkAddress(link.sourceTabId) });
    }
    return items;
  }, [linkIndex, canvasTabs, activeMarkdownTab]);
  const linkStatusFor = useCallback((href) => {
    const status = resolveStatus(canvasTabs, href);
    const parsed = parseLinkAddress(href);
    const editor = getMarkdownEditor();
    if (status === "missing-part" && parsed?.part?.kind === "block" && editor && parsed.tabId === activeCanvasIdRef.current) {
      return readAnchors(editor.getText()).has(parsed.part.id) ? "ok" : status; // unsaved anchor in the open editor
    }
    return status;
  }, [canvasTabs]); // eslint-disable-line react-hooks/exhaustive-deps

  const revealPart = useCallback((tabId, part) => {
    if (!part) return;
    if (part.kind === "block") {
      const editor = getMarkdownEditor();
      if (editor && activeCanvasIdRef.current === tabId) editor.reveal(part); else setPendingReveal(part, tabId);
      return;
    }
    if (part.kind === "card") { // the thinking board mounts after the tab switch, so wait for the card to appear
      let tries = 0;
      const timer = window.setInterval(() => {
        tries += 1;
        const el = document.querySelector(`[data-card="${part.id}"]`);
        if (el) { window.clearInterval(timer); flashElement(el); } else if (tries > 20) window.clearInterval(timer);
      }, 150);
      return;
    }
    if (part.kind === "el") {
      let tries = 0;
      const timer = window.setInterval(() => {
        tries += 1;
        const api = apiRef.current;
        const el = api?.getSceneElements?.().find((e) => e.id === part.id && !e.isDeleted);
        if (el && activeCanvasIdRef.current === tabId) {
          window.clearInterval(timer);
          api.updateScene({ appState: { selectedElementIds: { [el.id]: true } } });
          api.scrollToContent(el, { animate: true, fitToViewport: false });
        } else if (tries > 20) window.clearInterval(timer);
      }, 150);
    }
  }, []);

  const openSketchiziLink = useCallback((href) => {
    const parsed = parseLinkAddress(href);
    if (!parsed) return;
    const status = linkStatusFor(href);
    if (status === "missing-tab") { showToast("That tab no longer exists.", "error"); return; }
    if (status === "missing-part") { showToast("The linked part was deleted. Opening the tab instead.", "error"); }
    const target = canvasTabs.find((tab) => tab.id === parsed.tabId);
    const targetIsCanvas = target && !target.isTodoTab && !["markdown", "thinking"].includes(target.type || target.mode);
    // With the split view open next to a document, links to a canvas show up in the right pane instead of leaving the doc.
    if (splitOpen && isMarkdownTabActive && targetIsCanvas) {
      setSplitTarget({ tabId: parsed.tabId, elementId: status === "ok" && parsed.part?.kind === "el" ? parsed.part.id : null });
      return;
    }
    if (activeCanvasIdRef.current !== parsed.tabId) selectWorkspaceTab(parsed.tabId);
    if (status === "ok") revealPart(parsed.tabId, parsed.part);
  }, [canvasTabs, linkStatusFor, revealPart, selectWorkspaceTab, showToast, splitOpen, isMarkdownTabActive]);

  // "Open the document in Sketchizi" links published to Notion (see notionLinkParams.js):
  //  - ?sketchiziTab=<id> opens that tab when this browser has it (the browser that published the document);
  //  - otherwise ?notionPage=<id> opens the Notion page itself as a synced Sketchizi document, in any browser, for
  //    anyone whose Notion connection can see the page. Sign-in and Notion connect return here with the link intact.
  useEffect(() => {
    if (!canvasTabsReady) return;
    const link = readNotionOpenLink(window.location.href);
    if (!link) return;
    const clearLink = () => {
      window.history.replaceState(window.history.state, "", stripNotionOpenLink(window.location.href));
    };
    if (link.tabId && canvasTabs.some((tab) => tab.id === link.tabId)) {
      clearLink();
      openSketchiziLink(`sketchizi://tab/${link.tabId}`);
      return;
    }
    if (!link.pageId) {
      clearLink();
      if (link.tabId) showToast("That document is stored in another browser. Update it to Notion again from Sketchizi so its link opens anywhere.", "error");
      return;
    }
    const existing = findLiveTab(canvasTabs, link.pageId);
    if (existing) { clearLink(); selectWorkspaceTab(existing.id); return; }
    let cancelled = false;
    showToast("Opening the page from Notion…");
    notionClient.livePage(link.pageId).then((opened) => {
      if (cancelled) return;
      clearLink();
      const again = findLiveTab(canvasTabsRef.current, opened.pageId);
      if (again) { selectWorkspaceTab(again.id); return; }
      rememberOpened({ id: opened.pageId, title: opened.title, url: opened.url });
      createCanvasTab({ name: opened.title || "Untitled", type: "markdown", markdownText: opened.markdown || "", extra: { notionLive: createNotionLive(opened) } });
    }).catch((error) => {
      if (cancelled) return;
      const next = notionOpenFailure(error);
      if (next.action === "sign-in") {
        // Keep the link in the address: signing in returns here and the page opens.
        window.dispatchEvent(new CustomEvent("sketchizi:auth-required", {
          detail: { message: next.message, returnTo: window.location.pathname + window.location.search + window.location.hash },
        }));
        return;
      }
      if (next.action === "connect") {
        // Keep the link: Notion's Connect returns to this address and the page opens.
        showToast(next.message);
        setNotionOpenDialog(true);
        return;
      }
      clearLink();
      showToast(next.message, "error");
    });
    return () => { cancelled = true; };
  }, [canvasTabsReady]); // eslint-disable-line react-hooks/exhaustive-deps -- once, after the tabs are restored

  const addLinkToElement = useCallback((elementId, address) => {
    const api = apiRef.current;
    if (!api) return false;
    const all = api.getSceneElementsIncludingDeleted();
    const current = all.find((e) => e.id === elementId && !e.isDeleted);
    if (!current) return false;
    const existing = Array.isArray(current.customData?.links) ? current.customData.links : [];
    if (existing.includes(address)) return true;
    const updated = newElementWith(current, { customData: { ...current.customData, links: [...existing, address] } });
    api.updateScene({ elements: all.map((e) => (e.id === current.id ? updated : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    return true;
  }, []);

  const pickLinkTarget = useCallback((row) => {
    setLinkPickerOpen(false);
    const { action } = row;
    const editor = getMarkdownEditor();
    const label = row.label.replace(/^[¶‹/› ]+/, "");

    // Embedding a canvas diagram in a document: the editor asked for an address, so hand it over.
    if (linkPickerMode === "diagram") {
      const pick = diagramPickRef.current;
      diagramPickRef.current = null;
      if (action.type === "link" && pick) pick(buildLinkAddress(action.tabId, action.part?.kind === "el" ? action.part : null));
      else if (action.type === "create" && pick) {
        // No canvas to embed yet: make one in the background so the document stays open, embed it, and say where it is.
        const id = createCanvasTab({ name: action.name || undefined, type: "canvas", activate: false });
        if (!id) return;
        pick(buildLinkAddress(id));
        showToast(`Created ${action.name ? `“${action.name}”` : "a new canvas"} and embedded it. Open it from the diagram to draw.`, "success");
      }
      return;
    }

    if (action.type === "create") { // make the tab, then link to it from wherever the caret or the selected shape was
      const id = createCanvasTab({ name: action.name, type: "markdown" });
      if (!id) return;
      const address = buildLinkAddress(id);
      if (linkFromEditorRef.current && editor?.insertLink(address, action.name)) showToast(`Created “${action.name}” and linked to it`, "success");
      return;
    }

    let part = action.part?.id ? action.part : null;
    if (action.part?.kind === "block" && !action.part.id) { // linking to a block for the first time: give it an anchor
      const target = canvasTabs.find((tab) => tab.id === action.tabId);
      let anchorId = "";
      if (editor && activeCanvasIdRef.current === action.tabId) anchorId = editor.anchorLine(action.part.line);
      else if (target?.markdownDoc) {
        const res = ensureAnchor(target.markdownDoc.text ?? "", action.part.line);
        anchorId = res.id;
        if (res.changed) updateMarkdownDoc(target.id, withMarkdownText(target.markdownDoc, res.text));
      }
      part = anchorId ? { kind: "block", id: anchorId } : null;
    }
    const address = buildLinkAddress(action.tabId, part);

    if (linkFromEditorRef.current && editor?.insertLink(address, label)) { showToast("Link inserted", "success"); return; }
    if (linkFromElementRef.current && addLinkToElement(linkFromElementRef.current, address)) { showToast("Shape linked", "success"); return; }
    selectWorkspaceTab(action.tabId); // not typing in a document or holding a shape: open the target and copy the link
    revealPart(action.tabId, part);
    navigator.clipboard?.writeText(toMarkdownLink(label, address)).then(() => showToast("Link copied", "success"), () => {});
  }, [canvasTabs, createCanvasTab, linkPickerMode, addLinkToElement, revealPart, selectWorkspaceTab, showToast, updateMarkdownDoc]);

  // The link host: how overlays deep in the tree (canvas pills, diagram embeds, the split pane) read tabs and open links.
  const linkHostRef = useRef({});
  // Pull a document's saved diagram picture out as an editable canvas, even when its source canvas is long gone.
  // Returns the new canvas's id (or null), so a frozen diagram can be linked to the canvas made from it.
  const openSvgAsCanvas = useCallback(async ({ svg, name }, { asCopy = true } = {}) => {
    try {
      const scene = await sceneFromEmbedSvg(svg);
      const id = openSceneAsNewCanvas({ name, scene, asCopy });
      if (!id) throw new Error("empty scene");
      if (!scene.editable) showToast("Opened as an image: this picture was saved before editable data was kept", "info");
      return id;
    } catch { showToast("Could not open this diagram as a canvas", "error"); return null; }
  }, [openSceneAsNewCanvas, showToast]);
  linkHostRef.current = { openSvgAsCanvas, tabs: canvasTabs, open: openSketchiziLink, closed: closedTabs, reopenClosed: reopenClosedTab };
  useEffect(() => setLinkHost({
    getTabs: () => linkHostRef.current.tabs,
    // Archived copy of a closed tab, so an embed can still draw it (and offer Restore) after the tab is gone.
    openSvgAsCanvas: (picture, options) => linkHostRef.current.openSvgAsCanvas(picture, options),
    getClosedTab: (tabId) => findClosedByOriginalId(linkHostRef.current.closed, tabId),
    reopenClosed: (closedId) => linkHostRef.current.reopenClosed(closedId),
    describe: (address) => describeAddress(linkHostRef.current.tabs, address),
    open: (address) => linkHostRef.current.open(address),
    openDiagramPicker: (onPick) => openLinkPickerNow("diagram", onPick),
  }), [openLinkPickerNow]);
  useEffect(() => { notifyLinkHost(); }, [canvasTabs, closedTabs]);
  const markdownDocForSave = activeMarkdownTab?.markdownDoc || null;
  const markdownSaveTabId = activeMarkdownTab?.id || "";
  const lastMarkdownSavedRef = useRef(null);
  useEffect(() => {
    if (!markdownDocForSave) return;
    if (lastMarkdownSavedRef.current?.tabId !== markdownSaveTabId) {
      lastMarkdownSavedRef.current = { tabId: markdownSaveTabId, doc: markdownDocForSave };
      return;
    }
    if (lastMarkdownSavedRef.current.doc === markdownDocForSave) return;
    lastMarkdownSavedRef.current = { tabId: markdownSaveTabId, doc: markdownDocForSave };
    saveMarkdownDocToCloud(markdownSaveTabId, markdownDocForSave);
  }, [markdownDocForSave, markdownSaveTabId, saveMarkdownDocToCloud]);
  // Thinking Board edits live on the tab, so push them to the active cloud session (Postgres / Neon / remote) here.
  const thinkingBoardForSave = activeThinkingTab?.thinkingBoard || null;
  const thinkingBoardSaveTabId = activeThinkingTab?.id || "";
  const lastThinkingSavedRef = useRef(null);
  useEffect(() => {
    if (!thinkingBoardForSave) return;
    // First run after switching to a board only records it; saving starts with the next real edit.
    if (lastThinkingSavedRef.current?.tabId !== thinkingBoardSaveTabId) {
      lastThinkingSavedRef.current = { tabId: thinkingBoardSaveTabId, board: thinkingBoardForSave };
      return;
    }
    if (lastThinkingSavedRef.current.board === thinkingBoardForSave) return;
    lastThinkingSavedRef.current = { tabId: thinkingBoardSaveTabId, board: thinkingBoardForSave };
    saveThinkingBoardToCloud(thinkingBoardSaveTabId, thinkingBoardForSave);
  }, [thinkingBoardForSave, thinkingBoardSaveTabId, saveThinkingBoardToCloud]);
  const isTodoTabActiveRef = useRef(false);
  const toggleAiAskRef = useRef(toggleAiAsk);
  toggleAiAskRef.current = toggleAiAsk;
  isTodoTabActiveRef.current = isTodoTabActive;
  const toggleZenMode = useCallback(() => { if (!isTodoTabActiveRef.current) setIsZenMode((value) => !value); }, []);
  useEffect(() => { if (isTodoTabActive) setIsZenMode(false); }, [isTodoTabActive]);

  // The startup chooser and full-screen design catalog are canvas-free
  // surfaces even while an existing canvas remains mounted underneath them.
  const isWelcomeOrDashboardOpen = Boolean(
    startupChooserOpen ||
    designStudioOpen ||
    (canvasTabsReady && canvasTabs.length === 0) ||
    !hasMountableCanvas({ tabs: canvasTabs, activeCanvasId })
  );

  useEffect(() => {
    if (!isWelcomeOrDashboardOpen) return undefined;

    // Tear down transient canvas UI before the welcome surface takes focus.
    closeNativeMenu();
    closeCommandPalette();
    closeLeftPanel();
    closePanel("properties");
    closePanel("shortcuts");
    setMinimapOpen(false);
    apiRef.current?.setActiveTool?.({ type: "selection" });
    window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool"));
    return undefined;
  }, [isWelcomeOrDashboardOpen, closeNativeMenu, closeCommandPalette, closeLeftPanel, closePanel]);

  useEffect(() => {
    if (!isWelcomeOrDashboardOpen) return undefined;

    // Excalidraw listens globally for single-key tool shortcuts. Stop those
    // shortcuts at the window capture phase while the welcome UI is active,
    // without interfering with typing or Tab navigation inside the UI.
    const toolShortcuts = new Set([
      "r", "v", "p", "o", "d", "t", "a", "l", "h", "i", "f", "e", "k",
      "1", "2", "3", "4", "5", "6", "7", "8", "9",
    ]);
    const getWelcomeSurface = () => document.querySelector(".startup-canvas-chooser, .design-studio-screen");
    const focusableSelector = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";
    const handleWelcomeKeyDown = (event) => {
      const target = event.target;
      const isEditingText = target instanceof Element && target.closest("input, textarea, select, [contenteditable='true'], [role='textbox'], .monaco-editor, .cm-editor");

      if (event.key === "Tab") {
        // The sign-in dialog is portaled to <body>, outside the welcome surface: don't pull focus back out of it.
        if (target instanceof Element && target.closest(".auth-dialog-backdrop")) return;
        const surface = getWelcomeSurface();
        if (!surface) return;
        const focusable = Array.from(surface.querySelectorAll(focusableSelector))
          .filter((element) => element.getClientRects().length > 0 && !element.hasAttribute("inert"));
        if (!focusable.length) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (!surface.contains(active) || active === first)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (!surface.contains(active) || active === last)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }

      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || isEditingText) return;
      if (!toolShortcuts.has(String(event.key || "").toLowerCase())) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
    };
    const focusFrame = window.requestAnimationFrame(() => {
      const surface = getWelcomeSurface();
      surface?.querySelector(focusableSelector)?.focus({ preventScroll: true });
    });
    window.addEventListener("keydown", handleWelcomeKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", handleWelcomeKeyDown, true);
    };
  }, [isWelcomeOrDashboardOpen]);

  // Tabs finishing their restore after the empty-scene check already opened the chooser: close it. A chooser a person
  // opened on purpose ("New" from a tab) is never auto-closed.
  tabsReadyRef.current = Boolean(canvasTabsReady);
  hasOpenTabsRef.current = canvasTabsReady && canvasTabs.length > 0;

  // Ctrl/Cmd+W closes the active Sketchizi tab; with none left the browser gets the key (see closeTabShortcut.js).
  const closeShortcutStateRef = useRef(null);
  closeShortcutStateRef.current = {
    ready: Boolean(canvasTabsReady), tabs: canvasTabs, activeId: activeWorkspaceTabId, prompt: closeTabPrompt,
    closeCanvasTab, closeTodoTab, performCloseCanvasTab, setCloseTabPrompt, closedTabs, reopenClosedTab,
  };
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented) return;
      const state = closeShortcutStateRef.current;
      if (isReopenTabShortcut(event)) {
        // Ctrl/Cmd+Shift+T: reopen the last closed tab. With nothing to reopen the browser keeps its own shortcut.
        const closedId = latestClosedTabId(state.closedTabs);
        if (!closedId) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) state.reopenClosedTab(closedId);
        return;
      }
      if (!isCloseTabShortcut(event)) return;
      const decision = decideCloseTabShortcut(state);
      if (decision.action === "browser") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return; // holding the keys must not close every tab in one go
      if (decision.action === "close") state.closeCanvasTab(decision.tabId);
      else if (decision.action === "close-todo") state.closeTodoTab(decision.canvasId);
      else if (decision.action === "close-keep") { state.setCloseTabPrompt?.(null); state.performCloseCanvasTab(decision.tabId); }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  useEffect(() => {
    if (!startupChooserOpen || !startupAutoOpenRef.current || !hasOpenTabsRef.current) return;
    startupChoiceMadeRef.current = true;
    startupAutoOpenRef.current = false;
    setStartupChooserOpen(false);
  }, [startupChooserOpen, canvasTabsReady, canvasTabs.length]);

  // No open tab always means the welcome page, however the last one went away; otherwise the window would stay empty.
  const nothingOpen = sketchReady && canvasTabsReady && canvasTabs.length === 0;
  useEffect(() => {
    if (!nothingOpen || startupChooserOpen || designStudioOpen) return;
    startupChoiceMadeRef.current = false;
    setStartupChooserOpen(true);
  }, [nothingOpen, startupChooserOpen, designStudioOpen]);

  // Each time the welcome screen opens it starts unfiltered.
  useEffect(() => {
    if (!startupChooserOpen) return;
    setWelcomeCategory("all");
    setWelcomeQuery("");
  }, [startupChooserOpen]);

  // While the welcome screen is open, Ctrl/Cmd+K focuses its search box (the command palette has nothing to act on
  // yet). Window capture runs before the palette's document listener; it is detached once a canvas is chosen.
  useEffect(() => {
    if (!startupChooserOpen) return undefined;
    const onKeyDown = (event) => {
      if (!isCommandPaletteShortcut(event) || !welcomeSearchRef.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      welcomeSearchRef.current.focus();
      welcomeSearchRef.current.select();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [startupChooserOpen]);

  // "Start with" opened over an existing tab (e.g. from the Thinking Board) needs a way back that is not a new canvas.
  useEffect(() => {
    if (!startupChooserOpen || canvasTabs.length === 0) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      event.stopPropagation();
      startupChoiceMadeRef.current = true;
      setStartupChooserOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [startupChooserOpen, canvasTabs.length]);

  useEffect(() => registerExportStudioShortcut({ openExportStudio: () => setExportStudioOpen(true) }), []);

  useEffect(() => {
    const onKeyDown = (event) => {
      const isAiShortcut = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.code === "KeyA" || String(event.key).toLowerCase() === "a");
      if (isAiShortcut) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        toggleAiAskRef.current?.();
        return;
      }
      const isZenShortcut = event.altKey && !event.ctrlKey && !event.metaKey && (event.code === "KeyZ" || String(event.key).toLowerCase() === "z");
      if (isZenShortcut) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        if (!isTodoTabActiveRef.current) setIsZenMode((value) => !value);
        return;
      }
    };
    const onToggleRequest = () => { if (!isTodoTabActiveRef.current) setIsZenMode((value) => !value); };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("sketchizi:toggle-zen", onToggleRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("sketchizi:toggle-zen", onToggleRequest);
    };
  }, []);
  useEffect(() => {
    // The Map is hidden in Zen Mode: drop any pin, including one requested
    // while Zen is active (M key, command palette).
    if (isZenMode && minimapOpen) setMinimapOpen(false);
  }, [isZenMode, minimapOpen]);
  useEffect(() => {
    // Keep Excalidraw's own chrome in step with the HUD Zen state.
    apiRef.current?.updateScene?.({ appState: { zenModeEnabled: isZenMode } });
  }, [isZenMode, activeCanvasId]);

  // A stable object, so the canvas does not see a "new" page context on every App render.
  const activeCanvasPageMode = (canvasTabsReady ? getWorkspaceTabMode(canvasTabs.find((tab) => tab.id === activeCanvasId)) : canvasPageContext.mode) === "pages" ? "pages" : "infinite";
  const activeCanvasPageContext = useMemo(
    () => ({ ...canvasPageContext, mode: activeCanvasPageMode }),
    [canvasPageContext, activeCanvasPageMode],
  );

  // The editor starts with the open tab's own drawing: the last-saved sketch can belong to another tab, and the editor
  // reads its first scene a moment after starting.
  const startupTab = startupTabs?.stored?.length ? canvasTabs.find((tab) => tab.id === activeCanvasId) : null;
  const startupSketch = startupTab ? startupTab.snapshot : savedSketch;

  // Wait for the saved tabs too (a local read): drawing a stand-in "Canvas 1" first meant starting the editor twice.
  if (!sketchReady || !startupTabs) {
    return (
      <div className={isDarkTheme ? "app theme-dark" : "app theme-light"}>
        <div className="sketch-restore-screen" aria-live="polite">
          <div className="sketch-restore-card">
            <div className="sketch-restore-mark"><img src="/sketchizi-logo.svg" alt="Sketchizi" /></div>
            <div className="sketch-restore-title">Sketchizi</div>
            <div className="sketch-restore-text">Restoring your sketch…</div>
          </div>
        </div>
      </div>
    );
  }

  // The floating icon drawer must escape the mobile workspace's z-index: 0
  // stacking context so header controls cannot intercept its menu or rows.
  const libraryOverlayHost = typeof document === "undefined" ? null : document.querySelector(".app");

  // No open tab means no canvas: the welcome chooser owns the screen.
  const canvasMounted = hasMountableCanvas({ tabs: canvasTabs, activeCanvasId });
  const noOpenCanvas = canvasTabsReady && canvasTabs.length === 0;

  return (
    <div className={`${isDarkTheme ? "app theme-dark" : "app theme-light"} ${legacyPanelClasses.join(" ")} ${nativeMenuOpen ? "native-menu-open" : ""} ${aiAskOpen ? "ai-ask-open" : ""} ${isZenMode ? "is-zen-mode" : ""} ${startupChooserOpen ? "startup-chooser-active" : ""} ${isThinkingTabActive ? "is-thinking-active" : ""} ${isMarkdownTabActive ? "is-markdown-active" : ""} ${isMarkdownTabActive && splitOpen ? "is-md-split" : ""} canvas-first-header sk-compact-hud`} data-theme={isDarkTheme ? "dark" : "light"} data-welcome-open={isWelcomeOrDashboardOpen ? "true" : "false"} data-open-panel={activeLeftPanel === "iconLibrary" ? "icon-library" : activeRightPanel === "properties" ? "properties" : activeTransientPanel || "none"} data-left-panel={activeLeftPanel || "none"} data-right-panel={activeRightPanel || "none"}>
      {cloudSessionRef.current.active && !cloudDetached && <div className={`cloud-editor-save-status cloud-editor-save-status-${cloudSaveState.state}`} hidden={cloudSaveState.state === "conflict" && cloudConflictDismissed} role={["error", "conflict"].includes(cloudSaveState.state) ? "alert" : "status"}>
        <span className="cloud-editor-save-status-text">{(() => { const target = activeStorageMode === "custom_postgres" ? "Postgres" : "Saved Files"; return cloudSaveState.state === "loading" ? `Loading from ${target}…` : cloudSaveState.state === "pending" || cloudSaveState.state === "saving" ? `Saving to ${target}…` : cloudSaveState.state === "saved" ? `Saved to ${target}` : cloudSaveState.state === "error" && cloudSaveState.retryable ? `Can't reach ${target} — your edits are kept in this browser. ${cloudSaveState.error}` : ["error", "conflict"].includes(cloudSaveState.state) ? cloudSaveState.error : ""; })()}</span>
        <span className="cloud-editor-save-status-actions">
          {cloudSaveState.state === "error" && <>
            <button type="button" className="is-primary" onClick={async () => {
              const api = apiRef.current;
              if (!api) return;
              // Self-healing: get a brand-new security token first, then save. A failure here is
              // not fatal; the save pipeline retries the token once more on its own.
              try { await forceRefreshCsrfToken(); } catch { /* the save below surfaces any real failure */ }
              queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [], api.getAppState?.() || {});
            }}>Retry save</button>
            <button type="button" onClick={downloadRecoveryBackup}>Download backup</button>
          </>}
          {cloudSaveState.state === "conflict" && <>
            <button type="button" className="is-primary" onClick={() => window.location.reload()}>Reload latest version</button>
            <button type="button" onClick={downloadRecoveryBackup}>Download backup</button>
            <button type="button" onClick={() => setCloudConflictDismissed(true)}>Dismiss</button>
          </>}
          <button type="button" onClick={openDashboard} aria-label="Open Dashboard">Dashboard</button>
        </span>
      </div>}
      <DesktopAppHeader
        getElementCount={() => (apiRef.current?.getSceneElements?.() || []).length}
        commands={commands}
        gridEnabled={gridEnabled}
        gridStyle={gridStyle}
        canvasAppearance={canvasAppearance}
        onCanvasAppearanceChange={handleCanvasAppearanceChange}
        onToggleGrid={toggleGrid}
        workspaceMode={canvasTabsReady ? getWorkspaceTabMode(canvasTabs.find(tab => tab.id === activeCanvasId)) : canvasPageContext.mode}
        canvasMode={canvasPageContext.mode}
        onGridStyleChange={setGridStyle}
        openCommandPalette={commandPalette.openCommandPalette}
        onOpenWorkspaceDiagram={openWorkspaceDiagram}
        onCreateWorkspaceChapter={createWorkspaceChapter}
        activeCloudProjectId={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.projectId || cloudProjectId || "") : ""}
        activeCloudDiagramId={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.diagramId || cloudDiagramId || "") : ""}
        onBeforeOpenPanel={closeNativeMenu}
        startCollaboration={startCollaboration}
        collaborationActive={Boolean(collaborationRoom && collaborationStatus !== "disconnected")}
        collaborationCreationState={collaboration.collaborationCreationState}
        collaborationCreationError={collaborationError}
        nativeMenuOpen={nativeMenuOpen}
        toggleNativeMenu={toggleNativeMenu}
        createCollaboration={createCollaboration}
        dismissCollaborationCreationFailure={collaboration.dismissCollaborationCreationFailure}
        setThemeMode={setThemeMode}
        themeMode={themeMode}
        canvasApi={apiRef.current}
        aiAskOpen={aiAskOpen}
        onToggleAiAsk={toggleAiAsk}
        onPageContextChange={handlePageContextChange}
        onWorkspaceModeChange={handleWorkspaceModeChange}
        onDeleteOnlyPage={handleDeleteOnlyPagesNotebook}
        canEditCanvas={collaborationCanEdit}
        isDarkTheme={isDarkTheme}
        saveStatus={saveStatus}
        currentDocumentName={cloudSessionRef.current.active && !cloudDetached ? cloudDocumentName : (currentFile?.name || "Untitled drawing")}
        currentDocumentDirty={documentDirty}
        onRenameDocument={renameActiveDocument}
        currentDocumentFileBacked={Boolean(currentFile?.handle)}
        onSaveNow={retryLocalSave}
        onSaveToFile={() => fileActionsRef.current.saveCurrentDrawing?.()}
        onSaveAs={() => fileActionsRef.current.saveDrawingAs?.()}
        isCloudDocument={Boolean(cloudSessionRef.current.active && !cloudDetached)}
        onSaveToCloud={() => cloudSessionRef.current.active && !cloudDetachedRef.current ? saveCloudDiagramNow() : setCloudSaveDialogOpen(true)}
        cloudSaveState={cloudSaveState.state}
        cloudSaveRetryable={Boolean(cloudSaveState.retryable)}
        cloudSaveRetryAt={cloudSaveState.retryAt || 0}
        chapterNav={chapterNav}
        onNavigateChapter={navigateToChapter}
        onDownloadRecoveryBackup={downloadRecoveryBackup}
        onDownloadCanvas={downloadCanvasFile}
        onOpenExportStudio={() => setExportStudioOpen(true)}
        onOpenTemplates={() => setDesignStudioOpen(true)}
        onOpenByodbModal={() => setByodbModalOpen(true)}
        onToggleMinimap={() => setMinimapOpen((o) => !o)}
        minimapOpen={minimapOpen}
        isZenMode={isZenMode}
        canvasTabs={canvasTabs.map((tab) => { const type = getWorkspaceTabMode(tab, activeCanvasId, canvasPageContext.mode); return { ...tab, type, syncMeta: getTabCloudMeta(tab, tab.id === activeCanvasId ? { dirty: documentDirty, cloudSaveState } : null) }; }).flatMap((tab) => tab.todoTabOpen ? [tab, { id: `todo:${tab.id}`, name: "Todo", isTodoTab: true, canvasId: tab.id, type: "canvas", badgeCount: openTaskCount }] : [tab])}
        activeCanvasId={activeWorkspaceTabId}
        canvasId={activeCanvasId}
        canvasStartDate={canvasTabs.find((tab) => tab.id === activeCanvasId)?.startDate || getLocalDateString()}
        canvasOriginalDate={canvasTabs.find((tab) => tab.id === activeCanvasId)?.createdDate}
        canvasActivityKey={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.diagramId || cloudDiagramId || activeCanvasId) : activeCanvasId}
        canvasTitle={cloudSessionRef.current.active && !cloudDetached ? cloudDocumentName : (canvasTabs.find((tab) => tab.id === activeCanvasId)?.name || "")}
        onCanvasStartDateChange={updateActiveCanvasStartDate}
        canvasDateDisabled={!collaborationCanEdit}
        onSelectCanvasTab={selectWorkspaceTab}
        onCloseTodoTab={closeTodoTab}
        onCreateCanvasTab={createCanvasTabOrOpenNotion}
        onReorderCanvasTabs={reorderCanvasTabs}
        onTogglePinCanvasTab={togglePinCanvasTab}
        tabSwitcher={tabSwitcher}
        onCloseCanvasTab={closeCanvasTab}
        closedTabs={closedTabs}
        onReopenClosedTab={reopenClosedTab}
        onDeleteClosedTab={deleteClosedTab}
        onClearClosedTabs={clearClosedTabs}
        moreToolsToggle={moreToolsToggle}
        libraryToggle={collaborationCanEdit ? (
          <button
            className={libraryOpen ? "library-toggle desktop-app-library-toggle active" : "library-toggle desktop-app-library-toggle"}
            onClick={() => {
              const nextOpen = !libraryOpen;
              togglePanel("icon-library");
              if (nextOpen) requestAnimationFrame(() => searchRef.current?.focus());
            }}
            type="button"
            aria-label={libraryOpen ? "Close icon library" : "Open icon library"}
            title={libraryOpen ? "Close Icon Library" : "Open Icon Library"}
            aria-expanded={libraryOpen}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z" />
              <path d="M4 5.5v16" />
              <path d="M8 7h8" />
              <path d="M8 11h8" />
            </svg>
          </button>
        ) : null}
      >

      </DesktopAppHeader>

      <div className={`desktop-workspace ${collaborationCanEdit ? "desktop-workspace-editable" : "desktop-workspace-viewer"} ${libraryOpen ? "desktop-workspace-library-open" : "desktop-workspace-library-closed"} ${propertiesOpen ? "desktop-workspace-context-open" : "desktop-workspace-context-closed"}`}>
        {libraryOverlayHost && createPortal(
          <aside className={`desktop-resources-region sk-icon-library-portal-host ${libraryPresence.present ? "mobile-resource-open" : "mobile-resource-closed"}`} data-edge="left" data-edge-motion={libraryPresence.phase} aria-label="Resources">
          {collaborationCanEdit && (
            <IconLibraryPanel
              open={libraryPresence.present}
              searchRef={searchRef} search={search} setSearch={setSearch} initialSource={iconLibraryInitialSource}
              activeCategory={activeCategory} setActiveCategory={setActiveCategory} activeAwsCategory={activeAwsCategory} setActiveAwsCategory={setActiveAwsCategory} activeKubernetesCategory={activeKubernetesCategory} setActiveKubernetesCategory={setActiveKubernetesCategory}
              favorites={favorites} recentIcons={recentIcons} eraserCatalog={eraserCatalog}
              eraserSyncing={eraserSyncing} eraserSyncProgress={eraserSyncProgress}
              eraserSyncError={eraserSyncError} syncEraserLibrary={syncEraserLibrary} eraserCachedCount={eraserCachedCount}
              connectionMode={connectionMode} activateArrowTool={activateArrowTool}
              activateSelectionTool={activateSelectionTool} remoteLoading={remoteLoading}
              visibleIcons={visibleIcons} umlIcons={umlIcons} mindMapIcons={mindMapIcons} networkingIcons={networkingIcons} awsIcons={awsIcons} awsCategories={awsCategories} awsCategoryCounts={awsCategoryCounts} awsCategoryRepresentatives={awsCategoryRepresentatives} awsCatalogLogo={AWS_CATALOG_LOGO} awsCatalogLogoDark={AWS_CATALOG_LOGO_DARK} kubernetesIcons={kubernetesIcons} kubernetesCategories={kubernetesCategories} kubernetesCategoryCounts={kubernetesCategoryCounts} kubernetesCategoryRepresentatives={kubernetesCategoryRepresentatives} iconDisplayLimit={iconDisplayLimit}
              setIconDisplayLimit={setIconDisplayLimit} iconListRef={iconListRef}
              draggingIcon={draggingIcon} handleIconClick={iconAssignmentTarget ? assignSystemDesignNodeIcon : handleIconClick}
              assignmentMode={Boolean(iconAssignmentTarget)} assignmentTargetLabel={iconAssignmentTarget?.nodeLabel || ""} onCancelAssignment={closeIconLibrary}
              handleIconPointerDown={handleIconPointerDown} handleIconMouseDown={handleIconMouseDown} handleDragStart={handleDragStart} createStarterMindMap={createStarterMindMap}
              isFavorite={isFavorite} toggleFavorite={toggleFavorite} remoteError={remoteError}
              iconLibraryPinned={isIconLibraryPinned} setIconLibraryPinned={setIconLibraryPinned}
              onClose={closeIconLibrary}
            />
          )}
          </aside>,
          libraryOverlayHost,
        )}

        <section className="desktop-canvas-region" aria-label="Canvas workspace">
          <div className={activeWorkspaceTabId.startsWith("todo:") || isThinkingTabActive || isMarkdownTabActive ? "desktop-canvas-view-hidden" : "desktop-canvas-view"}>
          {canvasMounted && (
          <SketchiziCanvas
            hudSuppressed={isWelcomeOrDashboardOpen}
            storageMode={resolveStorageMode({ cloudActive: cloudSessionRef.current.active, detached: cloudDetached })}
            nativeMenuOpen={nativeMenuOpen}
            savedSketch={canvasTabsReady ? savedSketch : startupSketch}
            isDarkTheme={isDarkTheme}
            pageContext={activeCanvasPageContext}
            key={activeCanvasId}
            canvasId={activeCanvasId}
            onToolStyleChange={toolStyles.recordToolStyle}
            todoItems={canvasTabs.find((tab) => tab.id === activeCanvasId)?.todoItems || []}
            onTodoItemsChange={updateCanvasTodoItems}
            onOpenTodoTab={openTodoTab}
            handleExcalidrawAPI={handleExcalidrawAPI}
            handleChange={handleThemeAwareExcalidrawChange}
            handleDrop={handleDrop}
            showToast={showToast}
            apiRef={apiRef}
            closeShortcuts={() => closePanel("shortcuts")}
            shortcutHelpOpen={shortcutHelpOpen}
            setMinimapOpen={setMinimapOpen}
            collaborationParticipants={collaborationParticipants}
            collaborationSelfId={collaborationClientId}
            updateCollaborationCursor={updateCollaborationCursor}
            onViewportChange={markLocalViewportNavigation}
            propertiesOpen={propertiesOpen}
            selectedElements={selectedElements}
            onClearSelection={clearCanvasSelection}
            applyToSelected={applyToSelected}
            onOpenProperties={() => {
              const selectedIds = selectedElements.filter((element) => element && !element.isDeleted).map((element) => element.id);
              if (selectedIds.length && apiRef.current?.updateScene) {
                apiRef.current.updateScene({
                  appState: { selectedElementIds: Object.fromEntries(selectedIds.map((id) => [id, true])) },
                  captureUpdate: CaptureUpdateAction.NEVER,
                });
              }
              openPanel("properties");
            }}
            onToolActivated={() => closePanel("properties")}
            canEdit={collaborationCanEdit}
            viewModeEnabled={collaborationPermission === "viewer"}
            gridStyle={gridStyle}
            canvasAppearance={canvasAppearance}
             onGridVisibilityChange={setGridEnabled}
             gridEnabled={gridEnabled}
          />
          )}
          </div>
          {systemDesign.enabled && <Suspense fallback={null}>
            <SystemDesignStudio workspace={systemDesign} onOpenIconLibrary={openSystemDesignIconLibrary} saveStatus={saveStatus} canvasTabs={canvasTabs} activeCanvasId={activeCanvasId} onSelectTab={selectWorkspaceTab} onCreateTab={createCanvasTab} isDarkTheme={isDarkTheme} />
          </Suspense>}
          {/* Stays mounted under the "Start with" chooser (it is a translucent overlay, not a replacement surface);
              unmounting here left the hidden Excalidraw view behind it, i.e. a black screen. Only the full-screen
              design catalog replaces it. Board shortcuts pause while the chooser owns the keyboard. */}
          <Suspense fallback={<div className={`tb-root ${isDarkTheme ? "is-dark" : "is-light"}`} aria-busy="true" />}>
          {isThinkingTabActive && !designStudioOpen && (
            <ThinkingBoard
              key={activeThinkingTab.id}
              board={activeThinkingTab.thinkingBoard}
              active={!startupChooserOpen}
              isDarkTheme={isDarkTheme}
              storageLabel={activeStorageMode === "custom_postgres" ? "Postgres" : activeStorageMode === "cloud" ? "Cloud" : "This device"}
              onChange={(board) => updateThinkingBoard(activeThinkingTab.id, board)}
            />
          )}
          </Suspense>
          {canvasTabsReady && !isTodoTabActive && (
            <NotionTabPublish
              tabId={activeCanvasId}
              isDarkTheme={isDarkTheme}
              storageMode={activeStorageMode}
              getTab={() => {
                const tab = canvasTabs.find((item) => item.id === activeCanvasId);
                const api = apiRef.current;
                if (!tab || !api || ["markdown", "thinking"].includes(getWorkspaceTabMode(tab))) return tab || null;
                // The stored tab can lag behind the canvas, so publish the live scene.
                return { ...tab, snapshot: { ...tab.snapshot, elements: api.getSceneElements(), appState: api.getAppState(), files: api.getFiles() } };
              }}
            />
          )}
          {isMarkdownTabActive && !designStudioOpen && splitOpen && (
            <SplitPane
              tabs={canvasTabs}
              target={splitTarget}
              onTarget={setSplitTarget}
              onOpenTab={(tabId) => { setSplitOpen(false); selectWorkspaceTab(tabId); }}
              onClose={() => setSplitOpen(false)}
            />
          )}
          <Suspense fallback={<div className={`mdt-root ${isDarkTheme ? "is-dark" : "is-light"}`} aria-busy="true" />}>
          {isMarkdownTabActive && !designStudioOpen && (
            <MarkdownTab
              key={activeMarkdownTab.id}
              tabId={activeMarkdownTab.id}
              onOpenLink={openSketchiziLink}
              backlinks={markdownBacklinks}
              linkStatus={linkStatusFor}
              doc={activeMarkdownTab.markdownDoc}
              active={!startupChooserOpen}
              isDarkTheme={isDarkTheme}
              storageLabel={activeStorageMode === "custom_postgres" ? "Postgres" : activeStorageMode === "cloud" ? "Cloud" : "This device"}
              storageMode={activeStorageMode}
              onChange={(doc) => updateMarkdownDoc(activeMarkdownTab.id, doc)}
              externalUpdate={notionLive.externalUpdate}
              topBanner={notionLive.banner}
              onOpenNotionLink={activeMarkdownTab.notionLive ? openNotionLinkInTab : null}
              onOpenExternalLink={activeMarkdownTab.notionLive ? openExternalLinkFromNotion : null}
              isZen={isZenMode}
              onToggleZen={toggleZenMode}
              aiOpen={aiAskOpen}
              onToggleAi={toggleAiAsk}
            />
          )}
          </Suspense>
          {notionOpenDialog && (
            <NotionOpenDialog isDarkTheme={isDarkTheme} onClose={() => setNotionOpenDialog(false)} onOpened={openNotionPageInTab} />
          )}
          {activeWorkspaceTabId.startsWith("todo:") && (
            <>
              <nav className={`sketchizi-primary-dock${isDarkTheme ? " is-dark" : ""}`} aria-label="Todo workspace dock">
                <div className="sketchizi-primary-dock-group">
                  <button type="button" className="sketchizi-primary-dock-tool sketchizi-todo-dock-trigger is-active"
                    aria-label="Return to canvas" title="Return to canvas"
                    onClick={() => selectWorkspaceTab(activeWorkspaceTabId.slice(5))}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="4" y="3.5" width="16" height="17" rx="2" />
                      <path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" />
                    </svg>
                  </button>
                </div>
              </nav>
              <div className="tm-workspace">
                <Suspense fallback={<div className={`tm-root tm-theme${isDarkTheme ? " is-dark" : ""}`} aria-busy="true" />}>
                <TaskManager isDarkTheme={isDarkTheme} canvasTabs={canvasTabs} onNavigateToCanvas={selectWorkspaceTab}
                  legacyItems={canvasTabs.find((tab) => tab.id === activeWorkspaceTabId.slice(5))?.todoItems || []} />
                </Suspense>
              </div>
            </>
          )}

          {draggingIcon && (
            <div
              className="icon-drag-ghost"
              style={{ left: draggingIcon.x, top: draggingIcon.y }}
              aria-hidden="true"
            >
              <img src={draggingIcon.icon.src} alt="" draggable={false} />
              <span>{draggingIcon.icon.name}</span>
            </div>
          )}

        </section>

        <aside
          className={`desktop-context-region ${propertiesOpen ? "validation-state-open" : "validation-state-closed"}`}
          aria-label="Properties"
        >
          {rightRailPresence.present && (
            <div className="desktop-validation-host is-open" data-edge="right" data-edge-motion={rightRailPresence.phase}>
              {renderedRightRailPanel === "properties" && (
                <PropertiesPanel
                  selectedCount={selectedCount}
                  propertiesOpen={true}
                  setPropertiesOpen={(open) => { if (!open) closePanel("properties"); }}
                  firstSelected={firstSelected}
                  hasShapeSelection={hasShapeSelection}
                  hasArrowSelection={hasArrowSelection}
                  hasTextSelection={hasTextSelection}
                  applyToSelected={applyToSelected}
                  applyToSelectedArrow={applyToSelectedArrow}
                  updateSingleSelected={updateSingleSelected}
                  awsResource={selectedAwsResource}
                  awsResourceDefinition={selectedAwsResourceDefinition}
                  updateAwsResource={updateSelectedAwsResource}
                  kubernetesResource={selectedKubernetesResource}
                  kubernetesResourceDefinition={selectedKubernetesResourceDefinition}
                  updateKubernetesResource={updateSelectedKubernetesResource}
                  networkingResource={selectedNetworkingResource}
                  networkingResourceDefinition={selectedNetworkingResourceDefinition}
                  updateNetworkingResource={updateSelectedNetworkingResource}
                  architectureRelationship={selectedArchitectureRelationship}
                  architectureRelationshipTypes={["traffic-flow", "contains", "routes-to", "depends-on", "connects-to"]}
                  updateArchitectureRelationshipType={updateSelectedArchitectureRelationshipType}
                  awsRelationship={selectedAwsRelationship}
                  relationshipTypes={AWS_RELATIONSHIP_TYPES}
                  updateAwsRelationshipType={updateSelectedAwsRelationshipType}
                  kubernetesRelationship={selectedKubernetesRelationship}
                  kubernetesRelationshipTypes={KUBERNETES_RELATIONSHIP_TYPES}
                  updateKubernetesRelationshipType={updateSelectedKubernetesRelationshipType}
                  kubernetesRelationshipGuidance={selectedKubernetesRelationshipGuidance}
                  readOnly={!collaborationCanEdit}
                  hideDuplicateFormattingControls={true}
                />
              )}
            </div>
          )}
        </aside>
      </div>

      {gridSetupTab && gridSetupInitialRef.current && (
        <GridSetupDialog
          key={gridSetupTab.id}
          initialStyle={gridSetupInitialRef.current.style}
          initialEnabled={gridSetupInitialRef.current.enabled}
          initialSnap={gridSetupInitialRef.current.snap}
          onPreview={previewGridSetup}
          onConfirm={confirmGridSetup}
        />
      )}

      {startupChooserOpen && sketchReady && (apiReady || noOpenCanvas) && (!cloudDiagramId || noOpenCanvas) && (collaborationCanEdit || noOpenCanvas) && (
        <div className="startup-canvas-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && canvasTabs.length > 0) { startupChoiceMadeRef.current = true; setStartupChooserOpen(false); } }}>
          <section className="startup-canvas-chooser" role="dialog" aria-modal="true" aria-labelledby="startup-canvas-title">
            <div className="startup-canvas-header">
              <div className="startup-canvas-topbar">
                <div className="startup-canvas-brand">
                  <img className="startup-canvas-logo" src="/sketchizi-icon.svg" alt="" width="28" height="28" />
                  <span className="startup-canvas-eyebrow">Sketchizi</span>
                  <span className="startup-canvas-version">v{String(packageJson.version || "").split(".").slice(0, 2).join(".")}</span>
                </div>
                <div className="startup-canvas-topbar-actions">
                  {welcomeDev.badge && (
                    <span className="startup-canvas-dev-badge" role="status"><span className="startup-canvas-dev-dot is-pulsing" aria-hidden="true" />{welcomeDev.badge}</span>
                  )}
                  <label className="startup-canvas-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
                    <input
                      ref={welcomeSearchRef}
                      type="search"
                      value={welcomeQuery}
                      onChange={(event) => setWelcomeQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape" && welcomeQuery) {
                          event.preventDefault();
                          event.stopPropagation();
                          setWelcomeQuery("");
                        } else if (event.key === "Enter") {
                          // Enter opens the first matching canvas.
                          const first = filterWelcomeGroups(STARTUP_CANVAS_CHOICES, { category: welcomeCategory, query: welcomeQuery })[0]?.choices[0];
                          if (first) { event.preventDefault(); chooseStartupCanvas(first.mode); }
                        }
                      }}
                      placeholder="Search canvas types, templates, or goals… (e.g., mindmap, flowchart, notes)"
                      aria-label="Search canvas types, templates, or goals"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <kbd aria-hidden="true">{getCommandPaletteShortcut().label}</kbd>
                  </label>
                  <div className="startup-canvas-auth">
                    <AuthenticationControl handlesAuthRequired={false} getElementCount={() => (apiRef.current?.getSceneElements?.() || []).length} />
                  </div>
                </div>
              </div>
            </div>
            <div className="startup-canvas-layout">
              <aside className="startup-canvas-rail" aria-label="Continue and open files">
                <div className="startup-canvas-rail-scroll">
                  <h3 className="startup-canvas-rail-title">Continue{closedTabs.length > 0 && <span className="startup-canvas-rail-count">{closedTabs.length}</span>}</h3>
                  {closedTabs.length > 0 ? (
                    <ul className="startup-canvas-drafts" aria-label="Local drafts · recently closed">
                      {closedTabs.map((record) => (
                        <li className="startup-canvas-draft" key={record.closedId}>
                          <button type="button" className="startup-canvas-draft-open" onClick={() => reopenClosedTab(record.closedId)} title={`Reopen ${record.name}`}>
                            <strong>{record.name}</strong>
                            <small>{describeClosedAt(record)} · {countLiveElements(record)} elements · browser draft</small>
                          </button>
                          <button type="button" className="startup-canvas-draft-delete" aria-label={`Delete draft ${record.name}`} title="Delete this draft permanently" onClick={() => deleteClosedTab(record.closedId)}>×</button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="startup-canvas-rail-empty">Canvases you close show up here, so you can pick up where you left off.</p>
                  )}
                </div>
                <footer className="startup-canvas-devbar" aria-label="Developer mode">
                  <div className="startup-canvas-devbar-status">
                    <span className={`startup-canvas-dev-dot is-${welcomeDev.dot}`} aria-hidden="true" />
                    <span>Storage: <strong>{welcomeDev.storage}</strong></span>
                  </div>
                  <span className="startup-canvas-devbar-tagline">{welcomeDev.tagline}</span>
                  <button type="button" className="startup-canvas-devbar-cta" onClick={() => setByodbModalOpen(true)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12" /></svg>
                    <span>{welcomeDev.cta}</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
                  </button>
                </footer>
              </aside>
              <div className="startup-canvas-body">
                <div className="startup-canvas-heading">
                  <div className="startup-canvas-heading-text">
                    <h2 id="startup-canvas-title">What would you like to create today?</h2>
                    <p className="startup-canvas-lede">Pick a canvas or continue where you left off</p>
                  </div>
                  <div className="startup-canvas-open-actions" role="group" aria-label="Open an existing file">
                    <button type="button" className="startup-canvas-open-btn startup-canvas-option startup-canvas-option-wide" onClick={openLocalFileFromStartup} aria-label="Open Local File" title="Open Local File: from this device">
                      <span className="startup-canvas-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7a2 2 0 0 1 2-2h4l2 2.5h6a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"/></svg></span>
                    </button>
                    <button type="button" className={`startup-canvas-open-btn startup-canvas-option startup-canvas-option-wide${welcomeDev.connected ? " is-dev-storage" : ""}`} onClick={openDashboard} data-storage-target={welcomeDev.connected ? "dev" : "cloud"} aria-label={welcomeDev.openRemote.label} title={`${welcomeDev.openRemote.label}: ${welcomeDev.openRemote.hint}`}>
                      <span className="startup-canvas-option-icon">
                        {welcomeDev.openRemote.icon === "database"
                          ? <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="5.5" rx="7.5" ry="3" /><path d="M4.5 5.5v6.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V5.5M4.5 12v6.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V12" /></svg>
                          : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h9.5a3.5 3.5 0 0 0 .6-6.95A5.5 5.5 0 0 0 6.4 9.6 4.2 4.2 0 0 0 7 18Z"/></svg>}
                      </span>
                    </button>
                  </div>
                </div>
                <div className="startup-canvas-filters" role="toolbar" aria-label="Canvas categories">
                  {WELCOME_CATEGORIES.map((category) => (
                    <button key={category.id} type="button" className={`startup-canvas-filter${welcomeCategory === category.id ? " is-active" : ""}`} aria-pressed={welcomeCategory === category.id} onClick={() => setWelcomeCategory(category.id)}>
                      {category.label}
                    </button>
                  ))}
                </div>
                {(() => {
                  const groups = filterWelcomeGroups(STARTUP_CANVAS_CHOICES, { category: welcomeCategory, query: welcomeQuery });
                  if (!groups.length) {
                    return (
                      <div className="startup-canvas-empty" role="status">
                        <strong>No canvas matches “{welcomeQuery.trim()}”.</strong>
                        <button type="button" onClick={() => { setWelcomeQuery(""); setWelcomeCategory("all"); }}>Show all canvases</button>
                      </div>
                    );
                  }
                  const filtered = welcomeCategory !== "all" || welcomeQuery.trim() !== "";
                  // One flat grid: the category switch already says what each canvas is for, so section headings only repeated it.
                  const choices = groups.flatMap((entry) => entry.choices);
                  return (
                    <div className={`startup-canvas-groups${filtered ? " is-filtered" : ""}`}>
                      <div className="startup-canvas-options startup-canvas-options-canvases">
                        {choices.map((choice) => (
                          <button key={choice.mode} type="button" className={`startup-canvas-option startup-canvas-option-${choice.accent}${choice.className ? ` ${choice.className}` : ""}`} onClick={() => chooseStartupCanvas(choice.mode)}>
                            <span className="startup-canvas-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true">{choice.icon}</svg></span>
                            <span className="startup-canvas-option-label">{choice.label}</span>
                            <span className="startup-canvas-option-desc">{choice.description}</span>
                            <span className="startup-canvas-option-tag" aria-hidden="true">{choice.tag}</span>
                            <svg className="startup-canvas-option-art" viewBox="0 0 100 84" aria-hidden="true" focusable="false">{choice.art}</svg>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </section>
        </div>
      )}

      <Suspense fallback={null}>{exportStudioOpen && <ExportStudioModal isOpen={exportStudioOpen} onClose={() => setExportStudioOpen(false)} apiRef={apiRef} isDarkTheme={isDarkTheme} filename={(currentFile?.name || cloudDocumentName || "architecture-diagram").replace(/\.[^.]+$/, "")} />}</Suspense>

      <LinkPicker
        open={linkPickerOpen}
        tabs={linkPickerTabs}
        mode={linkPickerMode}
        isDarkTheme={isDarkTheme}
        onClose={() => setLinkPickerOpen(false)}
        onPick={pickLinkTarget}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onClose={closeCommandPalette}
        commands={commands}
        onExecute={(command) => command.execute()}
      />

      <CollaborationUI
        open={collaborationOpen}
        setOpen={setCollaborationOpen}
        mode={collaborationMode}
        status={collaborationStatus}
        hostRecovery={collaborationHostRecovery}
        endedSession={collaborationEndedSession}
        onReturnToCanvas={() => setCollaborationEndedSession((current) => current ? { ...current, returned: true } : current)}
        onDismissEndedSession={() => setCollaborationEndedSession(null)}
        draftName={collaborationDraftName}
        setDraftName={setCollaborationDraftName}
        displayName={collaborationDisplayName}
        setDisplayName={setCollaborationDisplayName}
        sessionName={collaborationSessionName}
        link={collaborationLink}
        users={collaborationUsers}
        participants={collaborationParticipants}
        selfId={collaborationClientId}
        error={collaborationError}
        collaborationCreationState={collaboration.collaborationCreationState}
        collaborationJoinState={collaborationJoinState}
        createCollaboration={createCollaboration}
        connectCollaboration={connectCollaboration}
        roomId={collaborationRoomId}
        role={collaborationRole}
        permission={collaborationPermission}
        requestState={collaborationRequestState}
        requests={collaborationRequests}
        onRequestEditAccess={requestEditAccess}
        onDecideEditRequest={decideEditRequest}
        onRevokeEditAccess={revokeEditAccess}
        onLeaveOrEnd={leaveOrEndCollaboration}
        showToast={showToast}
        onOpenDetails={openCollaborationDetails}
        chatMessages={chatMessages}
        chatError={chatError}
        sendChatMessage={sendChatMessage}
      />

      {/* Focus (Zen) is available on canvas AND Thinking Board tabs. The Thinking Board has no Excalidraw viewport,
          so it gets the Focus pill (and the Zen-only AI capsule) without the Todo / Map pills. */}
      {!isWelcomeOrDashboardOpen && !isTodoTabActive && canvasPageContext.mode !== "pages" && (
        <ZenHud
          isZenMode={isZenMode}
          onToggleZen={toggleZenMode}
          showZenPill={!isMarkdownTabActive || isZenMode}
          showZenAiCapsule={!isMarkdownTabActive}
          showMarkdownZenTools={isMarkdownTabActive}
          aiOpen={aiAskOpen}
          onToggleAi={toggleAiAsk}
          onOpenTodo={isThinkingTabActive || isMarkdownTabActive ? null : openTodoTab}
          mapProps={isThinkingTabActive || isMarkdownTabActive ? null : {
            apiRef,
            pinned: minimapOpen,
            onTogglePinned: toggleMapPinned,
            onClose: closeMap,
            isDarkTheme,
            onViewportChange: markLocalViewportNavigation,
          }}
        />
      )}
      {!isWelcomeOrDashboardOpen && !isTodoTabActive && canvasTabsReady && getWorkspaceTabMode(canvasTabs.find((tab) => tab.id === activeCanvasId)) === "frames" && (
        <FrameNavigator apiRef={apiRef} apiReady={apiReady} activeCanvasId={activeCanvasId} isDarkTheme={isDarkTheme} canEdit={collaborationCanEdit} showToast={showToast} />
      )}
      {!isWelcomeOrDashboardOpen && <FloatingTimerDial isDarkTheme={isDarkTheme} onOpenTask={(taskId) => { openTodoTab(); requestOpenTask(taskId); }} />}
      <TaskNoticeHost isDarkTheme={isDarkTheme} />
      <AiAskPanel open={aiAskOpen} onClose={() => setAiAskOpen(false)} apiRef={apiRef} persistSketchNow={persistSketchNow} saveTimerRef={saveTimerRef} pageContext={canvasPageContext} mode={aiTabMode} getTabContent={getAiTabContent} />

      {closedTabToast && (
        <div className="sketchizi-toast closed-tab-toast" role="status" aria-live="polite" key={closedTabToast.id}>
          <span>Closed “{closedTabToast.name}” (saved in local drafts){closedTabToast.usedBy ? `. Used in ${closedTabToast.usedBy} document${closedTabToast.usedBy === 1 ? "" : "s"}, which keep a saved picture.` : ""}</span>
          <button type="button" onClick={() => reopenClosedTab(closedTabToast.closedId)}>Reopen Tab</button>
        </div>
      )}

      {toast && (
        <div className={`sketchizi-toast ${toast.kind === "error" ? "error" : ""}`} role="status" aria-live="polite" key={toast.id}>
          {toast.text}
        </div>
      )}

      {storageError && (
        <div className={`storage-warning ${storageError.kind === "quota" ? "storage-warning-quota" : ""}`} role="alert" aria-live="assertive">
          <div className="storage-warning-icon">!</div>
          <div className="storage-warning-copy">
            <strong>{storageError.kind === "quota" ? "Browser storage is full" : "Local save is unavailable"}</strong>
            <span>{storageError.emergencySaved ? "Your latest changes are kept in an emergency browser backup, but IndexedDB is not saving normally." : "Your latest changes may not survive closing this tab. Download a backup before continuing."}</span>
          </div>
          <div className="storage-warning-actions">
            <button type="button" onClick={retryLocalSave}>Retry save</button>
            <button type="button" onClick={downloadRecoveryBackup}>Download backup</button>
          </div>
        </div>
      )}
      <Suspense fallback={<div className="sketchizi-toast" role="status" aria-live="polite">Opening tool…</div>}>
      {closeTabPrompt && createPortal(
        <div
          className={`canvas-tab-close-backdrop${isDarkTheme ? " theme-dark" : ""}`}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCloseTabPrompt(null);
          }}
        >
          <section
            className="canvas-tab-close-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="canvas-tab-close-title"
            aria-describedby="canvas-tab-close-description"
          >
            <div className="canvas-tab-close-dialog-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3.5 21 19a1 1 0 0 1-.87 1.5H3.87A1 1 0 0 1 3 19l9-15.5Z" />
                <path d="M12 9v4.5M12 17h.01" />
              </svg>
            </div>
            <div className="canvas-tab-close-dialog-copy">
              <span className="canvas-tab-close-eyebrow">{closeTabPrompt.cloudBacked || closeTabPrompt.fileBacked ? "UNSAVED CHANGES" : "BROWSER DRAFT · NOT SAVED TO A FILE"}</span>
              <h2 id="canvas-tab-close-title">Close this canvas?</h2>
              <p className="canvas-tab-close-name">{closeTabPrompt.name}</p>
              <p id="canvas-tab-close-description">
                {closeTabPrompt.cloudBacked
                  ? "This canvas has changes that haven’t synced to your Saved Files yet."
                  : closeTabPrompt.fileBacked
                    ? "This canvas has changes that haven’t been saved to its file yet."
                    : "This canvas only exists as a draft in this browser. Save it to a file to keep a permanent copy."}
                {" "}Choose what happens to it:
              </p>
            </div>
            <div className="canvas-tab-close-choices">
              {!closeTabPrompt.cloudBacked && (
                <button type="button" className="canvas-tab-close-choice is-primary" autoFocus onClick={() => saveAndCloseTab(closeTabPrompt)}>
                  <strong>{closeTabPrompt.fileBacked ? "Save to file & close" : "Save to file… & close"}</strong>
                  <small>Permanent copy on disk</small>
                </button>
              )}
              {!closeTabPrompt.cloudBacked && !closeTabPrompt.fileBacked && (
                <button type="button" className="canvas-tab-close-choice" onClick={() => { setCloseTabPrompt(null); if (!closeTabPrompt.isActive) switchCanvasTab(closeTabPrompt.tabId); setCloudSaveDialogOpen(true); }}>
                  <strong>Save to cloud…</strong>
                  <small>Opens the Saved Files save dialog; the tab stays open</small>
                </button>
              )}
              <button type="button" className={`canvas-tab-close-choice${closeTabPrompt.cloudBacked ? " is-primary" : ""}`} autoFocus={closeTabPrompt.cloudBacked} onClick={() => {
                if (dontAskDraftChecked) preferences.setSkipLocalDraftPrompt(true);
                performCloseCanvasTab(closeTabPrompt.tabId);
              }}>
                <strong>Close &amp; keep in Local Drafts</strong>
                <small>Recoverable from Recently closed (Ctrl/Cmd+Shift+T)</small>
              </button>
              <button type="button" className="canvas-tab-close-choice is-danger" onClick={() => performCloseCanvasTab(closeTabPrompt.tabId, { keepDraft: false })}>
                <strong>Discard</strong>
                <small>Close and delete this draft</small>
              </button>
            </div>
            <label className="canvas-tab-close-remember">
              <input type="checkbox" checked={dontAskDraftChecked} onChange={(event) => setDontAskDraftChecked(event.target.checked)} />
              <span>Don’t ask again for local drafts (always “Close &amp; keep”)</span>
            </label>
            <div className="canvas-tab-close-dialog-actions">
              <button type="button" className="canvas-tab-close-keep" onClick={() => setCloseTabPrompt(null)}>Keep editing</button>
            </div>
          </section>
        </div>,
        document.body
      )}
      {replacementPrompt && <div className="canvas-replacement-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) resolveReplacementPrompt(false); }}>
        <section className="canvas-replacement-dialog" role="alertdialog" aria-modal="true" aria-labelledby="canvas-replacement-title" aria-describedby="canvas-replacement-description">
          <div className="canvas-replacement-icon" aria-hidden="true">!</div>
          <div className="canvas-replacement-copy">
            <h2 id="canvas-replacement-title">Replace the current canvas?</h2>
            <p>{replacementPrompt.reason}</p>
            <p id="canvas-replacement-description">{replacementPrompt.recovery}</p>
          </div>
          <div className="canvas-replacement-actions">
            <button type="button" className="canvas-replacement-cancel" onClick={() => resolveReplacementPrompt(false)}>Cancel</button>
            <button type="button" className="canvas-replacement-continue" onClick={() => resolveReplacementPrompt(true)}>Continue</button>
          </div>
        </section>
      </div>}
      <CloudOptimizeModal prompt={cloudOptimizePrompt} isDarkTheme={isDarkTheme} onShrink={confirmCloudOptimize} onKeepLocal={keepCloudLocalOnly} />
      <FileNameDialogHost isDarkTheme={isDarkTheme} />
      {cloudSaveDialogOpen && <CloudSaveDialog isDarkTheme={isDarkTheme} initialName={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.name || "Cloud diagram") : (currentFile?.name || "Untitled drawing")} onClose={() => setCloudSaveDialogOpen(false)} onSave={saveDrawingToCloud} onOpenByodb={() => setByodbModalOpen(true)} />}
      <Suspense fallback={null}><StorageTargetNotice isDarkTheme={isDarkTheme} onOpenStorage={() => setByodbModalOpen(true)} /></Suspense>
      {byodbModalOpen && <Suspense fallback={null}><DeveloperStudioInspector isDarkTheme={isDarkTheme} onClose={() => setByodbModalOpen(false)} onConnected={(info) => showToast(info?.mode === "custom_postgres" ? "Connected to Custom Postgres" : info?.mode === "neon_cloud" ? "Switched to Cloud storage" : "Switched to This Device storage", "success")} /></Suspense>}
      {designStudioOpen && (
        <CreateDesignScreen
          isDarkTheme={isDarkTheme}
          onClose={() => setDesignStudioOpen(false)}
          onCreate={createDesignFromStudio}
        />
      )}
      {dockerStudioOpen && <DockerComposeStudio onClose={() => setDockerStudioOpen(false)} onCreateDiagram={createComposeDiagram} />}
      {kubernetesStudioOpen && <KubernetesStudio onClose={() => setKubernetesStudioOpen(false)} onCreateDiagram={createKubernetesDiagram} onApplyResourceYaml={applyKubernetesResourceYaml} />}
      {templatesModalOpen && (
        <ArchitectureTemplatesModal
          isOpen={templatesModalOpen}
          onClose={() => setTemplatesModalOpen(false)}
          apiRef={apiRef}
        />
      )}
      </Suspense>
    </div>
  );
}
export default App;
