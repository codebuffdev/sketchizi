import { useEffect, useRef, useState } from "react";
import { notionClient } from "./notionClient.js";
import { pageTitleOf } from "./notionTitles.js";
import { normalizeTitle, rankByTitle } from "./notionOpenModel.js";

const Icon = {
  folder: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><path d="M2.75 5.5a1 1 0 0 1 1-1h3.6l1.6 1.75h7.3a1 1 0 0 1 1 1v7.25a1 1 0 0 1-1 1H3.75a1 1 0 0 1-1-1Z" /></svg>,
  page: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><path d="M5.5 2.75h6.25L15.5 6.5v10a.75.75 0 0 1-.75.75h-9.25a.75.75 0 0 1-.75-.75v-13a.75.75 0 0 1 .75-.75Z" /><path d="M11.5 2.75V6.5h4" /></svg>,
  link: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M8.5 11.5a3 3 0 0 0 4.24 0l2.5-2.5a3 3 0 0 0-4.24-4.24l-.75.75" /><path d="M11.5 8.5a3 3 0 0 0-4.24 0l-2.5 2.5a3 3 0 0 0 4.24 4.24l.75-.75" /></svg>,
  search: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="8.75" cy="8.75" r="5.25" /><path d="m12.75 12.75 3.5 3.5" /></svg>,
  chevron: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5.5 8 4.5 4.5L14.5 8" /></svg>,
  sep: <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>,
  plus: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" /></svg>,
  forward: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>,
  back: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>,
  check: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.75 10.25 3.5 3.5 7-7.5" /></svg>,
};

function PageIcon({ icon, fallback = Icon.page }) {
  if (icon?.type === "emoji") return <span className="nsv-pageicon" aria-hidden="true">{icon.value}</span>;
  if (icon?.type === "url") return <span className="nsv-pageicon" aria-hidden="true"><img src={icon.value} alt="" referrerPolicy="no-referrer" /></span>;
  return <span className="nsv-pageicon is-glyph" aria-hidden="true">{fallback}</span>;
}

function parentTitle(page) {
  const parent = page?.parent;
  if (!parent) return "";
  if (parent.type === "workspace") return "";
  return parent.title || "";
}

/** Where a page sits: its full path from the backend ("Engineering › Architecture"), else its parent's title. */
export function pageLocation(page) {
  if (Array.isArray(page?.path) && page.path.length) return page.path.join(" › ");
  return parentTitle(page);
}

/** The title with the searched words in bold (case and punctuation ignored), so the reason for a match is visible. */
export function Highlighted({ text, query }) {
  const title = String(text || "Untitled");
  const words = normalizeTitle(query).split(" ").filter((w) => w.length > 0);
  if (!words.length) return title;
  const escaped = words.sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = title.split(new RegExp(`(${escaped.join("|")})`, "gi"));
  return parts.map((part, i) => (i % 2 === 1 ? <mark key={i} className="nsv-match">{part}</mark> : part));
}

/** The breadcrumb segments for the current destination, like Notion's own path display. */
export function destinationCrumbs(destination, workspaceName = "") {
  if (destination.mode === "target" && destination.target) {
    return [workspaceName || destination.target.workspaceName || "Workspace", pageTitleOf(destination.target, "Linked page")];
  }
  const page = destination.page;
  if (!page) return [];
  const path = Array.isArray(page.path) && page.path.length ? page.path : (parentTitle(page) ? [parentTitle(page)] : []);
  return [workspaceName || "Workspace", ...path, page.title || "Untitled"];
}

/**
 * "Save Destination": a breadcrumb of where the page goes, a search row for Notion pages, and the
 * "Create new page in Notion" switch (on: a new page inside the chosen one; off: Sketchizi's section is added to it).
 * Linked pages (published before from this document) are listed first and update in place.
 */
