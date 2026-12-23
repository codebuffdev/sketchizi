import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { PALETTE_COUNT, PALETTE_PRIMITIVES, filterPalette } from "./features/system-design/primitives.js";
import "./features/system-design/systemDesignPalette.css";
import { PaletteBadge } from "./features/system-design/PrimitiveIcon.jsx";
import {
  SEARCH_STORAGE_KEY,
  VIEW_MODE_STORAGE_KEY,
  getActiveCollectionTitle,
  getHighlightSegments,
  getSubcategoryOptions,
  iconSelectionKey,
  loadStoredViewMode,
  resolveDisplayedIcons,
  sourceLabel,
} from "./features/icon-library/iconPanelUtils";
import { SKETCH_CATEGORIES, sketchCategoryCounts, sketchIcons } from "./features/icon-library/sketch/sketchIconCatalog.js";
import { buildAllIcons, indexByKey, refreshStoredIcon } from "./features/icon-library/catalog/iconCatalog.js";
import { getIconSource, sourceIdOf } from "./features/icon-library/catalog/iconSources.js";
import { searchIcons } from "./features/icon-library/catalog/iconSearchIndex.js";
import VirtualIconGrid from "./features/icon-library/VirtualIconGrid.jsx";
import SkIcon from "./ui/icons/SkIcon.jsx";

const COLLECTION_STORAGE_KEY = "sketchizi:icon-library-collection:v1";
const INCLUDE_STORAGE_KEY = "sketchizi:icon-library-include:v1";
// Collections that stay out of All Icons until the person adds them with an "Include …" chip.
const INCLUDABLE_SOURCES = ["aws", "kubernetes", "system-design"];
const REMEMBERED_SOURCES = new Set(["all", "eraser", "aws", "kubernetes", "networking", "uml", "mindmaps", "sketch", "system-design"]);

