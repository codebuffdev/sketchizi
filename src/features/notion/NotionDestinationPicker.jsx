import { useEffect, useRef, useState } from "react";
import { notionClient } from "./notionClient.js";

function PageIcon({ icon }) {
  if (icon?.type === "emoji") return <span className="notion-icon" aria-hidden="true">{icon.value}</span>;
  if (icon?.type === "url") return <span className="notion-icon" aria-hidden="true"><img src={icon.value} alt="" referrerPolicy="no-referrer" /></span>;
  return <span className="notion-icon" aria-hidden="true">📄</span>;
}

function parentLabel(page) {
  const parent = page?.parent;
  if (!parent) return "";
  if (parent.type === "workspace") return "Workspace";
  return parent.title ? `in ${parent.title}` : parent.type === "page_id" ? "in a page not shared with Sketchizi" : parent.title || "";
}

/**
 * Searchable Notion page picker: recent destinations, recently edited pages, title search, parent context and
 * cursor pagination. Only pages the Sketchizi connection can access are listed (Notion decides that).
 */
export default function NotionDestinationPicker({ purpose = "page", selectedId = "", onSelect }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState({ loading: true, error: "", pages: [], cursor: null, recent: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const requestRef = useRef(0);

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
    }, query ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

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

  const row = (page, key) => (
    <li key={key}>
      <button type="button" className={`notion-row is-button${selectedId === page.id ? " is-selected" : ""}`} onClick={() => onSelect?.(page)} aria-pressed={selectedId === page.id}>
        <PageIcon icon={page.icon} />
        <span className="notion-row-main">
          <span className="notion-row-title">{page.title || "Untitled"}</span>
          <span className="notion-row-sub">{parentLabel(page)}{page.isDatabaseRow && purpose === "parent" ? " · database row" : ""}</span>
        </span>
      </button>
    </li>
  );

  const recentDestinations = state.recent?.recentDestinations || [];
  const recentlyEdited = state.recent?.recentlyEdited || [];
  return (
    <div className="notion-section">
      <input
        className="notion-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder={purpose === "parent" ? "Search for a parent page…" : "Search Notion pages by title…"} aria-label="Search Notion pages" autoFocus
      />
      <div className="notion-picker-scroll" aria-busy={state.loading}>
        {state.loading && <div className="notion-empty">Loading pages…</div>}
        {!state.loading && state.error && <div className="notion-alert is-error" role="alert">{state.error}</div>}
        {!state.loading && !state.error && state.recent && (
          <>
            {recentDestinations.length > 0 && <><div className="notion-muted" style={{ margin: "4px 2px" }}>Recently used with Sketchizi</div><ul className="notion-list">{recentDestinations.map((p) => row(p, `r-${p.id}`))}</ul></>}
            <div className="notion-muted" style={{ margin: "10px 2px 4px" }}>Recently edited in Notion</div>
            {recentlyEdited.length ? <ul className="notion-list">{recentlyEdited.map((p) => row(p, `e-${p.id}`))}</ul>
              : <div className="notion-empty">No pages are shared with Sketchizi yet. In Settings → Integrations → Notion choose “Manage access”, or add Sketchizi from a page's ••• → Connections menu in Notion.</div>}
          </>
        )}
        {!state.loading && !state.error && !state.recent && (
          state.pages.length ? (
            <>
              <ul className="notion-list">{state.pages.map((p) => row(p, p.id))}</ul>
              {state.cursor && <div style={{ textAlign: "center", marginTop: 8 }}><button type="button" className="notion-btn is-small" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more"}</button></div>}
            </>
          ) : <div className="notion-empty">No accessible pages match “{query}”. Only pages shared with the Sketchizi connection appear here.</div>
        )}
      </div>
    </div>
  );
}