export default function NotionDestinationField({ destination, targets = [], workspaceName = "", onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [state, setState] = useState({ loading: true, error: "", pages: [], cursor: null, recent: null });
  const [loadingMore, setLoadingMore] = useState(false);
  // Browsing sub-pages like folders: the pages opened so far (deepest last) and the current listing.
  const [browse, setBrowse] = useState({ trail: [], loading: false, error: "", pages: [] });
  const requestRef = useRef(0);
  const browseRef = useRef(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const defaultedRef = useRef(false);

  useEffect(() => {
    const id = ++requestRef.current;
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: "" }));
    const timer = setTimeout(async () => {
      try {
        if (!query.trim()) {
          const recent = await notionClient.recentPages(controller.signal);
          if (id !== requestRef.current) return;
          setState({ loading: false, error: "", pages: [], cursor: null, recent });
        } else {
          const result = await notionClient.searchPages({ query: query.trim(), signal: controller.signal });
          if (id !== requestRef.current) return;
          setState({ loading: false, error: "", pages: result.pages || [], cursor: result.nextCursor || null, recent: null });
        }
      } catch (error) {
        if (error?.name === "AbortError" || id !== requestRef.current) return;
        setState({ loading: false, error: error.message, pages: [], cursor: null, recent: null });
      }
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  // Pre-fill with the place this person last published to, the way Notion's own "Move to" remembers it.
  useEffect(() => {
    if (defaultedRef.current || destination.mode || !state.recent) return;
    const first = state.recent.recentDestinations?.[0];
    defaultedRef.current = true;
    if (first) onChange?.({ mode: "create", page: first, target: null });
  }, [state.recent, destination.mode, onChange]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => { if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false); };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [open]);

  const loadMore = async () => {
    if (!state.cursor) return;
    setLoadingMore(true);
    try {
      const result = await notionClient.searchPages({ query: query.trim(), cursor: state.cursor });
      setState((s) => ({ ...s, pages: [...s.pages, ...(result.pages || [])], cursor: result.nextCursor || null }));
    } catch (error) {
      setState((s) => ({ ...s, error: error.message }));
    } finally {
      setLoadingMore(false);
    }
  };

  const openFolder = async (page, trail) => {
    const id = ++browseRef.current;
    setBrowse({ trail, loading: true, error: "", pages: [] });
    try {
      const result = await notionClient.childPages(page.id);
      if (id !== browseRef.current) return;
      // The listing knows the page's full path: keep it on the trail so choosing it shows the right breadcrumb.
      const self = result.page ? { ...page, ...result.page } : page;
      setBrowse({ trail: [...trail.slice(0, -1), self], loading: false, error: "", pages: result.pages || [] });
    } catch (error) {
      if (id !== browseRef.current) return;
      setBrowse({ trail, loading: false, error: error?.message || "Could not list the sub-pages.", pages: [] });
    }
  };
  const browseInto = (page) => { setQuery(""); openFolder(page, [...browse.trail, page]); };
  const browseTo = (index) => {
    if (index < 0) { browseRef.current++; setBrowse({ trail: [], loading: false, error: "", pages: [] }); return; }
    const trail = browse.trail.slice(0, index + 1);
    openFolder(trail[trail.length - 1], trail);
  };
  const browsing = browse.trail.length > 0 && !query.trim();
  const browsed = browsing ? browse.trail[browse.trail.length - 1] : null;

  const createNew = destination.mode !== "existing";
  const pick = (page) => {
    onChange?.({ mode: createNew ? "create" : "existing", page, target: null });
    setOpen(false);
    setQuery("");
    browseTo(-1);
  };
  const pickTarget = (target) => {
    onChange?.({ mode: "target", target, page: null });
    setOpen(false);
    setQuery("");
  };
  const toggleCreate = () => {
    if (destination.mode === "target" || !destination.page) {
      // A linked page has no parent to create in: choose a page first.
      onChange?.({ mode: "create", page: null, target: null });
      setOpen(true);
      inputRef.current?.focus();
      return;
    }
    onChange?.({ ...destination, mode: createNew ? "existing" : "create" });
  };

  const crumbs = destinationCrumbs(destination, workspaceName);
  const selectedPageId = destination.page?.id || "";
  const selectedTargetId = destination.mode === "target" ? destination.target?.id : "";

  // A row: click to choose the page; › to see the pages inside it. Inline databases can be opened but not chosen.
  const pageRow = (page, key, { showLocation = true } = {}) => {
    const location = showLocation ? pageLocation(page) : "";
    return (
      <li key={key} role="option" aria-selected={selectedPageId === page.id} className="nsv-option-row">
        <button type="button" className={`nsv-option${selectedPageId === page.id ? " is-selected" : ""}`} onClick={() => (page.isDatabase ? null : pick(page))}
          disabled={page.isDatabase} title={page.isDatabase ? "A database cannot hold the page: open one of its pages in Notion" : location ? `${location} › ${page.title}` : page.title}>
          <PageIcon icon={page.icon} />
          <span className="nsv-option-main is-stacked">
            <span className="nsv-option-title"><Highlighted text={page.title} query={query} /></span>
            {(location || page.isDatabaseRow || page.isDatabase) && (
              <span className="nsv-option-sub">{page.isDatabase ? "Database" : location}{page.isDatabaseRow ? `${location ? " · " : ""}in a database` : ""}</span>
            )}
          </span>
          {selectedPageId === page.id && <span className="nsv-option-check">{Icon.check}</span>}
        </button>
        {!page.isDatabase && (
          <button type="button" className="nsv-option-browse" onClick={() => browseInto(page)} aria-label={`Show pages inside ${page.title || "Untitled"}`} title="Show pages inside">
            {Icon.forward}
          </button>
        )}
      </li>
    );
  };
  const ranked = rankByTitle(state.pages, query);
  const linked = targets.filter((t) => t.available !== false);
  const recentDestinations = state.recent?.recentDestinations || [];
  const recentlyEdited = state.recent?.recentlyEdited || [];

  return (
    <div className="nsv-dest" ref={rootRef}>
      <button type="button" className="nsv-dest-crumbs" aria-haspopup="listbox" aria-expanded={open} aria-label={crumbs.length ? `Save destination: ${crumbs.join(" › ")}` : "Choose a save destination"} onClick={() => setOpen((v) => !v)}>
        {crumbs.length ? crumbs.map((label, i) => (
          <span key={`${label}-${i}`} className="nsv-crumb">
            {i > 0 && <span className="nsv-crumb-sep">{Icon.sep}</span>}
            <span className="nsv-crumb-icon">{i === crumbs.length - 1 ? (destination.mode === "target" ? Icon.link : destination.page?.icon ? <PageIcon icon={destination.page.icon} /> : Icon.page) : Icon.folder}</span>
            <span className="nsv-crumb-label">{label}</span>
          </span>
        )) : <span className="nsv-crumb is-placeholder">Choose a page in Notion</span>}
        <span className="nsv-dest-chevron">{Icon.chevron}</span>
      </button>
      <div className="nsv-dest-search">
        <span className="nsv-dest-search-icon">{Icon.search}</span>
        <input
          ref={inputRef} type="search" value={query} placeholder="Search Notion pages…" aria-label="Search Notion pages"
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        />
        <button type="button" className={`nsv-dest-create${createNew && destination.mode !== "target" ? " is-on" : ""}`} aria-pressed={createNew && destination.mode !== "target"} aria-label="Create new page in Notion" onClick={toggleCreate}
          title={createNew ? "A new page is created inside the chosen page. Click to add to the chosen page instead." : "Sketchizi adds its section to the chosen page. Click to create a new page inside it instead."}>
          {createNew && destination.mode !== "target" ? Icon.check : Icon.plus}<span>Create new page in Notion</span>
        </button>
      </div>
      {open && (
        <div className="nsv-dest-menu" role="listbox" aria-label="Notion pages" aria-busy={browsing ? browse.loading : state.loading}>
          {browsing && (
            <div className="nsv-browse">
              <div className="nsv-browse-trail" role="navigation" aria-label="Browsing">
                <button type="button" className="nsv-browse-back" onClick={() => browseTo(browse.trail.length - 2)} aria-label="Back">{Icon.back}</button>
                <button type="button" className="nsv-browse-crumb" onClick={() => browseTo(-1)}>All pages</button>
                {browse.trail.map((p, i) => (
                  <span key={`${p.id}-${i}`} className="nsv-browse-step">
                    <span className="nsv-crumb-sep">{Icon.sep}</span>
                    <button type="button" className={`nsv-browse-crumb${i === browse.trail.length - 1 ? " is-current" : ""}`} onClick={() => browseTo(i)}>{p.title || "Untitled"}</button>
                  </span>
                ))}
              </div>
              <button type="button" className="nsv-browse-choose" onClick={() => pick(browsed)}>
                {Icon.check}<span>Save {createNew ? "inside" : "to"} “{browsed.title || "Untitled"}”</span>
              </button>
              {browse.loading && <div className="nsv-menu-empty">Loading pages inside…</div>}
              {!browse.loading && browse.error && <div className="nsv-menu-empty is-error" role="alert">{browse.error}</div>}
              {!browse.loading && !browse.error && (browse.pages.length
                ? <><div className="nsv-menu-label">Pages inside</div><ul>{browse.pages.map((p) => pageRow(p, `b-${p.id}`, { showLocation: false }))}</ul></>
                : <div className="nsv-menu-empty">No sub-pages here. Choose this page, or go back.</div>)}
            </div>
          )}
          {!browsing && !query.trim() && linked.length > 0 && (
            <>
              <div className="nsv-menu-label">Linked to this document</div>
              <ul>{linked.map((t) => (
                <li key={`t-${t.id}`} role="option" aria-selected={selectedTargetId === t.id}>
                  <button type="button" className={`nsv-option${selectedTargetId === t.id ? " is-selected" : ""}`} onClick={() => pickTarget(t)}>
                    <PageIcon icon={null} fallback={Icon.link} />
                    <span className="nsv-option-main">
                      <span className="nsv-option-title">{pageTitleOf(t, "Linked page")}</span>
                      <span className="nsv-option-sub">Updates the Sketchizi section{t.lastPublishedVersion ? ` · v${t.lastPublishedVersion}` : ""}</span>
                    </span>
                    {selectedTargetId === t.id && <span className="nsv-option-check">{Icon.check}</span>}
                  </button>
                </li>
              ))}</ul>
            </>
          )}
          {!browsing && state.loading && <div className="nsv-menu-empty">Loading pages…</div>}
          {!browsing && !state.loading && state.error && <div className="nsv-menu-empty is-error" role="alert">{state.error}</div>}
          {!browsing && !state.loading && !state.error && state.recent && (
            <>
              {recentDestinations.length > 0 && <><div className="nsv-menu-label">Recently used with Sketchizi</div><ul>{recentDestinations.map((p) => pageRow(p, `r-${p.id}`))}</ul></>}
              <div className="nsv-menu-label">Recently edited in Notion · › shows the pages inside</div>
              {recentlyEdited.length ? <ul>{recentlyEdited.map((p) => pageRow(p, `e-${p.id}`))}</ul>
                : <div className="nsv-menu-empty">No pages are shared with Sketchizi yet. In Notion, open a page’s ••• menu → Connections and add Sketchizi.</div>}
            </>
          )}
          {!browsing && !state.loading && !state.error && !state.recent && (state.pages.length ? (
            <>
              <div className="nsv-menu-label">Best matches first · › shows the pages inside</div>
              <ul>{ranked.map((p) => pageRow(p, p.id))}</ul>
              {state.cursor && <button type="button" className="nsv-menu-more" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more"}</button>}
            </>
          ) : <div className="nsv-menu-empty">No pages shared with Sketchizi match “{query}”.</div>)}
        </div>
      )}
    </div>
  );
}
