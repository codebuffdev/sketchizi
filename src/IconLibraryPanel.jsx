import { useDeferredValue, useEffect, useMemo, useState } from "react";
import "./features/system-design/systemDesignPalette.css";
import "./styles/icon-library-panel.css";
import { filterPalette } from "./features/system-design/primitives.js";
import { PaletteBadge } from "./features/system-design/PrimitiveIcon.jsx";
import { catalogKey } from "./features/icon-library/catalog/iconCatalog.js";
import { getIconSource, sourceIdOf } from "./features/icon-library/catalog/iconSources.js";
import { MORE_PACKS, PACK_TABS, isMorePack, packLabel, shapesOf } from "./features/icon-library/packs/iconPacks.js";
import { searchPacks } from "./features/icon-library/packs/searchPacks.js";
import { iconNamesShown, showIconNames } from "./features/icon-library/iconNameChoice.js";
import { iconPicture, loadIconPicture } from "./features/icon-library/iconArt.js";
import { useIconPacks } from "./features/icon-library/useIconPacks.js";
import VirtualIconGrid from "./features/icon-library/VirtualIconGrid.jsx";
import SkIcon from "./ui/icons/SkIcon.jsx";

const COLUMNS = 5;
// What "All" shows of each pack: whole rows of five.
const OVERVIEW = [["basic", 15], ["logos", 15], ["aws", 10], ["azure", 5], ["gcp", 5], ["kubernetes", 5]];
const RESULTS_PER_PACK = 10;
const RESULTS_OF_OPEN_PACK = 200;

const categoryOf = (icon) => (icon.sketchCategory || icon.category || "").replace(/^Resources \/ /, "").replace("Networking Content Delivery", "Networking").replace("Management Governance", "Management Tools").replace(/^IoT$/, "Internet of Things");

// Broken or unreachable artwork shows a neutral placeholder instead of a broken-image glyph.
function handleArtworkError(event) {
  event.currentTarget.closest(".icon-lib-art")?.classList.add("is-missing");
}

function Artwork({ icon }) {
  const [, setLoaded] = useState(false);
  const picture = iconPicture(icon.src);
  useEffect(() => {
    if (picture) return undefined;
    let shown = true;
    loadIconPicture(icon.src).then(() => { if (shown) setLoaded((value) => !value); });
    return () => { shown = false; };
  }, [picture, icon.src]);
  return <img src={picture || undefined} className={icon.dark ? "is-dark-art" : undefined} alt="" draggable={false} loading="lazy" decoding="async" onError={handleArtworkError} />;
}

function tooltip(icon) {
  const source = getIconSource(sourceIdOf(icon));
  return [icon.fullName || icon.name, source?.attribution].filter(Boolean).join("\n");
}