function readStored(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// Broken or unreachable artwork shows a neutral placeholder instead of a broken-image glyph.
function handleArtworkError(event) {
  const img = event.currentTarget;
  if (img.dataset.failed) return;
  img.dataset.failed = "1";
  img.closest(".sk-icon-stage")?.classList.add("is-missing");
}

function attributionLine(icon) {
  const source = getIconSource(sourceIdOf(icon));
  return source ? `${source.label} · ${source.attribution}` : "";
}

// Collection glyphs: brand collections keep their official logos; Sketchizi's own collections use the UI family.
const COLLECTION_GLYPHS = { networking: "network", mindmaps: "mindmap", uml: "uml", sketch: "pencil", eraser: "library", "system-design": "components" };

function SourceCategoryIcon({ id }) {
  if (id === "aws") return <img className="sk-source-brand-icon sk-source-brand-icon-aws" src="/icons/aws.svg" alt="" aria-hidden="true" />;
  if (id === "kubernetes") return <img className="sk-source-brand-icon sk-source-brand-icon-k8s" src="/icons/k8s-kubernetes.svg" alt="" aria-hidden="true" />;
  return <SkIcon name={COLLECTION_GLYPHS[id] || "library"} size={16} />;
}

function renderHighlightedText(text, query) {
  const segments = getHighlightSegments(text, query);
  if (segments.length === 1 && !segments[0].match) return segments[0].text;
  return segments.map((segment, index) =>
    segment.match ? (
      <mark key={index} className="library-search-highlight">
        {segment.text}
      </mark>
    ) : (
      <span key={index}>{segment.text}</span>
    ),
  );
}

export default function IconLibraryPanel({
  searchRef,
  search,
  setSearch,
  activeCategory,
  setActiveCategory,
  activeAwsCategory,
  setActiveAwsCategory,
  activeKubernetesCategory,
  setActiveKubernetesCategory,
  favorites,
  recentIcons,
  eraserCatalog,
  eraserSyncError,
  remoteLoading,
  visibleIcons,
  umlIcons,
  mindMapIcons,
  createStarterMindMap,
  awsIcons,
  awsCategories,
  awsCategoryCounts,
  kubernetesIcons,
  kubernetesCategories,
  kubernetesCategoryCounts,
  networkingIcons,
  iconDisplayLimit,
  setIconDisplayLimit,
  iconListRef,
  draggingIcon,
  handleIconClick,
  handleIconPointerDown,
  handleIconMouseDown,
  handleDragStart,
  isFavorite,
  toggleFavorite,
  remoteError,
  onClose,
  assignmentMode = false,
  assignmentTargetLabel = "",
  onCancelAssignment,
  initialSource = "all",
  open = true,
}) {
  const [activeSource, setActiveSource] = useState("all");
  // Specialized collections (AWS, Kubernetes, System Design) stay out of All Icons unless the user includes them.
  const [includedSpecialized, setIncludedSpecialized] = useState(() => {
    const stored = readStored(INCLUDE_STORAGE_KEY, []);
    return Array.isArray(stored) ? stored.filter((id) => INCLUDABLE_SOURCES.includes(id)) : [];
  });
  // Ranking runs on a deferred copy of the query so typing never waits on a large result set.
  const deferredSearch = useDeferredValue(search);
  const [activeSketchCategory, setActiveSketchCategory] = useState("All");
  const [viewMode, setViewMode] = useState(loadStoredViewMode);
  const [selectedIconId, setSelectedIconId] = useState(null);
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(SEARCH_STORAGE_KEY) || "[]");
      return Array.isArray(stored) ? stored.filter((item) => typeof item === "string").slice(0, 4) : [];
    } catch {
      return [];
    }
  });

  const systemDesignIcons = useMemo(() => PALETTE_PRIMITIVES.map((primitive) => ({
    id: primitive.kind,
    kind: primitive.kind,
    name: primitive.label,
    subtitle: primitive.subtitle,
    category: "System Design",
    sdCategory: primitive.category,
    source: "system-design",
    tags: [primitive.category, primitive.shortLabel, primitive.defaultProtocol],
    searchAliases: primitive.aliases || [],
    // The SVG preview is rendered by PaletteBadge; this data URI keeps the
    // shared icon-library search/favorites/recent pipeline source-agnostic.
    src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3C/svg%3E",
  })), []);
  const systemDesignPalette = useMemo(() => {
    const byKind = new Map(systemDesignIcons.map((icon) => [icon.kind, icon]));
    const { total, groups } = filterPalette(search);
    return { total, groups: groups.map((group) => ({ ...group, items: group.items.map((item) => byKind.get(item.kind)).filter(Boolean) })) };
  }, [systemDesignIcons, search]);
  const iconsBySource = useMemo(() => ({
    eraser: eraserCatalog || [],
    sketch: sketchIcons,
    uml: umlIcons || [],
    mindmaps: mindMapIcons || [],
    networking: networkingIcons || [],
    "system-design": systemDesignIcons,
    aws: awsIcons || [],
    kubernetes: kubernetesIcons || [],
  }), [eraserCatalog, umlIcons, mindMapIcons, networkingIcons, systemDesignIcons, awsIcons, kubernetesIcons]);
  const allIcons = useMemo(
    () => buildAllIcons(iconsBySource, { include: includedSpecialized }),
    [iconsBySource, includedSpecialized],
  );
  const totalIconCount = useMemo(
    () => Object.values(iconsBySource).reduce((sum, items) => sum + items.length, 0),
    [iconsBySource],
  );
  // Saved and recent entries are stored copies; resolve them against the live catalog by their stable key so a
  // refreshed collection (new artwork URL) is used, with the stored copy as the fallback.
  const iconsByKey = useMemo(() => indexByKey(Object.values(iconsBySource)), [iconsBySource]);
  const liveFavorites = useMemo(() => (favorites || []).map((icon) => refreshStoredIcon(icon, iconsByKey)), [favorites, iconsByKey]);
  const liveRecentIcons = useMemo(() => (recentIcons || []).map((icon) => refreshStoredIcon(icon, iconsByKey)), [recentIcons, iconsByKey]);
  const toggleIncluded = (sourceId) => {
    setIncludedSpecialized((current) => {
      const next = current.includes(sourceId) ? current.filter((id) => id !== sourceId) : [...current, sourceId];
      writeStored(INCLUDE_STORAGE_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(SEARCH_STORAGE_KEY, JSON.stringify(recentSearches));
    } catch {}
  }, [recentSearches]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {}
  }, [viewMode]);

  useEffect(() => {
    const handleShortcut = (event) => {
      // Escape is handled centrally by useSketchiziEscape (layered, edge-scoped).
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName));
      if (!isTyping) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut, true);
    return () => window.removeEventListener("keydown", handleShortcut, true);
  }, [searchRef]);

  const chooseSource = (source) => {
    setActiveSource(source);
    if (!assignmentMode && REMEMBERED_SOURCES.has(source)) writeStored(COLLECTION_STORAGE_KEY, source);
    setIconDisplayLimit(120);
    if (source !== "kubernetes") setActiveKubernetesCategory("All");
    if (source !== "aws") setActiveAwsCategory("All");
    if (source !== "sketch") setActiveSketchCategory("All");
    if (source === "all" || source === "eraser") {
      setActiveCategory("Eraser Icons");
      if (source === "all") {
        setActiveAwsCategory("All");
        setActiveKubernetesCategory("All");
      }
    } else if (source === "aws") {
      setActiveCategory("AWS Architecture");
      setActiveAwsCategory("All");
      setActiveKubernetesCategory("All");
    } else if (source === "kubernetes") {
      setActiveCategory("Kubernetes");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "networking") {
      setActiveCategory("Networking");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "uml") {
      setActiveCategory("UML Diagrams");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "sketch") {
      setActiveCategory("Sketch");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "mindmaps") {
      setActiveCategory("Mind Maps");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "favorites") {
      setActiveCategory("Favorites");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "system-design") {
      setActiveCategory("System Design");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    } else if (source === "recent") {
      setActiveCategory("Recently Used");
      setActiveKubernetesCategory("All");
      setActiveAwsCategory("All");
    }
  };

  const rememberSearch = (value = search) => {
    const normalized = value.trim();
    if (!normalized) return;
    setRecentSearches((current) =>
      [normalized, ...current.filter((item) => item.toLowerCase() !== normalized.toLowerCase())].slice(0, 4),
    );
  };

  const displayedIcons = useMemo(() => {
    const query = deferredSearch.trim();
    if (activeSource === "system-design") return systemDesignPalette.groups.flatMap((group) => group.items);
    if (activeSource === "all" || activeSource === "eraser" || activeSource === "favorites" || activeSource === "recent") {
      return resolveDisplayedIcons({
        activeSource,
        search: query,
        allIcons,
        eraserCatalog,
        visibleIcons,
        favorites: liveFavorites,
        recentIcons: liveRecentIcons,
      });
    }
    if (["aws", "kubernetes", "networking", "uml", "mindmaps"].includes(activeSource) || activeSource === "sketch") {
      return resolveDisplayedIcons({
        activeSource,
        search: query,
        allIcons,
        eraserCatalog,
        visibleIcons,
        favorites: liveFavorites,
        recentIcons: liveRecentIcons,
        awsIcons,
        activeAwsCategory,
        kubernetesIcons,
        activeKubernetesCategory,
        networkingIcons,
        umlIcons,
        mindMapIcons,
        sketchIcons,
        activeSketchCategory,
      });
    }
    return resolveDisplayedIcons({
      activeSource,
      search: query,
      allIcons,
      eraserCatalog,
      visibleIcons,
      favorites: liveFavorites,
      recentIcons: liveRecentIcons,
    });
  }, [
    activeSource,
    deferredSearch,
    allIcons,
    eraserCatalog,
    visibleIcons,
    liveFavorites,
    liveRecentIcons,
    awsIcons,
    activeAwsCategory,
    kubernetesIcons,
    activeKubernetesCategory,
    networkingIcons,
    umlIcons,
    mindMapIcons,
    activeSketchCategory,
    systemDesignIcons,
    systemDesignPalette,
  ]);

  const assignmentIcons = assignmentMode ? displayedIcons.filter((icon) => icon.source !== "system-design") : displayedIcons;
  const shownIcons = assignmentIcons;
  // When All Icons hides a specialized collection, say how many matches it holds instead of silently dropping them.
  const hiddenMatches = useMemo(() => {
    const query = deferredSearch.trim();
    if (activeSource !== "all" || !query) return [];
    return INCLUDABLE_SOURCES
      .filter((id) => !includedSpecialized.includes(id))
      .map((id) => ({ id, count: searchIcons(iconsBySource[id], query).length }))
      .filter((entry) => entry.count > 0);
  }, [activeSource, deferredSearch, includedSpecialized, iconsBySource]);

  const renderIconCard = (icon) => {
                const favorite = isFavorite(icon);
                const selectionKey = iconSelectionKey(icon);
                const isSelected = selectedIconId === selectionKey;
                const isDragging = draggingIcon?.icon?.id === icon.id;
                const collectionMeta = sourceLabel(icon);
                return (
                  <div
                    key={`${icon.category || icon.source}-${icon.id}`}
                    data-virtual-item=""
                    className={`icon-card library-icon-card sk-icon-card ${isDragging ? "is-drag-source" : ""} ${isSelected ? "is-selected" : ""} ${favorite ? "has-favorite" : ""}`}
                    onPointerDown={(event) => { if (!assignmentMode) handleIconPointerDown(event, icon); }}
                    onMouseDown={(event) => { if (!assignmentMode) handleIconMouseDown(event, icon); }}
                    onDragStart={(event) => { if (assignmentMode) event.preventDefault(); else handleDragStart(event, icon); }}
                    draggable={!assignmentMode}
                  >
                    <button
                      type="button"
                      className="sk-icon-card-main"
                      onClick={() => {
                        setSelectedIconId(selectionKey);
                        handleIconClick(icon);
                      }}
                      title={assignmentMode ? `Assign ${icon.name} to ${assignmentTargetLabel}` : [`${icon.name} — Click or drag onto canvas`, attributionLine(icon)].filter(Boolean).join("\n")}
                      aria-label={assignmentMode ? `Assign ${icon.name} to node` : `Add ${icon.name} to canvas`}
                      aria-pressed={isSelected}
                    >
                      <span className="icon-preview library-icon-preview sk-icon-stage">
                        {icon.source === "system-design" ? <PaletteBadge kind={icon.kind} /> : <img src={icon.src} alt="" draggable={false} loading="lazy" decoding="async" onError={handleArtworkError} />}
                      </span>
                      <span className="library-icon-card-content sk-icon-card-text">
                        <span className="icon-name sk-icon-name">
                          {renderHighlightedText(icon.name, search)}
                        </span>
                        {viewMode === "list" && (
                          <span className="icon-subtitle sk-icon-subtitle">{collectionMeta}</span>
                        )}
                      </span>
                    </button>

                    <div className="library-icon-card-actions sk-icon-actions">
                      <button
                        type="button"
                        className={`favorite-button sk-fav-btn ${favorite ? "active is-favorite" : ""}`}
                        title={favorite ? `Remove ${icon.name} from saved` : `Save ${icon.name}`}
                        aria-label={favorite ? `Remove ${icon.name} from saved` : `Save ${icon.name}`}
                        aria-pressed={favorite}
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          toggleFavorite(icon);
                        }}
                      >
                        <SkIcon name={favorite ? "star-filled" : "star"} size={12} />
                      </button>

                      <button
                        type="button"
                        className="library-add-icon sk-add-btn"
                        title={`Insert ${icon.name} at canvas center`}
                        aria-label={`Insert ${icon.name}`}
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setSelectedIconId(selectionKey);
                          handleIconClick(icon);
                        }}
                      >
                        <SkIcon name="plus" size={12} strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                );
  };

  const sourceTabs = [
    { id: "system-design", label: `System Design (${PALETTE_COUNT})` },
    { id: "aws", label: "AWS" },
    { id: "networking", label: "Networking" },
    { id: "kubernetes", label: "Kubernetes" },
    { id: "mindmaps", label: "Mind Maps" },
    { id: "uml", label: "UML" },
    { id: "sketch", label: `Sketch (${sketchIcons.length})` },
    { id: "eraser", label: "Essentials" },
    { id: "all", label: "All" },
  ];
  useEffect(() => {
    // An explicit source (e.g. System Design for node assignment) wins; otherwise reopen the last collection used.
    const remembered = readStored(COLLECTION_STORAGE_KEY, "all");
    const target = initialSource && initialSource !== "all"
      ? initialSource
      : !assignmentMode && REMEMBERED_SOURCES.has(remembered) ? remembered : "all";
    if (target !== activeSource) chooseSource(target);
  }, [initialSource]);

  const collectionTitle = getActiveCollectionTitle(activeSource);
  return (
    <aside className="library-panel library-panel-redesign sk-icon-panel" aria-label="Icon Library" role="dialog" aria-modal="false">
      <header className="sk-icon-panel-header">
        <div className="sk-icon-panel-heading">
          <h2 className="sk-icon-panel-title">{assignmentMode ? "Assign Icon to Node" : "Icon Library"}</h2>
          <span className="sk-icon-panel-count" aria-label={`${totalIconCount.toLocaleString()} available icons`}>({totalIconCount.toLocaleString()})</span>
        </div>

        <div className="sk-icon-panel-header-controls">
          <div className="sk-view-toggle" role="group" aria-label="Icon view mode">
            <button
              type="button"
              className={`sk-view-toggle-btn ${viewMode === "grid" ? "is-active" : ""}`}
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
              title="Grid view"
            >
              <SkIcon name="grid" size={13} />
            </button>
            <button
              type="button"
              className={`sk-view-toggle-btn ${viewMode === "list" ? "is-active" : ""}`}
              onClick={() => setViewMode("list")}
              aria-label="List view"
              aria-pressed={viewMode === "list"}
              title="List view"
            >
              <SkIcon name="list" size={13} />
            </button>
          </div>

          <button
            type="button"
            className="sk-icon-panel-close"
            onClick={() => (assignmentMode ? onCancelAssignment?.() : onClose?.())}
            aria-label="Close icon library"
            title="Close (Esc)"
          >
            <SkIcon name="close" size={13} />
          </button>
        </div>
      </header>

      <div className="library-panel-body library-panel-redesign-body sk-icon-panel-body">
        <div className="search-wrap library-search-wrap sk-search-wrap">
          <SkIcon name="search" className="library-search-icon sk-search-icon" size={15} />
          <input
            ref={searchRef}
            className="search sk-search-input"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setIconDisplayLimit(120);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") rememberSearch();
              if (event.key === "Escape" && search) {
                event.preventDefault();
                event.stopPropagation();
                setSearch("");
                setIconDisplayLimit(120);
              }
            }}
            onBlur={() => rememberSearch()}
            placeholder={assignmentMode ? `Search technology icons for ${assignmentTargetLabel}...` : "Search icons..."}
            aria-label="Search icons, tags, or categories"
          />
          {search ? (
            <button
              type="button"
              className="library-search-clear sk-search-clear"
              onClick={() => {
                setSearch("");
                setIconDisplayLimit(120);
                searchRef.current?.focus();
              }}
              aria-label="Clear icon search"
              title="Clear search"
            >
              <SkIcon name="close" size={12} />
            </button>
          ) : (
            <kbd className="sk-search-kbd" aria-hidden="true">/</kbd>
          )}
        </div>

        <nav className="sk-scope-tabs" aria-label="Icon quick filters">
          <button
            type="button"
            className={`sk-scope-tab ${activeSource === "all" ? "is-active" : ""}`}
            aria-pressed={activeSource === "all"}
            onClick={() => chooseSource("all")}
          >
            All icons
          </button>
          <button
            type="button"
            className={`sk-scope-tab ${activeSource === "system-design" ? "is-active" : ""}`}
            aria-pressed={activeSource === "system-design"}
            onClick={() => chooseSource("system-design")}
          >
            System Design ({PALETTE_COUNT})
          </button>
          <button
            type="button"
            className={`sk-scope-tab ${activeSource === "favorites" ? "is-active" : ""}`}
            aria-pressed={activeSource === "favorites"}
            onClick={() => chooseSource("favorites")}
          >
            Saved{favorites.length > 0 ? ` (${favorites.length})` : ""}
          </button>
          <button
            type="button"
            className={`sk-scope-tab ${activeSource === "recent" ? "is-active" : ""}`}
            aria-pressed={activeSource === "recent"}
            onClick={() => chooseSource("recent")}
          >
            Recent{recentIcons.length > 0 ? ` (${recentIcons.length})` : ""}
          </button>
        </nav>

        <div className="sk-unified-category-bar">
          <label className="sk-unified-category-label" htmlFor="sk-icon-category">Category</label>
          <select
            id="sk-icon-category"
            className="sk-unified-category-select"
            aria-label="Icon category"
            value={activeSource === "aws" && activeAwsCategory !== "All"
              ? `aws:${activeAwsCategory}`
              : activeSource === "kubernetes" && activeKubernetesCategory !== "All"
                ? `kubernetes:${activeKubernetesCategory}`
                : activeSource === "sketch" && activeSketchCategory !== "All"
                  ? `sketch:${activeSketchCategory}`
                  : ["favorites", "recent"].includes(activeSource) ? "all" : activeSource}
            onChange={(event) => {
              const value = event.target.value;
              const separator = value.indexOf(":");
              if (separator < 0) {
                chooseSource(value);
                return;
              }
              const source = value.slice(0, separator);
              const category = value.slice(separator + 1);
              chooseSource(source);
              if (source === "aws") setActiveAwsCategory(category);
              if (source === "kubernetes") setActiveKubernetesCategory(category);
              if (source === "sketch") setActiveSketchCategory(category);
            }}
          >
            <option value="system-design">System Design ({PALETTE_COUNT})</option>
            <option value="all">All icons ({allIcons.length.toLocaleString()})</option>
            <optgroup label="Collections">
              {sourceTabs.filter((tab) => tab.id !== "all" && tab.id !== "system-design").map((tab) => (
                <option key={tab.id} value={tab.id}>{tab.label}</option>
              ))}
            </optgroup>
            <optgroup label="Sketch categories">
              {getSubcategoryOptions({ activeSource: "sketch", sketchCategories: SKETCH_CATEGORIES, sketchCategoryCounts }).map((option) => (
                <option key={`sketch:${option.value}`} value={`sketch:${option.value}`}>
                  {option.label} ({option.count})
                </option>
              ))}
            </optgroup>
            {["aws", "kubernetes"].map((source) => {
              const options = getSubcategoryOptions({
                activeSource: source,
                awsCategories, awsCategoryCounts,
                kubernetesCategories, kubernetesCategoryCounts,
              });
              return (
                <optgroup key={source} label={source === "aws" ? "AWS categories" : "Kubernetes categories"}>
                  {options.map((option) => (
                    <option key={`${source}:${option.value}`} value={`${source}:${option.value}`}>
                      {option.label} ({option.count})
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </div>

        {activeSource === "all" && (
          <div className="sk-include-bar" role="group" aria-label="Collections searched by All icons">
            <span className="sk-include-label">Also search</span>
            {INCLUDABLE_SOURCES.map((id) => (
              <button
                key={id}
                type="button"
                className={`sk-include-chip ${includedSpecialized.includes(id) ? "is-on" : ""}`}
                aria-pressed={includedSpecialized.includes(id)}
                onClick={() => toggleIncluded(id)}
                title={`${includedSpecialized.includes(id) ? "Remove" : "Include"} ${getIconSource(id).label} in All icons`}
              >
                {includedSpecialized.includes(id) ? <SkIcon name="check" size={11} strokeWidth={2} /> : <span aria-hidden="true">+</span>}
                {getIconSource(id).shortLabel || getIconSource(id).label}
              </button>
            ))}
          </div>
        )}

        {activeSource === "mindmaps" && createStarterMindMap && !search.trim() && (
          <div className="sk-quick-starter-bar">
            <button
              type="button"
              className="sk-quick-starter-btn"
              onClick={() => createStarterMindMap()}
            >
              <SourceCategoryIcon id="mindmaps" />
              <span>Insert starter mind map</span>
            </button>
          </div>
        )}

        {recentSearches.length > 0 && !search.trim() && (
          <section className="library-recent-searches sk-recent-searches" aria-label="Recent searches">
            <div className="library-recent-chips sk-recent-chips">
              {recentSearches.map((term) => (
                <button
                  type="button"
                  key={term}
                  className="library-recent-chip sk-recent-chip"
                  onClick={() => {
                    setActiveSource("all");
                    setActiveCategory("Eraser Icons");
                    setSearch(term);
                    setIconDisplayLimit(120);
                  }}
                >
                  {term}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="sk-recent-clear"
              onClick={() => setRecentSearches([])}
              aria-label="Clear recent searches"
            >
              Clear
            </button>
          </section>
        )}

        {activeSource === "eraser" && !search.trim() && eraserSyncError && (
          <div className="library-inline-status sk-inline-status" role="status">
            {eraserSyncError}
          </div>
        )}

        <div className="sk-icon-compact-results-meta" role="status" aria-live="polite">
          {activeSource === "system-design"
            ? <span className="sk-pal-count">COMPONENTS <b>{systemDesignPalette.total}</b></span>
            : <>{displayedIcons.length.toLocaleString()} {search.trim() ? "results" : "icons"}{activeSource !== "all" ? ` · ${collectionTitle}` : ""}</>}
          {hiddenMatches.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="sk-hidden-matches"
              onClick={() => toggleIncluded(entry.id)}
              title={`Include ${getIconSource(entry.id).label} in All icons`}
            >
              +{entry.count.toLocaleString()} in {getIconSource(entry.id).shortLabel || getIconSource(entry.id).label}
            </button>
          ))}
        </div>
        <section className="icons library-results sk-icon-results" aria-label="Icon results">
          {/* Nothing is listed while the drawer is closed: its artwork would be downloaded on every page load. */}
          {!open ? null : remoteLoading && activeSource === "eraser" && displayedIcons.length === 0 ? (
            <div className="empty sk-icon-empty">Loading icons…</div>
          ) : activeSource === "system-design" && !assignmentMode && systemDesignPalette.groups.length > 0 ? (
            <div ref={iconListRef} className="sk-pal-scroll" role="list" aria-label="System Design components">
              {systemDesignPalette.groups.map((group) => (
                <section key={group.id} className={`sk-pal-group is-${group.tone}`} role="listitem" aria-label={group.label}>
                  <h3 className="sk-pal-heading"><span>{group.label}</span><em>{group.items.length}</em></h3>
                  <div className={`icon-grid library-icon-grid sk-icon-grid ${viewMode === "list" ? "is-list-view" : "is-grid-view"}`}>
                    {group.items.map(renderIconCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : shownIcons.length > 0 ? (
            <VirtualIconGrid
              gridRef={iconListRef}
              className={`icon-grid library-icon-grid sk-icon-grid ${viewMode === "list" ? "is-list-view" : "is-grid-view"}`}
              items={shownIcons}
              renderItem={renderIconCard}
              columns={viewMode === "list" ? 1 : 3}
              estimatedRowHeight={viewMode === "list" ? 42 : 84}
              resetKey={`${activeSource}|${deferredSearch}|${viewMode}|${activeAwsCategory}|${activeKubernetesCategory}|${activeSketchCategory}|${includedSpecialized.join(",")}`}
            />
          ) : (
            <div className="empty library-empty sk-icon-empty">
              <p className="sk-icon-empty-title">
                {activeSource === "favorites" || activeCategory === "Favorites"
                  ? "No saved icons yet"
                  : activeSource === "recent" || activeCategory === "Recently Used"
                    ? "No recently used icons yet"
                    : remoteError || (search.trim() ? `No icons match “${search.trim()}”` : "No icons available")}
              </p>
              <p className="sk-icon-empty-desc">
                {activeSource === "favorites" || activeCategory === "Favorites"
                  ? "Click the star on any icon to pin it here."
                  : activeSource === "recent" || activeCategory === "Recently Used"
                    ? "Icons you add to the canvas will appear here."
                    : "Try a different keyword or switch back to All."}
              </p>
              {(search.trim() || activeSource !== "all") && (
                <button
                  type="button"
                  className="sk-icon-empty-action"
                  onClick={() => {
                    setSearch("");
                    chooseSource("all");
                  }}
                >
                  {search.trim() ? "Clear search" : "Browse all icons"}
                </button>
              )}
            </div>
          )}
        </section>
        <p className="sk-icon-compact-hint">Click to insert <span aria-hidden="true">·</span> Drag to place</p>
      </div>
    </aside>
  );
}
