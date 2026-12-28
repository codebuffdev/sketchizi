import { showElements } from "./features/canvas/showElements.js";
import { notionOpenFailure, readNotionOpenLink, stripNotionOpenLink } from "./features/notion/notionLinkParams.js";
import { decideCloseTabShortcut, isCloseTabShortcut, isReopenTabShortcut, latestClosedTabId } from "./features/workspace/closeTabShortcut.js";
import { DEVOPS_STUDIOS, diagramTabName, isDevOpsStudio, isDrawingTab, isKubernetesDiagramPart, offsetBesideDrawing, offsetInPlace, replaceKubernetesDiagram } from "./features/devops/devopsStudio.js";
import { useStorageTarget } from "./services/storage/useStorageTarget.js";
import { createTrailingCoalescer, isCoalescibleTextEdit, textEditSignature } from "./features/canvas/textEditCoalescing.js";
import { isShapeCreationActive, isTransformGestureActive, selectedIdsKey } from "./features/canvas/transformGesture.js";
import { getCustomBackendConfig } from "./services/storage/storageAdapter.js";
import AuthenticationControl from "./features/auth/AuthenticationControl.jsx";
import { deriveWelcomeDevFooter } from "./features/workspace/welcomeDevFooter.js";
import { describeKubernetesResource } from "./features/kubernetes-studio/kubernetesManifestModel.js";
import { findKubernetesCardId, syncKubernetesArrows } from "./features/kubernetes-studio/kubernetesDiagramLinks.js";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import IconLibraryPanel from "./IconLibraryPanel";
import PropertiesPanel from "./PropertiesPanel";
import { CaptureUpdateAction, getCommonBounds, newElementWith } from "@excalidraw/excalidraw";
import { usePanelState } from "./features/navigation/usePanelState";
import { useNativeSketchiziMenu } from "./features/navigation/useNativeSketchiziMenu";
import { offerExport, registerExportStudioShortcut } from "./features/navigation/exportStudioShortcut.js";
import { useMoreTools } from "./features/navigation/useMoreTools";
import { useSketchiziPreferences } from "./features/navigation/useSketchiziPreferences";
import { sceneFromEmbedSvg } from "./features/links/embedToCanvas.js";
import { describeClosedAt, describeClosedContent, findClosedByOriginalId } from "./features/workspace/closedTabs.js";
import { FILE_CARDS } from "./features/workspace/fileCards.jsx";
import StudioGlyph from "./features/devops/StudioGlyph.jsx";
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
import { useRoomTab } from "./features/collaboration/useRoomTab.js";
import { useFollow } from "./features/collaboration/useFollow.js";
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
import BrowserFileQuestion from "./features/files/BrowserFileQuestion.jsx";
import { getFileSystemSupport } from "./fileSystem.js";
import { resolveRemoteTarget } from "./services/storage/storageTargets.js";
import SaveWhere from "./features/files/SaveWhere.jsx";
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
import { finishStudioElements, loadDiagramPictures } from "./features/devops/finishDiagram.js";
const ThinkingBoard = lazy(() => import("./features/thinking/ThinkingBoard.jsx"));
const NetworkTab = lazy(() => import("./features/network-lab/NetworkTab.jsx"));
const MarkdownTab = lazy(() => import("./features/markdown/MarkdownTab.jsx"));
const TaskManager = lazy(() => import("./features/tasks/TaskManager.jsx"));
const CreateDesignScreen = lazy(() => import("./features/design/ui/CreateDesignScreen.jsx"));
import { createDesignProfile, withDesignProfile } from "./features/design/model/designDocument.js";
import { getAwsResourceDefinitionById } from "./awsResourceDefinitions";
import { getKubernetesResourceDefinitionById } from "./kubernetesResourceDefinitions";
import { getNetworkingResourceDefinitionById } from "./networkingResourceDefinitions.js";
import { describeLab } from "./features/network-lab/newLab.js";
import { workspaceClient } from "./features/workspace/workspaceClient.js";
import { hasMountableCanvas } from "./features/workspace/tabClose.js";
import { findDuplicateTabName } from "./features/workspace/tabLabel.js";
import { resolveStorageMode } from "./features/canvas/imageImport/imageSizePolicy.js";
import CloudOptimizeModal from "./features/canvas/imageImport/CloudOptimizeModal.jsx";
const CloudSaveDialog = lazy(() => import("./features/workspace/CloudSaveDialog.jsx"));
const BrowserFilesDialog = lazy(() => import("./features/files/BrowserFilesDialog.jsx"));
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
import PageDrawing from "./features/page-drawing/PageDrawing.jsx";
import { elementsOnSpot, spotAddress, spotCenter } from "./features/page-drawing/drawingSpots.js";
import { OPEN_TEMPLATES_EVENT, middleOfView, offsetForTemplate, selectionOf } from "./features/design/templates/templatePlace.js";
import { sceneOfTab } from "./features/workspace/tabScene.js";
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
const SqlStudio = lazy(() => import("./features/sql-studio/ui/SqlStudio.jsx"));
const TerraformStudio = lazy(() => import("./features/terraform-studio/ui/TerraformStudio.jsx"));
const ActionsStudio = lazy(() => import("./features/actions-studio/ui/ActionsStudio.jsx"));
const KubernetesStudio = lazy(() => import("./features/kubernetes-studio/ui/KubernetesStudio.jsx"));
const WritingCheck = lazy(() => import("./features/writing/WritingCheck.jsx"));
const ExportStudioModal = lazy(() => import("./components/app/ExportStudioModal"));
import AiAskPanel from "./features/ai/AiAskPanel.jsx";
import { BROWSER_FILES_ICON, CLOUD_ICON, getTabCloudMeta } from "./features/workspace/tabCloudState.js";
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
import "./styles/canvas-tab-stable.css"; // a tab keeps one size at rest, on hover, with its menu open and while renaming
import { setAiPanelBeside, useTabStyle } from "./features/workspace/tabStyle.js";
import "./styles/canvas-tabs-graphite.css"; // Graphite tabs: the one visual layer for the tab strip (replaces pill/track/v2/refined/v3/unified/v4)
import "./styles/ai-trigger-icon.css"; // icon-only AI Assistant trigger (extra-class selectors beat earlier HUD rules)
import "./styles/tab-styles.css"; // bar, button or side list: loaded over the tab strip and the installed app's title bar
import "./styles/compact-hud.css"; // compact laptop HUD + auto-fade (after every other HUD sheet)
import "./styles/narrow-hud.css"; // phones / narrow windows: the compact HUD sized for touch
import "./styles/drawing-dock.css"; // drawing tools + options bar (the only sheet that styles them)
import "./styles/responsive-fluid.css"; // must stay the LAST stylesheet import