export default function IconLibraryPanel({
  open = true,
  searchRef,
  search,
  setSearch,
  eraserCatalog,
  networkingIcons,
  favorites,
  recentIcons,
  isFavorite,
  toggleFavorite,
  draggingIcon,
  handleIconClick,
  handleIconPointerDown,
  handleIconMouseDown,
  createStarterMindMap,
  onClose,
  initialSource = "all",
  assignmentMode = false,
  assignmentTargetLabel = "",
  onCancelAssignment,
}) {
  const [view, setView] = useState("all");
  const [category, setCategory] = useState("");
  const [withNames, setWithNames] = useState(iconNamesShown);
  // Results follow a deferred copy of the query, so typing never waits for thousands of names.
  const query = useDeferredValue(search).trim();
  // What "All" lists on top stays put while icons are being added: a list that moves makes the next click miss.
  const listedKey = `${open}|${view}`;
  const [top, setTop] = useState({ key: listedKey, recentIcons, favorites });
  if (top.key !== listedKey) setTop({ key: listedKey, recentIcons, favorites });
  const { packs: allPacks, saved, recent, loading, failed, retry } = useIconPacks({ open, eraserCatalog, networkingIcons, favorites: view === "all" ? top.favorites : favorites, recentIcons: top.recentIcons });
  // A System Design part cannot be the picture of another System Design part.
  const packs = useMemo(() => (assignmentMode ? { ...allPacks, "system-design": [] } : allPacks), [allPacks, assignmentMode]);

  const openView = (id) => { setView(id); setCategory(""); };
  useEffect(() => {
    if (!open) return;
    if (assignmentMode) openView("all");
    else if (initialSource && initialSource !== "all") openView(initialSource);
  }, [open, assignmentMode, initialSource]);

  useEffect(() => {
    if (!open) return undefined;
    // Escape is handled centrally by useSketchiziEscape (layered, edge-scoped).
    const handleShortcut = (event) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", handleShortcut, true);
    return () => window.removeEventListener("keydown", handleShortcut, true);
  }, [open, searchRef]);

  const results = useMemo(() => {
    if (!open || !query) return null;
    if (view === "saved") return searchPacks({ basic: saved }, query).map((group) => ({ ...group, id: group.id === "basic" ? "saved" : group.id, label: group.id === "basic" ? "Saved" : group.label }));
    return searchPacks(packs, query, { first: view });
  }, [open, query, packs, saved, view]);
  const best = results?.[0]?.icons[0] || null;

  const packIcons = view === "saved" ? saved : packs[view] || [];
  const categories = useMemo(() => (view === "basic" ? ["Shapes"] : ["aws", "kubernetes", "sketch"].includes(view) ? [...new Set(packIcons.map(categoryOf))].filter(Boolean).sort() : []), [view, packIcons]);
  const listed = category && view === "basic" ? shapesOf(packIcons) : category ? packIcons.filter((icon) => categoryOf(icon) === category) : packIcons;

  const card = (icon) => {
    const favorite = isFavorite(icon);
    const key = catalogKey(icon);
    return (
      <div
        key={key}
        data-virtual-item=""
        className={`icon-lib-card${best === icon ? " is-best" : ""}${draggingIcon && catalogKey(draggingIcon.icon) === key ? " is-dragged" : ""}`}
        onPointerDown={(event) => { if (!assignmentMode) handleIconPointerDown(event, icon); }}
        onMouseDown={(event) => { if (!assignmentMode) handleIconMouseDown(event, icon); }}
      >
        <button
          type="button"
          className="icon-lib-add"
          onClick={() => handleIconClick(icon)}
          title={tooltip(icon)}
          aria-label={assignmentMode ? `Assign ${icon.name} to ${assignmentTargetLabel || "node"}` : `Add ${icon.name} to canvas`}
        >
          <span className="icon-lib-art">
            {icon.source === "system-design"
              ? <PaletteBadge kind={icon.kind} />
              : <Artwork icon={icon} />}
          </span>
          <span className="icon-lib-name">{icon.name}</span>
        </button>
        <button
          type="button"
          className={`favorite-button icon-lib-star${favorite ? " is-on" : ""}`}
          title={favorite ? "Remove from saved" : "Save"}
          aria-label={favorite ? `Remove ${icon.name} from saved` : `Save ${icon.name}`}
          aria-pressed={favorite}
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => toggleFavorite(icon)}
        >
          <SkIcon name={favorite ? "star-filled" : "star"} size={12} />
        </button>
      </div>
    );
  };

  const section = ({ id, label, icons, total = icons.length, more = true }) => icons.length > 0 && (
    <section key={id} className="icon-lib-section" aria-label={label}>
      <header className="icon-lib-heading">
        <h3>{label}</h3>
        {more && total > icons.length && (
          <button type="button" onClick={() => openView(id)} aria-label={`See all ${label}`}>See all <SkIcon name="chevron-right" size={12} /></button>
        )}
      </header>
      <div className="icon-lib-grid">{icons.map(card)}</div>
    </section>
  );
  const preview = (id, count, icons = packs[id] || []) => section({ id, label: packLabel(id), icons: icons.slice(0, count), total: icons.length });

  const loadingNote = loading && <p className="icon-lib-note" role="status">Loading icons…</p>;
  const failedNote = failed && (
    <p className="icon-lib-note" role="status">Some icons could not be loaded. <button type="button" onClick={retry}>Try again</button></p>
  );

  let content;
  if (!open) {
    // Nothing is listed while the panel is closed: its artwork would be downloaded on every page load.
    content = null;
  } else if (results) {
    content = (
      <div className="icon-lib-scroll" key={`${view}|${query}`}>
        {results.map(({ id, label, icons }) => section({ id, label, icons: icons.slice(0, id === view ? RESULTS_OF_OPEN_PACK : RESULTS_PER_PACK), total: icons.length, more: id !== "similar" && id !== view }))}
        {!results.length && !loading && <p className="icon-lib-note" role="status">No icon matches “{query}”.</p>}
        {loadingNote}{failedNote}
      </div>
    );
  } else if (view === "all") {
    content = (
      <div className="icon-lib-scroll" key="all">
        {section({ id: "recent", label: "Recent", icons: recent.filter((icon) => !assignmentMode || icon.source !== "system-design").slice(0, COLUMNS), more: false })}
        {preview("saved", COLUMNS, assignmentMode ? saved.filter((icon) => icon.source !== "system-design") : saved)}
        {loadingNote}{failedNote}
        {OVERVIEW.map(([id, count]) => preview(id, count))}
      </div>
    );
  } else if (view === "more") {
    content = <div className="icon-lib-scroll" key="more">{MORE_PACKS.map((pack) => preview(pack.id, COLUMNS))}</div>;
  } else if (view === "system-design") {
    const byKind = new Map(packIcons.map((icon) => [icon.kind, icon]));
    content = (
      <div className="icon-lib-scroll" key="system-design">
        {filterPalette("").groups.map((group) => section({ id: group.id, label: group.label[0] + group.label.slice(1).toLowerCase(), icons: group.items.map((item) => byKind.get(item.kind)).filter(Boolean), more: false }))}
      </div>
    );
  } else {
    content = (
      <>
        <header className="icon-lib-heading is-pack">
          <h3>{packLabel(view)}</h3>
          {categories.length > (view === "basic" ? 0 : 1) && (
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
              <option value="">{view === "basic" ? "All icons" : "All categories"}</option>
              {categories.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          )}
          {view === "mindmaps" && !assignmentMode && <button type="button" onClick={() => createStarterMindMap()}>Insert starter mind map</button>}
        </header>
        {["basic", "logos", "aws", "gcp"].includes(view) && failedNote}
        {listed.length > 0
          ? <VirtualIconGrid className="icon-lib-grid icon-lib-scroll" items={listed} renderItem={card} columns={COLUMNS} estimatedRowHeight={64} resetKey={`${view}|${category}`} />
          : !failed && <p className="icon-lib-note" role="status">{view === "saved" ? "Nothing saved yet. Point at an icon and press its star." : !loading && ["azure", "cisco", "oracle", "fabric", "dynamics"].includes(view) ? "These icons need an internet connection." : "Loading icons…"}</p>}
      </>
    );
  }

  const activeTab = isMorePack(view) ? "more" : view;
  return (
    <aside className="icon-lib" data-rf-sheet="" aria-label="Icon Library" role="dialog" aria-modal="false">
      <div className="icon-lib-search">
        <SkIcon name="search" size={16} />
        <input
          ref={searchRef}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && best && search.trim() === query) {
              event.preventDefault();
              handleIconClick(best);
            }
          }}
          placeholder={assignmentMode ? `Icon for ${assignmentTargetLabel || "this node"}` : "Search icons"}
          aria-label="Search icons"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" data-rf-close="" onClick={() => (assignmentMode ? onCancelAssignment?.() : onClose?.())} aria-label="Close icon library" title="Close (Esc)">
          <SkIcon name="close" size={14} />
        </button>
      </div>
      <nav className="icon-lib-packs" aria-label="Icon packs">
        {PACK_TABS.map((tab) => (
          <button key={tab.id} type="button" className={activeTab === tab.id ? "is-active" : ""} aria-pressed={activeTab === tab.id} onClick={() => openView(tab.id)}>{tab.label}</button>
        ))}
      </nav>
      <div className="icon-lib-results" aria-label="Icon results" role="region">{content}</div>
      {!assignmentMode && (
        <button type="button" role="switch" className="icon-lib-names" aria-checked={withNames} onClick={() => { showIconNames(!withNames); setWithNames(!withNames); }}>Label under the icon</button>
      )}
    </aside>
  );
}