// Welcome screen cards. Descriptions are real text (not CSS pseudo-content) so they are readable by assistive tech.
const STARTUP_CANVAS_CHOICES = [
  { mode: "infinite", accent: "infinity", tag: "Freeform", art: <><rect x="2" y="2" width="96" height="80" rx="7" /><circle cx="22" cy="32" r="5" /><rect x="52" y="14" width="10" height="10" rx="2" /><rect x="68" y="50" width="10" height="10" rx="2" /><rect x="42" y="56" width="10" height="10" rx="2" /><path d="M27 31C38 30 42 19 52 19M27 35c8 6 12 14 15 21M52 61h16" /><path d="M4 44c5-3 9-5 14-7" strokeDasharray="3 3" /></>, label: "Infinity", description: "A freeform canvas with no page boundaries.", icon: <path d="M3 12c2.2-5.8 5.2-5.8 9 0s6.8 5.8 9 0c-2.2-5.8-5.2-5.8-9 0S5.2 17.8 3 12Z" /> },
  { mode: "todo", accent: "todo", tag: "Tasks", art: <><rect x="2" y="4" width="96" height="74" rx="6" /><path d="M10 12h18M42 12h18M74 12h18" /><rect x="8" y="20" width="22" height="14" rx="3" /><rect x="40" y="20" width="22" height="14" rx="3" /><rect x="72" y="20" width="22" height="14" rx="3" /><rect x="8" y="40" width="22" height="14" rx="3" /><rect x="40" y="40" width="22" height="14" rx="3" /><rect x="8" y="60" width="22" height="14" rx="3" /><path d="m47 27 3 3 6-6" /></>, label: "Todo", description: "Plan and track tasks for your canvas.", icon: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" /></> },
  { mode: "system-design", accent: "system", tag: "Architecture", art: <><ellipse cx="20" cy="32" rx="16" ry="6" /><path d="M4 32v18c0 3.3 7 6 16 6s16-2.7 16-6V32" /><rect x="66" y="4" width="30" height="26" rx="3" /><path d="M66 13h30M66 22h30" /><rect x="66" y="46" width="30" height="26" rx="3" /><path d="M66 55h30M66 64h30" /><path d="M36 40h8c8 0 8-23 16-23h6M36 46h8c8 0 8 29 16 29h6" /></>, className: "startup-canvas-option-system-design", label: "System Design", description: "Architect systems, simulate load & export stacks.", icon: <><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-4h12v4" /></> },
  { mode: "network", accent: "network", tag: "Routing", art: <><circle cx="50" cy="14" r="10" /><path d="M40 14h20M50 4c5 5 5 15 0 20M50 4c-5 5-5 15 0 20M50 24v10" /><rect x="34" y="34" width="32" height="14" rx="3" /><path d="M40 41h.1M46 41h.1M52 41h8M40 48 18 60M50 48v12M60 48l22 12" /><rect x="6" y="60" width="24" height="16" rx="2" /><rect x="38" y="60" width="24" height="16" rx="2" /><rect x="70" y="60" width="24" height="16" rx="2" /><path d="M13 80h10M45 80h10M77 80h10" /></>, label: "Network", description: "Connect routers and PCs, then test the routes.", icon: <><circle cx="12" cy="12" r="9" /><path d="M12 10V5.5m0 0-1.8 1.8M12 5.5l1.8 1.8M12 14v4.5m0 0-1.8-1.8M12 18.5l1.8-1.8M5.5 12H10m0 0-1.8-1.8M10 12l-1.8 1.8M18.5 12H14m0 0 1.8-1.8M14 12l1.8 1.8" /></> },
  { mode: "thinking", accent: "thinking", tag: "Ideas", art: <><rect x="34" y="30" width="32" height="16" rx="8" /><rect x="2" y="10" width="16" height="9" rx="4.5" /><rect x="2" y="57" width="16" height="9" rx="4.5" /><rect x="80" y="6" width="18" height="9" rx="4.5" /><rect x="80" y="34" width="18" height="9" rx="4.5" /><rect x="80" y="62" width="18" height="9" rx="4.5" /><path d="M34 38C26 38 24 15 18 15M34 38C26 38 24 62 18 62M66 38C74 38 74 11 80 11M66 38h14M66 38C74 38 74 66 80 66" /></>, className: "startup-canvas-option-thinking", label: "Brainstorming", description: "Collect ideas, connect them and sort them out.", icon: <><circle cx="5.5" cy="12" r="2.4" /><circle cx="18.5" cy="5.5" r="2.4" /><circle cx="18.5" cy="18.5" r="2.4" /><path d="M7.8 11c4-.3 5-4.5 9-4.6M7.8 13c4 .3 5 4.5 9 4.7" /></> },
  { mode: "markdown", accent: "markdown", tag: "Notes", art: <><rect x="20" y="2" width="66" height="80" rx="6" /><path d="M12 14h16M12 30h16M12 46h16M12 62h16" /><path d="M38 16h28" strokeWidth="3" /><path d="M38 28h38M38 37h30" /><rect x="38" y="47" width="7" height="7" rx="1.5" /><path d="M51 50.5h22" /><rect x="38" y="61" width="7" height="7" rx="1.5" /><path d="M51 64.5h16" /></>, className: "startup-canvas-option-markdown", label: "Notebook", description: "Write notes, tick off lists and draw on the page.", icon: <><rect x="5" y="2.5" width="15.5" height="19" rx="2.5" /><path d="M2.5 7H7M2.5 12H7M2.5 17H7M11 8h5.5M11 12h5.5M11 16h3" /></> },
  // One click each: these start from a file, so they are small buttons below the blank canvases, and cards when they are the only ones shown.
  ...DEVOPS_STUDIOS.map(([mode, label, description]) => ({ mode, label, description, accent: "file", className: `startup-canvas-file-${mode}`, ...FILE_CARDS[mode] })),
];

/** What draws the studios' diagrams, with its product logos: loaded when the first one is made. The text is measured, so its font too. */
const loadStudioScenes = async () => {
  const [parts, products, kubernetes, compose, sql, terraform, actions, compared] = await Promise.all([
    import("./features/devops/diagramParts.js"), import("./features/devops/productIcons.js"), import("./features/kubernetes-studio/kubernetesDiagramScene.js"),
    import("./features/docker-compose/composeDiagramScene.js"), import("./features/sql-studio/sqlDiagramScene.js"), import("./features/terraform-studio/terraformDiagramScene.js"),
    import("./features/actions-studio/workflowDiagramScene.js"),
    import("./features/devops/compare/comparisonScene.js"),
    document.fonts?.load('16px "Kalam"', "Kalam").catch(() => {}),
  ]);
  return { ...parts, ...products, ...kubernetes, ...compose, ...sql, ...terraform, ...actions, ...compared };
};

const NO_PEOPLE = [];

function App() {
  useHudAutoFade();
  const iconCatalog = useIconCatalog();
  const [iconLibraryInitialSource, setIconLibraryInitialSource] = useState("all");
  const { activeCategory, setActiveCategory, activeAwsCategory, setActiveAwsCategory, activeKubernetesCategory, setActiveKubernetesCategory, search, setSearch, eraserCatalog, eraserSyncing, eraserSyncProgress, eraserSyncError, eraserCachedCount, remoteLoading, remoteError, favorites, recentIcons, searchRef, iconListRef, iconDisplayLimit, setIconDisplayLimit, visibleIcons, networkingIcons, syncEraserLibrary, isFavorite, toggleFavorite, markRecentlyUsed } = iconCatalog;
  const [connectionMode, setConnectionMode] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false);
  const isZenModeRef = useRef(false);
  const exitZenMode = useCallback(() => setIsZenMode(false), []);
  const [startupChooserOpen, setStartupChooserOpen] = useState(false);
  const tabStyle = useTabStyle();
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
  const openTemplateRef = useRef(null); // for the command palette, which is set up earlier
  const [dockerStudioOpen, setDockerStudioOpen] = useState(false);
  const [kubernetesStudioOpen, setKubernetesStudioOpen] = useState(false);
  const [sqlStudioOpen, setSqlStudioOpen] = useState(false);
  const [terraformStudioOpen, setTerraformStudioOpen] = useState(false);
  const [actionsStudioOpen, setActionsStudioOpen] = useState(false);
  const openDevOpsStudio = useCallback((id) => {
    if (!isDevOpsStudio(id)) return;
    setDockerStudioOpen(id === "docker");
    setKubernetesStudioOpen(id === "kubernetes");
    setSqlStudioOpen(id === "sql");
    setTerraformStudioOpen(id === "terraform");
    setActionsStudioOpen(id === "actions");
  }, []);
  // Links from the Docker Compose and Kubernetes pages: /?editor=1&studio=docker
  useEffect(() => {
    const currentUrl = new URL(window.location.href);
    if (!currentUrl.searchParams.has("studio")) return;
    openDevOpsStudio(currentUrl.searchParams.get("studio"));
    currentUrl.searchParams.delete("studio");
    window.history.replaceState(window.history.state, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
  }, [openDevOpsStudio]);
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
  const [exportStudioOpen, showExportStudio] = useState(false);
  const setExportStudioOpen = useCallback((open) => { if (!open || offerExport()) showExportStudio(open); }, []);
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
    toastTimerRef.current = window.setTimeout(() => setToast(null), kind === "success" ? 2800 : 5000);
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
    resumeContentSave,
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
    saveNetworkLabToCloud,
    flushTabContentSave,
    showTabContent,
    incomingContent,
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
      exportStudioOpen ||
      designStudioOpen ||
      dockerStudioOpen ||
      kubernetesStudioOpen ||
      sqlStudioOpen ||
      terraformStudioOpen ||
      actionsStudioOpen ||
      cloudSaveDialogOpen ||
      commandPaletteOpen
    ) {
      closeNativeMenu();
    }
  }, [
    nativeMenuOpen,
    exportStudioOpen,
    designStudioOpen,
    dockerStudioOpen,
    kubernetesStudioOpen,
    sqlStudioOpen,
    terraformStudioOpen,
    actionsStudioOpen,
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

  const collaboration = useCollaboration({ apiRef, showToast, closeNativeMenu, sketchReady, apiReady });
  const { collaborationRef, collaborationRemoteUpdateRef, collaborationRoomId, collaborationClientId, collaborationOpen, setCollaborationOpen, collaborationMode, setCollaborationMode, collaborationDraftName, setCollaborationDraftName, collaborationDisplayName, setCollaborationDisplayName, collaborationSessionName, collaborationRoom, collaborationLink, collaborationStatus, collaborationJoinState, collaborationHostRecovery, collaborationUsers, collaborationParticipants, collaborationError, collaborationRole, collaborationPermission, collaborationRequestState, collaborationRequests, collaborationAuthorship, chatMessages, chatError, sendChatMessage, connectCollaboration, startCollaboration, createCollaboration, leaveOrEndCollaboration, requestEditAccess, decideEditRequest, revokeEditAccess, updateCollaborationCursor, cursorStore, shareLiveStroke, updateView, setTyping, roomTabId, roomTabIdRef } = collaboration;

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
    updateNetworkLab,
    updateNotionLive,
    persistActiveCanvasSnapshot,
    switchCanvasTab,
    selectWorkspaceTab,
    makeActiveTabCanvas,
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
    saveInBrowser,
    saveInBrowserAndCloseTab,
    openBrowserFile,
    renameBrowserFile,
    deleteBrowserFile,
  } = useWorkspaceTabs({
    canvasTabsReady,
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
    flushTabContentSave,
    showTabContent,
    getCurrentFileSceneSignature,
    globalThemeRef,
    handleExcalidrawAPI,
    markCurrentDocumentChanged,
    retryLocalSave,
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
    setStorageError,
    showToast,
    sketchReady,
    skipDraftPromptRef,
    startupChoiceMadeRef,
    startupTabs,
    toolStyles,
    systemDesignRef,
    recentFileTabsRef,
    roomTabIdRef,
  });
  useRoomTab({ collaboration, apiRef, apiReady, activeCanvasId, activeCanvasIdRef, canvasTabsRef, canvasTabsReady, createCanvasTab, switchCanvasTab, persistCanvasTabs });

  const { switcher: tabSwitcher } = useTabSwitcher({
    canvasTabsRef,
    activeCanvasIdRef,
    canvasTabsRestoredRef,
    selectWorkspaceTab,
    blocked: Boolean(closeTabPrompt),
  });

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

  // The room is one tab (see useRoomTab): the person's other tabs are theirs to edit, whatever they may do in the room.
  const isRoomTabActive = !roomTabId || roomTabId === activeCanvasId;
  const [sessionSlot, setSessionSlot] = useState(null);
  const isCollaborating = Boolean(collaborationRoom && collaborationStatus !== "disconnected");
  const openRoomTab = useCallback(() => { if (roomTabId) selectWorkspaceTab(roomTabId); }, [roomTabId, selectWorkspaceTab]);
  const sessionFollow = useFollow({ apiRef, participants: isCollaborating ? collaborationParticipants : NO_PEOPLE, cursorStore, isRoomOpen: Boolean(roomTabId) && activeWorkspaceTabId === roomTabId, openRoom: openRoomTab, updateView });
  const collaborationCanEdit = !isRoomTabActive || !collaborationRoom || (collaborationStatus === "connected" && collaborationHostRecovery?.state !== "recovering" && (collaborationPermission === "host" || collaborationPermission === "editor"));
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
    canPresent: () => canPresentFrames,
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
    openSqlStudio: () => setSqlStudioOpen(true),
    openTerraformStudio: () => setTerraformStudioOpen(true),
    openActionsStudio: () => setActionsStudioOpen(true),
    toggleSystemDesignStudio: systemDesign.toggle,
    systemDesignStudioOpen: systemDesign.enabled,
    openIconLibrary: () => { if (!libraryOpen) togglePanel("icon-library"); requestAnimationFrame(() => searchRef.current?.focus()); },
    insertCatalogIcon: insertCatalogIconAtViewportCenter,
    openDesignTemplates: () => setDesignStudioOpen(true),
    openTemplate: (template) => openTemplateRef.current?.(template),
  });
  useNativeSketchiziMenu({ apiRef, fileActionsRef, closedTabs, reopenClosedTab, deleteClosedTab, clearClosedTabs, currentFolder, currentFolderFiles, recentFiles, recentFolders, refreshCurrentFolderFiles, handleFileError, useThemeDefaultBackground: preferences.useThemeDefaultBackground, markCanvasBackgroundCustom: preferences.markCanvasBackgroundCustom });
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
  // runs once the gesture settles. When collaborating, peers see the motion through shareLiveChange below.
  const lastGestureSelectionRef = useRef("");
  const transformCoalescerRef = useRef(null);
  if (!transformCoalescerRef.current) {
    transformCoalescerRef.current = createTrailingCoalescer(
      (elements, appState, tabId) => textEditPipelineRunRef.current?.(elements, appState, tabId),
      { idleMs: 120, maxWaitMs: 2000 },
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
      collaborationRef.current?.shareLiveChange(elements, appState);
      return;
    }
    transformCoalescerRef.current.cancel();

    const coalescer = textEditCoalescerRef.current;
    const typing = isCoalescibleTextEdit(lastTextEditSignatureRef.current, appState);
    lastTextEditSignatureRef.current = textEditSignature(appState);
    if (typing && !collaborationRemoteUpdateRef.current) {
      coalescer.schedule(elements, appState, activeCanvasIdRef.current);
      collaborationRef.current?.shareLiveChange(elements, appState);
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
    // The studio opens on top; the welcome screen is still there if it is closed without making a diagram.
    if (isDevOpsStudio(mode)) { openDevOpsStudio(mode); return; }
    const hadCanvasTab = canvasTabsRef.current.length > 0;
    startupChoiceMadeRef.current = true;
    // Thinking Board is a DOM workspace on its own tab, so it never borrows a blank canvas.
    if (mode === "thinking") {
      setStartupChooserOpen(false);
      createCanvasTab({ type: "thinking" });
      return;
    }
    if (mode === "network") {
      setStartupChooserOpen(false);
      createCanvasTab({ type: "network" });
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
    if (canvasTabsRef.current.length === 0) createCanvasTab();
    else if (mode === "infinite") makeActiveTabCanvas();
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
  }, [createCanvasTab, openTodoTab, resetActiveCanvasToBlank, openDevOpsStudio, makeActiveTabCanvas, systemDesign.open]);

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
      if (mode === "infinite" || mode === "todo" || mode === "system-design" || mode === "thinking" || mode === "markdown" || mode === "network") chooseStartupCanvas(mode);
    };
    window.addEventListener("sketchizi:workspace-canvas-choice", handleWorkspaceCanvasChoice);
    return () => window.removeEventListener("sketchizi:workspace-canvas-choice", handleWorkspaceCanvasChoice);
  }, [chooseStartupCanvas]);

  // "This computer" in the + menu opens the file in its own tab, and leaves the active one as it is.
  useEffect(() => {
    const openLocalFileInNewTab = () => {
      // The file is picked first, so that nothing is left behind when the person cancels.
      if (apiRef.current) { fileActionsRef.current.openDrawingFromDisk?.({ newTab: true }); return; }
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
    window.addEventListener("sketchizi:workspace-open-local-file", openLocalFileInNewTab);
    return () => {
      window.removeEventListener("sketchizi:workspace-open-local-file", openLocalFileInNewTab);
    };
  }, [createCanvasTab, fileActionsRef, activeCanvasIdRef, canvasTabsRef, persistCanvasTabs, currentFileRef]);

  const applyKubernetesResourceYaml = useCallback(async (resource, previous = resource) => {
    const { attachArrows, buildMissingArrows, kubernetesPartPatch, productIcon } = await loadStudioScenes();
    const api = apiRef.current;
    if (!api?.updateScene || !collaborationCanEdit || !resource?.manifest) {
      throw new Error("The canvas is not ready for Kubernetes resource updates.");
    }
    const current = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    // Its id counts from its place in the YAML, so after other edits the card can carry an older one.
    const cardId = findKubernetesCardId(current, resource.id, previous);
    if (!cardId) return; // Nothing is drawn yet; the studio changes its YAML all the same.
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
    ].filter(Boolean).slice(0, 5).join("\n");
    const product = productIcon(images[0]);
    const logo = product ? { id: `product-icon-${product.id}`, dataURL: product.url, mimeType: "image/svg+xml", created: Date.now() } : null;
    if (logo) api.addFiles?.([logo]);
    const updated = current.map((element) => {
      if (element.isDeleted) return element;
      const metadata = element.customData?.kubernetesManifestResource;
      if (metadata?.properties?.manifestResourceId !== cardId) return element;
      const isTitle = element.type === "text" && String(element.text || "").startsWith(`${metadata.manifest?.kind || kind}\n`);
      const isDetails = element.type === "text" && String(element.text || "").startsWith("Namespace:");
      const patch = element.customData.kubernetesPart
        ? kubernetesPartPatch(element, { kind, name, manifest }, current.find((item) => item.type === "rectangle" && !item.isDeleted && item.customData?.kubernetesManifestResource?.properties?.manifestResourceId === cardId), logo?.id)
        : null; // Diagrams made before the cards had named parts are recognised by their words.
      return {
        ...element,
        ...(!patch && isTitle ? { text: `${kind}\n${name}`, originalText: `${kind}\n${name}` } : {}),
        ...(!patch && isDetails ? { text: details, originalText: details } : {}),
        ...patch,
        customData: {
          ...element.customData,
          kubernetesManifestResource: {
            ...metadata,
            resourceType: kind.toLowerCase(),
            properties: { ...metadata.properties, name, namespace, apiVersion, manifestResourceId: cardId },
            manifest,
          },
        },
        version: (element.version || 0) + 1,
        versionNonce: Math.floor(Math.random() * 0x7fffffff),
        updated: Date.now(),
      };
    });
    // Then the arrows: the ones that still hold stay as they are, the others go, and new ones are drawn.
    const { elements: linked, missing, removed } = syncKubernetesArrows(updated);
    const { skeleton, ties } = buildMissingArrows(missing);
    const finalElements = attachArrows([...linked, ...finishStudioElements(skeleton)], ties);
    api.updateScene({ elements: finalElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || finalElements, api.getAppState?.() || {});
    const count = (number, what) => (number ? `, ${number} arrow${number === 1 ? "" : "s"} ${what}` : "");
    showToast(`Updated ${kind}/${name} on the canvas${count(missing.length, "added")}${count(removed, "removed")}.`);
  }, [collaborationCanEdit, queueSketchSave, showToast]);

  /**
   * The canvas a studio's diagram goes on: with target "tab" a new Canvas tab called `name`, otherwise the open tab with that
   * id. The empty canvas behind the welcome screen is used as it is, so none is left over. Null when nothing can be drawn.
   */
  const prepareStudioCanvas = useCallback(async (target, name) => {
    if (!collaborationCanEdit) {
      showToast("You can only view this canvas, so a diagram can't be added to it.", "error");
      return null;
    }
    const current = apiRef.current;
    const isOpen = (tab) => tab.id === activeCanvasIdRef.current;
    const tab = canvasTabsRef.current.find((item) => (target === "tab" ? startupChooserOpen && isOpen(item) && current?.updateScene && !current.getSceneElements?.().length : item.id === target) && isDrawingTab(item));
    if (!tab && target !== "tab") {
      showToast("That tab is not open any more. Choose another one.", "error");
      return null;
    }
    startupChoiceMadeRef.current = true;
    setStartupChooserOpen(false);
    // What the tab already holds must be there before a diagram is put beside it.
    const holds = Boolean(tab) && !isOpen(tab) && (tab.snapshot?.elements || []).some((element) => element && !element.isDeleted);
    if (tab) {
      const ready = isOpen(tab) && current?.updateScene;
      selectWorkspaceTab(tab.id); // also leaves the tab's to-do list, if that is what is showing
      if (ready) return current;
    } else createCanvasTab({ name, gridSetup: false });
    // The tab gets an editor of its own; wait until it has loaded its drawing.
    for (const startedAt = Date.now(); Date.now() - startedAt < 8000;) {
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      const api = apiRef.current;
      if (!api?.updateScene || api === current || api.getAppState?.().isLoading) continue;
      await new Promise((resolve) => window.setTimeout(resolve, 200));
      if (apiRef.current === api && (!holds || api.getSceneElements().length)) return api;
    }
    showToast("The canvas did not open. Try again.", "error");
    return null;
  }, [activeCanvasIdRef, canvasTabsRef, collaborationCanEdit, createCanvasTab, selectWorkspaceTab, showToast, startupChooserOpen]);

  const placeOf = useCallback((target, replaced = false) => (target === "tab" ? "opened in its own tab" : `${replaced ? "updated in" : "added to"} “${canvasTabsRef.current.find((tab) => tab.id === target)?.name || "your tab"}”`), [canvasTabsRef]);

  /** Adds a studio's diagram beside what is already on the canvas, or where the one it replaces was, or at `offset`, as one step to undo. */
  const addStudioDiagram = useCallback((api, kept, made, replacedBounds = null, offset = null) => {
    const drawn = kept.filter((element) => !element.isDeleted);
    const drawing = drawn.length ? getCommonBounds(drawn) : null;
    const [dx, dy] = offset || offsetInPlace(getCommonBounds(made), replacedBounds, drawn.map((element) => getCommonBounds([element])))
      || offsetBesideDrawing(getCommonBounds(made), drawing);
    // Copies: the editor remembers the bounds of an element, and would go on using those of its old place.
    const created = dx || dy ? made.map((element) => ({ ...element, x: element.x + dx, y: element.y + dy })) : made;
    api.updateScene({
      elements: [...kept, ...created],
      appState: { ...api.getAppState(), selectedElementIds: {}, selectedGroupIds: {} },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    showElements(api, getCommonBounds(created), { top: 116 }); // room for "Walk me through it"
    // The studio closes with its button focused; give the focus to the canvas so that Ctrl+Z works right away.
    window.setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) document.querySelector(".excalidraw-container")?.focus({ preventScroll: true });
    }, 100);
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || created, api.getAppState?.() || {});
  }, [queueSketchSave]);

  const createKubernetesDiagram = useCallback(async (resources, { target = "tab", name = "", practice = false } = {}) => {
    if (!Array.isArray(resources) || !resources.length) {
      showToast("No Kubernetes resources were found in the YAML.", "error");
      return false;
    }
    // Before the tab is made, so that a lost connection does not leave an empty one.
    const scenes = await loadStudioScenes().catch(() => null);
    if (!scenes) {
      showToast("The diagram could not be loaded. Check your connection and try again.", "error");
      return false;
    }
    const { attachArrows, buildKubernetesScene } = scenes;
    const api = await prepareStudioCanvas(target, diagramTabName(name, "Kubernetes diagram", canvasTabsRef.current));
    if (!api) return false;

    const { skeleton, ties, icons } = buildKubernetesScene(resources, { practice });
    // Pictures are kept inside the drawing. One that does not load leaves its card readable without it.
    const files = await loadDiagramPictures(icons);
    const loaded = new Set(files.filter(Boolean).map((file) => file.id));
    if (loaded.size < icons.length) showToast("Some Kubernetes icons did not load. The diagram is complete without them.", "warning");
    api.addFiles?.(files.filter(Boolean));
    const created = attachArrows(finishStudioElements(skeleton.filter((element) => !element.fileId || loaded.has(element.fileId))), ties);

    const existing = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    const { kept, replacedBounds } = practice ? { kept: existing, replacedBounds: null } : replaceKubernetesDiagram(existing);
    addStudioDiagram(api, kept, created, replacedBounds);
    showToast(`Kubernetes diagram ${placeOf(target, Boolean(replacedBounds))}: ${resources.length} resource${resources.length === 1 ? "" : "s"}.`);
    return true;
  }, [addStudioDiagram, placeOf, prepareStudioCanvas, showToast]);

  const createComposeDiagram = useCallback(async (composeDocument, { target = "tab" } = {}) => {
    if (!Object.keys(composeDocument?.services || {}).length) {
      showToast("Add at least one service before creating a diagram.", "error");
      return false;
    }
    // Before the tab is made, so that a lost connection does not leave an empty one.
    const scenes = await loadStudioScenes().catch(() => null);
    if (!scenes) {
      showToast("The diagram could not be loaded. Check your connection and try again.", "error");
      return false;
    }
    const { attachArrows, buildComposeScene } = scenes;
    const api = await prepareStudioCanvas(target, diagramTabName(composeDocument.name, "Compose diagram", canvasTabsRef.current));
    if (!api) return false;
    const { skeleton, files, ties } = buildComposeScene(composeDocument);
    api.addFiles?.(files);
    const created = attachArrows(finishStudioElements(skeleton), ties);
    addStudioDiagram(api, api.getSceneElementsIncludingDeleted?.() || [], created);
    setDockerStudioOpen(false);
    showToast(`Compose diagram ${placeOf(target)}.`);
    return true;
  }, [addStudioDiagram, placeOf, prepareStudioCanvas, showToast]);

  const createSqlDiagram = useCallback(async (schema, { target = "tab" } = {}) => {
    // Before the tab is made, so that a lost connection does not leave an empty one.
    const scenes = await loadStudioScenes().catch(() => null);
    if (!scenes) {
      showToast("The diagram could not be loaded. Check your connection and try again.", "error");
      return false;
    }
    const { attachArrows, buildSqlScene } = scenes;
    const api = await prepareStudioCanvas(target, diagramTabName(schema.name, "Database diagram", canvasTabsRef.current));
    if (!api) return false;
    const { skeleton, files, ties } = buildSqlScene(schema);
    api.addFiles?.(files);
    addStudioDiagram(api, api.getSceneElementsIncludingDeleted?.() || [], attachArrows(finishStudioElements(skeleton), ties));
    showToast(`Database diagram ${placeOf(target)}: ${schema.tables.length} table${schema.tables.length === 1 ? "" : "s"}.`);
    return true;
  }, [addStudioDiagram, placeOf, prepareStudioCanvas, showToast]);

  // Draws what a studio made of its text: `build(scenes)` gives the skeleton, `name` is for the tab and `about` for the message.
  const drawStudioDiagram = useCallback(async ({ build, name, about, target }) => {
    // Before the tab is made, so that a lost connection does not leave an empty one.
    const scenes = await loadStudioScenes().catch(() => null);
    if (!scenes) {
      showToast("The diagram could not be loaded. Check your connection and try again.", "error");
      return false;
    }
    const { attachArrows } = scenes;
    const api = await prepareStudioCanvas(target, diagramTabName("", name, canvasTabsRef.current));
    if (!api) return false;
    const { skeleton, ties, icons, files: own = [] } = build(scenes);
    const files = [...own, ...(await loadDiagramPictures(icons)).filter(Boolean)];
    const loaded = new Set(files.map((file) => file.id));
    api.addFiles?.(files);
    const created = attachArrows(finishStudioElements(skeleton.filter((element) => !element.fileId || loaded.has(element.fileId))), ties);
    addStudioDiagram(api, api.getSceneElementsIncludingDeleted?.() || [], created);
    if (loaded.size < icons.length + own.length) showToast("Some icons did not load. The diagram is complete without them.", "warning");
    else showToast(`${name} ${placeOf(target)}: ${about}.`);
    return true;
  }, [addStudioDiagram, placeOf, prepareStudioCanvas, showToast]);
  const createTerraformDiagram = useCallback((project, { target = "tab" } = {}) => drawStudioDiagram({
    build: (scenes) => scenes.buildTerraformScene(project), name: "Cloud diagram", about: `${project.cards.length} resource${project.cards.length === 1 ? "" : "s"}`, target,
  }), [drawStudioDiagram]);
  const createWorkflowDiagram = useCallback((model, { target = "tab" } = {}) => drawStudioDiagram({
    build: (scenes) => scenes.buildWorkflowScene(model), name: "Workflow diagram", about: `${model.jobs.length} job${model.jobs.length === 1 ? "" : "s"}`, target,
  }), [drawStudioDiagram]);

  // A template goes on the open canvas, beside what is drawn there, or on a new tab when that is asked for or no canvas is open.
  const [addedTemplate, setAddedTemplate] = useState(null);
  // What was added is selected, so that it can be dragged to its place. The editor drops its selection when the list closes, so a frame after that.
  useEffect(() => {
    if (!addedTemplate) return undefined;
    const frame = requestAnimationFrame(() => {
      if (apiRef.current === addedTemplate.canvas) addedTemplate.canvas.updateScene({ appState: selectionOf(addedTemplate.elements), captureUpdate: CaptureUpdateAction.NEVER });
    });
    return () => cancelAnimationFrame(frame);
  }, [addedTemplate]);
  const pageSpotRef = useRef(null); // the place of the page's drawing that is open
  const openTemplate = useCallback(async ({ id, name }, { newTab = false } = {}) => {
    const drawn = await import("./features/design/templates/drawTemplate.js").then(({ drawTemplate }) => drawTemplate(id)).catch(() => null);
    if (!drawn?.elements.length) {
      showToast("The template could not be opened. Check your connection and try again.", "error");
      return false;
    }
    const open = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current && isDrawingTab(tab));
    const spot = pageSpotRef.current;
    const scene = (spot || open) && apiRef.current?.updateScene ? apiRef.current.getSceneElements() : null;
    if (scene && !newTab && !startupChooserOpen && collaborationCanEdit && (spot || scene.length)) {
      const canvas = apiRef.current;
      const near = (spot ? elementsOnSpot(scene, spot) : scene).map((element) => getCommonBounds([element]));
      canvas.setActiveTool({ type: "selection" });
      addStudioDiagram(canvas, canvas.getSceneElementsIncludingDeleted(), drawn.elements, null,
        offsetForTemplate(getCommonBounds(drawn.elements), near, near.length || !spot ? middleOfView(canvas.getAppState()) : spotCenter(spot)));
      canvas.addFiles?.(drawn.files);
      setDesignStudioOpen(false);
      setAddedTemplate({ canvas, elements: drawn.elements });
      const where = spot ? "this drawing" : `“${open.name}”`;
      if (drawn.missing) showToast(`${name} added to ${where}. Some icons did not load.`, "warning");
      else showToast(`${name} added to ${where}`);
      return true;
    }
    const empty = scene && !spot && !scene.length;
    const api = await prepareStudioCanvas(empty ? open.id : "tab", diagramTabName("", name, canvasTabsRef.current));
    if (!api) return false;
    const profile = createDesignProfile({ name, creationMode: "template", templateId: id, templateVersion: 1 });
    documentMetadataRef.current = { ...(documentMetadataRef.current || {}), extensions: withDesignProfile(documentMetadataRef.current?.extensions || {}, profile) };
    addStudioDiagram(api, api.getSceneElementsIncludingDeleted?.() || [], drawn.elements);
    api.addFiles?.(drawn.files); // after the elements: only then a sticky note is painted at once
    setDesignStudioOpen(false);
    if (drawn.missing) showToast(`${name} opened. Some icons did not load.`, "warning");
    else showToast(`${name} opened`);
    return true;
  }, [addStudioDiagram, collaborationCanEdit, prepareStudioCanvas, showToast, startupChooserOpen]);
  openTemplateRef.current = openTemplate;
  useEffect(() => {
    const open = () => setDesignStudioOpen(true);
    window.addEventListener(OPEN_TEMPLATES_EVENT, open);
    return () => window.removeEventListener(OPEN_TEMPLATES_EVENT, open);
  }, []);

  // Two versions of a text in one diagram.
  const createComparison = useCallback((studio, comparison, { target = "tab" } = {}) => drawStudioDiagram({
    build: (scenes) => scenes.buildComparisonScene({
      docker: scenes.buildComposeScene, sql: scenes.buildSqlScene, terraform: scenes.buildTerraformScene, actions: scenes.buildWorkflowScene,
      kubernetes: ({ resources, links }, options) => scenes.buildKubernetesScene(resources, { ...options, links }),
    }[studio], comparison), name: "Comparison", about: `${comparison.items.length} change${comparison.items.length === 1 ? "" : "s"}`, target,
  }), [drawStudioDiagram]);

  // The open tabs a studio offers to put its diagram on, in the order of the tab bar. Kubernetes replaces the resources it made there before.
  const studioTabs = useMemo(() => {
    if (!(dockerStudioOpen || kubernetesStudioOpen || sqlStudioOpen || terraformStudioOpen || actionsStudioOpen)) return [];
    return canvasTabs.filter((tab) => isDrawingTab(tab) && !(startupChooserOpen && tab.id === activeCanvasId)).map((tab) => {
      const active = tab.id === activeCanvasId;
      const elements = (active ? apiRef.current?.getSceneElements?.() : tab.snapshot?.elements) || [];
      return { id: tab.id, name: tab.name, active, updates: kubernetesStudioOpen && elements.some((element) => !element.isDeleted && isKubernetesDiagramPart(element)) };
    });
  }, [actionsStudioOpen, activeCanvasId, canvasTabs, dockerStudioOpen, kubernetesStudioOpen, sqlStudioOpen, startupChooserOpen, terraformStudioOpen]);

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
      onOpenSqlStudio={() => { togglePanel("more-tools"); setSqlStudioOpen(true); }}
      onOpenTerraformStudio={() => { togglePanel("more-tools"); setTerraformStudioOpen(true); }}
      onOpenActionsStudio={() => { togglePanel("more-tools"); setActionsStudioOpen(true); }}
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
  // A drawing inside a page opens the canvas that is behind the page; the page waits underneath, hidden.
  const [pageDrawing, setPageDrawing] = useState(null); // { tabId, spot, fresh }
  const isDrawingInPage = Boolean(pageDrawing) && pageDrawing.tabId === activeMarkdownTab?.id;
  useEffect(() => { if (pageDrawing && !isDrawingInPage) setPageDrawing(null); }, [pageDrawing, isDrawingInPage]);
  const isMarkdownTabActive = Boolean(activeMarkdownTab) && !isDrawingInPage;
  pageSpotRef.current = isDrawingInPage ? pageDrawing.spot : null;
  // A Network tab likewise.
  const activeNetworkTab = !isTodoTabActive && canvasTabsReady
    ? canvasTabs.find((tab) => tab.id === activeCanvasId && getWorkspaceTabMode(tab) === "network") || null
    : null;
  const isNetworkTabActive = Boolean(activeNetworkTab);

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
  const [browserFilesOpen, setBrowserFilesOpen] = useState(false);
  const closeBrowserFiles = useCallback(() => setBrowserFilesOpen(false), []);
  const createCanvasTabOrOpenNotion = useCallback((options) => {
    if (options?.type === "notion-open") { setNotionOpenDialog(true); return null; }
    if (options?.type === "studio") { openDevOpsStudio(options.mode); return null; }
    if (options?.type === "open-saved") { openDashboard(); return null; }
    if (options?.type === "open-browser") { setBrowserFilesOpen(true); return null; }
    if (options?.type === "open-local") { window.dispatchEvent(new CustomEvent("sketchizi:workspace-open-local-file")); return null; }
    return createCanvasTab(options);
  }, [createCanvasTab, openDevOpsStudio, openDashboard]);

  /* ---- what AI Ask reads on this tab ---- */
  const aiTabMode = isTodoTabActive ? "todo" : canvasTabsReady ? getWorkspaceTabMode(canvasTabs.find((tab) => tab.id === activeCanvasId)) : "canvas";
  const getAiTabContent = useCallback(() => {
    if (aiTabMode === "todo") return { tasks: taskStore.getState() };
    if (activeThinkingTab) return { board: activeThinkingTab.thinkingBoard };
    if (activeNetworkTab) return { network: describeLab(activeNetworkTab.networkLab) };
    // The open editor can be ahead of the saved copy.
    if (activeMarkdownTab) return { title: activeMarkdownTab.name, markdown: getMarkdownEditor()?.getText() ?? activeMarkdownTab.markdownDoc?.text ?? "" };
    return {};
  }, [aiTabMode, activeThinkingTab, activeMarkdownTab, activeNetworkTab]);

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
          showElements(api, [el], { keepZoom: true });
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
    const targetIsCanvas = target && !target.isTodoTab && !["markdown", "thinking", "network"].includes(target.type || target.mode);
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
  const finishPageDrawing = () => {
    if (!pageDrawing) return;
    textEditCoalescerRef.current.flush();
    transformCoalescerRef.current.flush();
    const { tabId, spot, fresh } = pageDrawing, api = apiRef.current, address = spotAddress(spot);
    if (api && tabId === activeCanvasIdRef.current) {
      persistActiveCanvasSnapshot(api.getSceneElementsIncludingDeleted(), api.getAppState());
      setCanvasTabs(canvasTabsRef.current); // the page redraws its pictures from the tabs
    }
    setPageDrawing(null);
    if (fresh && !elementsOnSpot(api?.getSceneElements(), spot).length) getMarkdownEditor()?.removeDrawing(address);
    else window.setTimeout(() => getMarkdownEditor()?.focusDrawing(address), 0);
  };
  linkHostRef.current = {
    drawings: activeMarkdownTab && {
      canEdit: collaborationCanEdit,
      scene: () => sceneOfTab(canvasTabsRef.current.find((tab) => tab.id === activeMarkdownTab.id), activeMarkdownTab.id === activeCanvasIdRef.current ? apiRef.current : null),
      open: (spot, { fresh = false } = {}) => setPageDrawing({ tabId: activeMarkdownTab.id, spot, fresh }),
    },
    openSvgAsCanvas, tabs: canvasTabs, open: openSketchiziLink, closed: closedTabs, reopenClosed: reopenClosedTab };
  useEffect(() => setLinkHost({
    get drawings() { return linkHostRef.current.drawings; }, // the drawings of the open page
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
  const networkLabForSave = activeNetworkTab?.networkLab || null;
  const networkSaveTabId = activeNetworkTab?.id || "";
  const lastNetworkSavedRef = useRef(null);
  useEffect(() => {
    if (!networkLabForSave) return;
    const last = lastNetworkSavedRef.current;
    lastNetworkSavedRef.current = { tabId: networkSaveTabId, lab: networkLabForSave };
    if (last?.tabId === networkSaveTabId && last.lab !== networkLabForSave) saveNetworkLabToCloud(networkSaveTabId, networkLabForSave);
  }, [networkLabForSave, networkSaveTabId, saveNetworkLabToCloud]);
  useEffect(() => { // a moment later: the tab's editor, and what waited in this browser, come first
    if (!apiReady || !activeCanvasId) return undefined;
    const timer = window.setTimeout(resumeContentSave, 1500);
    return () => window.clearTimeout(timer);
  }, [apiReady, activeCanvasId, resumeContentSave]);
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
  // Frames can be presented from a storyboard and from a normal canvas.
  const frameTabMode = !isWelcomeOrDashboardOpen && !isTodoTabActive && canvasTabsReady ? getWorkspaceTabMode(canvasTabs.find((tab) => tab.id === activeCanvasId)) : "";
  const canPresentFrames = frameTabMode === "frames" || frameTabMode === "canvas";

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
      "r", "v", "p", "o", "d", "t", "a", "l", "h", "i", "f", "e", "k", "n",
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

  useEffect(() => registerExportStudioShortcut({ openExportStudio: () => setExportStudioOpen(true) }), [setExportStudioOpen]);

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
  useEffect(() => { setAiPanelBeside(aiAskOpen); }, [aiAskOpen]);
  useEffect(() => {
    // The Map is hidden in Zen Mode: drop any pin, including one requested
    // while Zen is active (M key, command palette).
    if (isZenMode && minimapOpen) setMinimapOpen(false);
  }, [isZenMode, minimapOpen]);
  useEffect(() => {
    // Keep Excalidraw's own chrome in step with the HUD Zen state.
    apiRef.current?.updateScene?.({ appState: { zenModeEnabled: isZenMode } });
  }, [isZenMode, activeCanvasId]);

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
  const saveToCloud = () => (cloudSessionRef.current.active && !cloudDetachedRef.current ? saveCloudDiagramNow() : setCloudSaveDialogOpen(true));
  // The places Ctrl/Cmd+S offers.
  const savedTab = canvasTabs.find((tab) => tab.id === activeCanvasId);
  const inCloud = Boolean(cloudSessionRef.current.active && !cloudDetached);
  const onDisk = Boolean(currentFile?.handle) && !inCloud;
  const savePlaces = [
    { id: "browser", label: "This browser", hint: "On this device, no sign-in", icon: BROWSER_FILES_ICON, current: Boolean(savedTab?.browserFileId) && !inCloud && !onDisk, state: savedTab?.browserFileId ? "Saved" : "", run: () => saveInBrowser() },
    { id: "cloud", label: resolveRemoteTarget().kind === "custom" ? "Postgres" : "Cloud", hint: "Open it on any device", icon: CLOUD_ICON, current: inCloud,
      state: inCloud ? { saved: "Saved", saving: "Saving…", pending: "Unsaved", loading: "Loading…" }[cloudSaveState.state] || "Not saved" : "",
      run: () => { if (inCloud && cloudSaveState.state === "conflict") { window.dispatchEvent(new CustomEvent("sketchizi:show-cloud-conflict")); return; } if (inCloud) showToast("Saving to the cloud…", "info"); saveToCloud(); } },
    { id: "file", label: "This computer", hint: onDisk ? currentFile.name : getFileSystemSupport().save ? "As a file, where you choose" : "Downloads a file", icon: "M4 7a2 2 0 0 1 2-2h4l2 2.5h6a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z", current: onDisk, state: onDisk ? (documentDirty ? "Unsaved" : "Saved") : "", run: () => fileActionsRef.current.saveCurrentDrawing?.() },
  ];
  const sideListShown = tabStyle.style === "side" && tabStyle.sideOpen && canvasTabs.length > 0 && !isZenMode && !isWelcomeOrDashboardOpen && !startupChooserOpen;

  return (
    <div className={`${isDarkTheme ? "app theme-dark" : "app theme-light"} ${legacyPanelClasses.join(" ")} ${nativeMenuOpen ? "native-menu-open" : ""} ${aiAskOpen ? "ai-ask-open" : ""} ${isZenMode ? "is-zen-mode" : ""} ${startupChooserOpen ? "startup-chooser-active" : ""} ${isThinkingTabActive ? "is-thinking-active" : ""} ${isMarkdownTabActive ? "is-markdown-active" : ""} ${isDrawingInPage ? "is-drawing-in-page" : ""} tabs-${tabStyle.style} ${sideListShown ? (tabStyle.narrow ? "tabs-side-over" : "tabs-side-open") : ""} ${isNetworkTabActive ? "is-network-active" : ""} ${isMarkdownTabActive && splitOpen ? "is-md-split" : ""} canvas-first-header sk-compact-hud`} data-theme={isDarkTheme ? "dark" : "light"} data-welcome-open={isWelcomeOrDashboardOpen ? "true" : "false"} data-open-panel={activeLeftPanel === "iconLibrary" ? "icon-library" : activeRightPanel === "properties" ? "properties" : activeTransientPanel || "none"} data-left-panel={activeLeftPanel || "none"} data-right-panel={activeRightPanel || "none"}>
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
        isPageTab={isTodoTabActive || isThinkingTabActive || isMarkdownTabActive || isNetworkTabActive}
        onToggleGrid={toggleGrid}
        onGridStyleChange={setGridStyle}
        openCommandPalette={commandPalette.openCommandPalette}
        onOpenWorkspaceDiagram={openWorkspaceDiagram}
        onCreateWorkspaceChapter={createWorkspaceChapter}
        activeCloudProjectId={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.projectId || cloudProjectId || "") : ""}
        activeCloudDiagramId={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.diagramId || cloudDiagramId || "") : ""}
        onBeforeOpenPanel={closeNativeMenu}
        startCollaboration={startCollaboration}
        collaborationActive={isCollaborating}
        sessionSlotRef={setSessionSlot}
        liveTabId={isCollaborating ? roomTabId : ""}
        liveTabStatus={collaborationStatus}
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
        canEditCanvas={collaborationCanEdit}
        isDarkTheme={isDarkTheme}
        saveStatus={storageError ? { ...saveStatus, state: "error" } : saveStatus}
        currentDocumentName={cloudSessionRef.current.active && !cloudDetached ? cloudDocumentName : (currentFile?.name || "Untitled drawing")}
        currentDocumentDirty={documentDirty}
        onRenameDocument={renameActiveDocument}
        currentDocumentFileBacked={Boolean(currentFile?.handle)}
        onSaveNow={retryLocalSave}
        onSaveInBrowser={() => saveInBrowser()}
        currentDocumentInBrowser={Boolean(canvasTabs.find((tab) => tab.id === activeCanvasId)?.browserFileId)}
        onSaveToFile={() => fileActionsRef.current.saveCurrentDrawing?.()}
        onSaveAs={() => fileActionsRef.current.saveDrawingAs?.()}
        isCloudDocument={Boolean(cloudSessionRef.current.active && !cloudDetached)}
        onSaveToCloud={saveToCloud}
        cloudSaveState={cloudSaveState.state}
        cloudSaveRetryable={Boolean(cloudSaveState.retryable)}
        cloudSaveRetryAt={cloudSaveState.retryAt || 0}
        chapterNav={chapterNav}
        onNavigateChapter={navigateToChapter}
        onDownloadRecoveryBackup={downloadRecoveryBackup}
        onDownloadCanvas={downloadCanvasFile}
        onOpenExportStudio={() => setExportStudioOpen(true)}
        onOpenByodbModal={() => setByodbModalOpen(true)}
        onToggleMinimap={() => setMinimapOpen((o) => !o)}
        minimapOpen={minimapOpen}
        isZenMode={isZenMode}
        canvasTabs={canvasTabs.map((tab) => { const type = getWorkspaceTabMode(tab); return { ...tab, type, syncMeta: getTabCloudMeta(tab, tab.id === activeCanvasId ? { dirty: documentDirty, cloudSaveState } : null) }; }).flatMap((tab) => tab.todoTabOpen ? [tab, { id: `todo:${tab.id}`, name: "Todo", isTodoTab: true, canvasId: tab.id, type: "canvas", badgeCount: openTaskCount }] : [tab])}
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
          <div className={activeWorkspaceTabId.startsWith("todo:") || isThinkingTabActive || isMarkdownTabActive || isNetworkTabActive ? "desktop-canvas-view-hidden" : "desktop-canvas-view"}>
          {canvasMounted && (
          <SketchiziCanvas
            hudSuppressed={isWelcomeOrDashboardOpen}
            scrollbarHidden={isDrawingInPage}
            storageMode={resolveStorageMode({ cloudActive: cloudSessionRef.current.active, detached: cloudDetached })}
            nativeMenuOpen={nativeMenuOpen}
            savedSketch={canvasTabsReady ? savedSketch : startupSketch}
            isDarkTheme={isDarkTheme}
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
            collaborationParticipants={isRoomTabActive ? collaborationParticipants : NO_PEOPLE}
            cursorStore={cursorStore}
            shareLiveStroke={shareLiveStroke}
            collaborationSelfId={collaborationClientId}
            updateCollaborationCursor={updateCollaborationCursor}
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
            viewModeEnabled={collaborationPermission === "viewer" && isRoomTabActive}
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
              incoming={incomingContent?.tabId === activeThinkingTab.id ? incomingContent : null}
              active={!startupChooserOpen}
              isDarkTheme={isDarkTheme}
              storageLabel={activeStorageMode === "custom_postgres" ? "Postgres" : activeStorageMode === "cloud" ? "Cloud" : "This device"}
              onChange={(board) => updateThinkingBoard(activeThinkingTab.id, board)}
            />
          )}
          </Suspense>
          <Suspense fallback={<div className="desktop-canvas-view" aria-busy="true" />}>
          {isNetworkTabActive && !designStudioOpen && (
            <NetworkTab key={activeNetworkTab.id} tabId={activeNetworkTab.id} name={activeNetworkTab.name} lab={activeNetworkTab.networkLab} incoming={incomingContent?.tabId === activeNetworkTab.id ? incomingContent : null} active={!startupChooserOpen} isDarkTheme={isDarkTheme} showToast={showToast} onChange={(networkLab) => updateNetworkLab(activeNetworkTab.id, networkLab)} />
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
                if (!tab || !api || ["markdown", "thinking", "network"].includes(getWorkspaceTabMode(tab))) return tab || null;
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
          {activeMarkdownTab && !designStudioOpen && (
            <MarkdownTab
              key={activeMarkdownTab.id}
              tabId={activeMarkdownTab.id}
              onOpenLink={openSketchiziLink}
              backlinks={markdownBacklinks}
              linkStatus={linkStatusFor}
              doc={activeMarkdownTab.markdownDoc}
              active={!startupChooserOpen && !isDrawingInPage}
              behind={isDrawingInPage}
              isDarkTheme={isDarkTheme}
              storageMode={activeStorageMode}
              onChange={(doc) => updateMarkdownDoc(activeMarkdownTab.id, doc)}
              externalUpdate={notionLive.externalUpdate || incomingContent}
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
          {isDrawingInPage && <PageDrawing key={spotAddress(pageDrawing.spot)} apiRef={apiRef} spot={pageDrawing.spot} pageName={activeMarkdownTab.name} onDone={finishPageDrawing} />}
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
          onOpenTemplates={() => setDesignStudioOpen(true)}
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
              <aside className="startup-canvas-rail" aria-label="Continue">
                <div className="startup-canvas-rail-scroll">
                  <h3 className="startup-canvas-rail-title">Continue{closedTabs.length > 0 && <span className="startup-canvas-rail-count">{closedTabs.length}</span>}</h3>
                  {closedTabs.length > 0 ? (
                    <ul className="startup-canvas-drafts" aria-label="Local drafts · recently closed">
                      {closedTabs.map((record) => (
                        <li className="startup-canvas-draft" key={record.closedId}>
                          <button type="button" className="startup-canvas-draft-open" onClick={() => reopenClosedTab(record.closedId)} title={`Reopen ${record.name}`}>
                            <strong>{record.name}</strong>
                            <small>{describeClosedAt(record)} · {describeClosedContent(record)} · browser draft</small>
                          </button>
                          <button type="button" className="startup-canvas-draft-delete" aria-label={`Delete draft ${record.name}`} title="Delete this draft permanently" onClick={() => deleteClosedTab(record.closedId)}>×</button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="startup-canvas-rail-empty">Canvases you close show up here, so you can pick up where you left off.</p>
                  )}
                </div>
              </aside>
              <div className="startup-canvas-body">
                <div className="startup-canvas-heading">
                  <div className="startup-canvas-heading-text">
                    <h2 id="startup-canvas-title">What would you like to create today?</h2>
                    <p className="startup-canvas-lede">Start on a blank canvas, or turn a file into a diagram</p>
                  </div>
                  <div className="startup-canvas-open-actions" role="group" aria-label="Files and storage">
                    <button type="button" className={`startup-canvas-open-btn startup-canvas-option startup-canvas-option-wide${welcomeDev.connected ? " is-dev-storage" : ""}`} onClick={() => setByodbModalOpen(true)} aria-label={welcomeDev.cta} title={`${welcomeDev.cta}: files are kept in ${welcomeDev.storage}`}>
                      <span className="startup-canvas-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5" /></svg></span>
                    </button>
                    <button type="button" className="startup-canvas-open-btn startup-canvas-option startup-canvas-option-wide" onClick={() => setBrowserFilesOpen(true)} aria-label="Files in this browser" title="Files you saved in this browser">
                      <span className="startup-canvas-option-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={BROWSER_FILES_ICON} /></svg></span>
                    </button>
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
                  // One flat grid of blank canvases: the category switch already says what each is for. What starts from a file follows.
                  const choices = groups.filter((entry) => entry.group.id !== "files").flatMap((entry) => entry.choices);
                  const fromFile = groups.find((entry) => entry.group.id === "files");
                  const card = (choice) => (
                    <button key={choice.mode} type="button" className={`startup-canvas-option startup-canvas-option-${choice.accent}${choice.className ? ` ${choice.className}` : ""}`} onClick={() => chooseStartupCanvas(choice.mode)}>
                      <span className="startup-canvas-option-icon">{choice.icon ? <svg viewBox="0 0 24 24" aria-hidden="true">{choice.icon}</svg> : <StudioGlyph studio={choice.mode} />}</span>
                      <span className="startup-canvas-option-label">{choice.label}</span>
                      <span className="startup-canvas-option-desc">{choice.about || choice.description}</span>
                      <span className="startup-canvas-option-tag" aria-hidden="true">{choice.tag}</span>
                      <svg className="startup-canvas-option-art" viewBox="0 0 100 84" aria-hidden="true" focusable="false">{choice.art}</svg>
                    </button>
                  );
                  return (
                    <div className={`startup-canvas-groups${filtered ? " is-filtered" : ""}`}>
                      {choices.length > 0 && <div className="startup-canvas-options startup-canvas-options-canvases">{choices.map(card)}</div>}
                      {fromFile && <section className="startup-canvas-files" aria-label={fromFile.group.title}>
                        {welcomeCategory !== "files" && <h3>{fromFile.group.title}</h3>}
                        {/* Shown alone they are cards like the rest; below the canvases, a row of small buttons. */}
                        {!choices.length ? <div className="startup-canvas-options startup-canvas-options-files">{fromFile.choices.map(card)}</div> : <div className="startup-canvas-files-row">
                          {fromFile.choices.map((choice) => (
                            <button key={choice.mode} type="button" className={`startup-canvas-file startup-canvas-file-${choice.mode}`} onClick={() => chooseStartupCanvas(choice.mode)}>
                              <span className="startup-canvas-file-icon"><StudioGlyph studio={choice.mode} /></span>
                              <span className="startup-canvas-file-text"><strong>{choice.label}</strong><small>{choice.description}</small></span>
                            </button>
                          ))}
                        </div>}
                      </section>}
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
        draftName={collaborationDraftName}
        setDraftName={setCollaborationDraftName}
        displayName={collaborationDisplayName}
        setDisplayName={setCollaborationDisplayName}
        sessionName={collaborationSessionName}
        link={collaborationLink}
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
        chatMessages={chatMessages}
        chatError={chatError}
        sendChatMessage={sendChatMessage}
        onTyping={setTyping}
        slot={sessionSlot}
        follow={sessionFollow}
      />

      {/* Focus (Zen) is available on canvas AND Thinking Board tabs. The Thinking Board has no Excalidraw viewport,
          so it gets the Focus pill (and the Zen-only AI capsule) without the Todo / Map pills. */}
      {!isWelcomeOrDashboardOpen && !isTodoTabActive && (
        <ZenHud
          isZenMode={isZenMode}
          onToggleZen={toggleZenMode}
          showZenPill={!isMarkdownTabActive || isZenMode}
          showZenAiCapsule={!isMarkdownTabActive}
          showMarkdownZenTools={isMarkdownTabActive}
          aiOpen={aiAskOpen}
          onToggleAi={toggleAiAsk}
          onOpenTodo={isThinkingTabActive || activeMarkdownTab || isNetworkTabActive ? null : openTodoTab}
          mapProps={isThinkingTabActive || activeMarkdownTab || isNetworkTabActive ? null : {
            apiRef,
            pinned: minimapOpen,
            onTogglePinned: toggleMapPinned,
            onClose: closeMap,
            isDarkTheme,
          }}
        />
      )}
      {canPresentFrames && (
        <FrameNavigator key={frameTabMode} storyboard={frameTabMode === "frames"} apiRef={apiRef} apiReady={apiReady} activeCanvasId={activeCanvasId} isDarkTheme={isDarkTheme} canEdit={collaborationCanEdit} showToast={showToast} />
      )}
      {!isWelcomeOrDashboardOpen && <FloatingTimerDial isDarkTheme={isDarkTheme} onOpenTask={(taskId) => { openTodoTab(); requestOpenTask(taskId); }} />}
      <TaskNoticeHost isDarkTheme={isDarkTheme} />
      <AiAskPanel open={aiAskOpen} onClose={() => setAiAskOpen(false)} apiRef={apiRef} persistSketchNow={persistSketchNow} saveTimerRef={saveTimerRef} mode={aiTabMode} getTabContent={getAiTabContent} />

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
            <strong>{storageError.kind === "quota" ? "Browser storage is full" : storageError.kind === "tabs-read" ? "Your saved tabs could not be read" : "Local save is unavailable"}</strong>
            <span>{storageError.kind === "tabs-read" ? "They are still stored and nothing was overwritten. Reload the page to try again." : storageError.emergencySaved ? "Your latest changes are kept in an emergency browser backup, but IndexedDB is not saving normally." : "Your latest changes may not survive closing this tab. Download a backup before continuing."}</span>
          </div>
          <div className="storage-warning-actions">
            {storageError.kind === "tabs-read"
              ? <button type="button" onClick={() => window.location.reload()}>Reload</button>
              : <button type="button" onClick={() => { commitCanvasTabs().catch(() => {}); retryLocalSave(); }}>Retry save</button>}
            {storageError.kind !== "tabs-read" && <button type="button" onClick={downloadRecoveryBackup}>Download backup</button>}
            <button type="button" onClick={() => setStorageError(null)}>Hide</button>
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
            <button type="button" className="canvas-tab-close-dismiss" aria-label="Keep editing" title="Keep editing (Esc)" onClick={() => setCloseTabPrompt(null)}>×</button>
            <h2 id="canvas-tab-close-title" title={closeTabPrompt.name}>Close {closeTabPrompt.name}?</h2>
            <p id="canvas-tab-close-description">
              {closeTabPrompt.cloudBacked
                ? "Some changes aren’t synced yet."
                : closeTabPrompt.fileBacked
                  ? "Some changes aren’t saved to its file."
                  : "It’s only a draft so far."}
            </p>
            <div className="canvas-tab-close-choices">
              {!closeTabPrompt.cloudBacked && (
                <button type="button" className="canvas-tab-close-choice" autoFocus onClick={() => saveAndCloseTab(closeTabPrompt)}>
                  {closeTabPrompt.fileBacked ? "Save to file" : "Save to file…"}
                </button>
              )}
              {!closeTabPrompt.cloudBacked && !closeTabPrompt.fileBacked && (
                <button type="button" className="canvas-tab-close-choice" title="The tab stays open" onClick={() => { setCloseTabPrompt(null); if (!closeTabPrompt.isActive) switchCanvasTab(closeTabPrompt.tabId); setCloudSaveDialogOpen(true); }}>
                  Save to cloud…
                </button>
              )}
              {!closeTabPrompt.cloudBacked && !closeTabPrompt.fileBacked && (
                <button type="button" className="canvas-tab-close-choice" title="Stays in this browser until you delete it. Open it from + → This browser" onClick={() => saveInBrowserAndCloseTab(closeTabPrompt)}>
                  Save in browser
                </button>
              )}
              <button type="button" className="canvas-tab-close-choice" title="Reopen it from Recently closed (Ctrl/Cmd+Shift+T)" autoFocus={closeTabPrompt.cloudBacked} onClick={() => {
                if (dontAskDraftChecked) preferences.setSkipLocalDraftPrompt(true);
                performCloseCanvasTab(closeTabPrompt.tabId);
              }}>
                Keep as draft
              </button>
              <button type="button" className="canvas-tab-close-choice is-danger" title="This can’t be undone" onClick={() => performCloseCanvasTab(closeTabPrompt.tabId, { keepDraft: false })}>
                {closeTabPrompt.cloudBacked || closeTabPrompt.fileBacked ? "Discard changes" : "Delete"}
              </button>
            </div>
            <label className="canvas-tab-close-remember">
              <input type="checkbox" checked={dontAskDraftChecked} onChange={(event) => setDontAskDraftChecked(event.target.checked)} />
              <span>Always keep as draft</span>
            </label>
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
      <BrowserFileQuestion isDarkTheme={isDarkTheme} />
      <SaveWhere isDarkTheme={isDarkTheme} name={savedTab?.name || "this tab"} places={savePlaces} blocked={isTodoTabActive || startupChooserOpen || !savedTab} onBlocked={() => { if (isTodoTabActive) showToast("Your tasks save by themselves"); }} />
      {browserFilesOpen && <Suspense fallback={null}><BrowserFilesDialog isDarkTheme={isDarkTheme} openIds={canvasTabs.map((tab) => tab.browserFileId).filter(Boolean)} onOpen={openBrowserFile} onRename={renameBrowserFile} onDelete={deleteBrowserFile} onClose={closeBrowserFiles} /></Suspense>}
      <Suspense fallback={null}><WritingCheck /></Suspense>
      {cloudSaveDialogOpen && <CloudSaveDialog isDarkTheme={isDarkTheme} initialName={cloudSessionRef.current.active && !cloudDetached ? (cloudSessionRef.current.name || "Cloud diagram") : (currentFile?.name || canvasTabs.find((tab) => tab.id === activeCanvasId)?.name || "Untitled drawing")} onClose={() => setCloudSaveDialogOpen(false)} onSave={saveDrawingToCloud} onOpenByodb={() => setByodbModalOpen(true)} />}
      <Suspense fallback={null}><StorageTargetNotice isDarkTheme={isDarkTheme} onOpenStorage={() => setByodbModalOpen(true)} /></Suspense>
      {byodbModalOpen && <Suspense fallback={null}><DeveloperStudioInspector isDarkTheme={isDarkTheme} centered={startupChooserOpen || noOpenCanvas} onClose={() => setByodbModalOpen(false)} onConnected={(info) => showToast(info?.mode === "custom_postgres" ? "Connected to Custom Postgres" : info?.mode === "neon_cloud" ? "Switched to Cloud storage" : "Switched to This Device storage", "success")} /></Suspense>}
      {designStudioOpen && (
        <CreateDesignScreen
          isDarkTheme={isDarkTheme}
          onClose={() => setDesignStudioOpen(false)}
          onCreate={openTemplate}
          here={isDrawingInPage ? "This drawing" : !startupChooserOpen && isDrawingTab(canvasTabs.find((tab) => tab.id === activeCanvasId)) && apiRef.current?.getSceneElements?.().length ? "This canvas" : ""}
        />
      )}
      {dockerStudioOpen && <DockerComposeStudio onClose={() => setDockerStudioOpen(false)} onCreateDiagram={createComposeDiagram} onCompare={createComparison} onSwitch={openDevOpsStudio} diagramTabs={studioTabs} blankStart={startupChooserOpen} />}
      {kubernetesStudioOpen && <KubernetesStudio onClose={() => setKubernetesStudioOpen(false)} onCreateDiagram={createKubernetesDiagram} onApplyResourceYaml={applyKubernetesResourceYaml} onCompare={createComparison} onSwitch={openDevOpsStudio} diagramTabs={studioTabs} blankStart={startupChooserOpen} />}
      {sqlStudioOpen && <SqlStudio onClose={() => setSqlStudioOpen(false)} onCreateDiagram={createSqlDiagram} onCompare={createComparison} onSwitch={openDevOpsStudio} diagramTabs={studioTabs} blankStart={startupChooserOpen} />}
      {terraformStudioOpen && <TerraformStudio onClose={() => setTerraformStudioOpen(false)} onCreateDiagram={createTerraformDiagram} onCompare={createComparison} onSwitch={openDevOpsStudio} diagramTabs={studioTabs} blankStart={startupChooserOpen} />}
      {actionsStudioOpen && <ActionsStudio onClose={() => setActionsStudioOpen(false)} onCreateDiagram={createWorkflowDiagram} onCompare={createComparison} onSwitch={openDevOpsStudio} diagramTabs={studioTabs} blankStart={startupChooserOpen} />}
      </Suspense>
    </div>
  );
}
export default App;
