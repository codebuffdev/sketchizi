import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { notionClient } from "./notionClient.js";
import { createNotionLive } from "./notionLive.js";
import {
  FILTERS, buildSections, isNotionLink, loadOpened, loadPinned, pageKey, rememberOpened, togglePinned, whenText,
} from "./notionOpenModel.js";
import "./notion-open.css";

/* ------------------------------------------------------------------ icons (stroke, currentColor) */

const Svg = ({ children, size = 18, className = "" }) => (
  <svg className={`nop-svg ${className}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const I = {
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  star: <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z" />,
  page: <><path d="M14 3.5H7.5A2 2 0 0 0 5.5 5.5v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z" /><path d="M14 3.5V8h4.5" /></>,
  database: <><ellipse cx="12" cy="6" rx="7" ry="2.6" /><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6" /><path d="M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6" /></>,
  share: <><circle cx="17.5" cy="5.5" r="2.5" /><circle cx="6.5" cy="12" r="2.5" /><circle cx="17.5" cy="18.5" r="2.5" /><path d="m8.7 10.8 6.6-4M8.7 13.2l6.6 4" /></>,
  edit: <><path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></>,
  enter: <><path d="M19 5v6a3 3 0 0 1-3 3H6" /><path d="m9.5 10.5-3.5 3.5 3.5 3.5" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12A7.5 7.5 0 0 1 17.6 7" /><path d="M17.8 3.5v3.8H14M6.2 20.5v-3.8H10" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  arrows: <path d="M8 4v16m0 0-3-3m3 3 3-3M16 20V4m0 0-3 3m3-3 3 3" />,
};

function NotionLogo() {
  return (
    <svg className="nop-logo" viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
      <rect x="4.5" y="3.5" width="23" height="25" rx="3.5" fill="#fff" stroke="#111" strokeWidth="2" />
      <path d="M10.5 22.5v-12l2.2-.4 7 10.3V10.3l1.8-.3v12.4l-2.1.3-7-10.2v10.1Z" fill="#111" />
    </svg>
  );
}

function PageGlyph({ page }) {
  if (page.icon?.type === "emoji" && page.icon.value) return <span className="nop-glyph is-emoji" aria-hidden="true">{page.icon.value}</span>;
  if (page.icon?.type === "url" && page.icon.value) return <span className="nop-glyph" aria-hidden="true"><img src={page.icon.value} alt="" referrerPolicy="no-referrer" /></span>;
  return <span className="nop-glyph is-plain" aria-hidden="true"><Svg size={22}>{page.isDatabaseRow ? I.database : I.page}</Svg></span>;
}

function WorkspaceAvatar({ status }) {
  const icon = status?.workspaceIcon;
  const name = status?.workspaceName || "Notion";
  if (typeof icon === "string" && /^https:\/\//.test(icon)) return <span className="nop-avatar"><img src={icon} alt="" referrerPolicy="no-referrer" /></span>;
  if (typeof icon === "string" && icon && icon.length <= 8) return <span className="nop-avatar is-emoji">{icon}</span>;
  return <span className="nop-avatar is-letter">{name.trim().charAt(0).toUpperCase() || "N"}</span>;
}

/* ------------------------------------------------------------------ presentational view (server-renderable) */

/**
 * The picker as designed: header with workspace chip, search / paste box with Open Link, filter chips, sectioned
 * page list (Open on the highlighted row, star to pin), keyboard hints and the sync note. All data comes in as props.
 */
export function NotionOpenView({
  isDarkTheme = true, status, query, filter, sections, selectedKey, openingKey, loading, error, notice, hasMore, loadingMore,
  onQuery, onFilter, onSelect, onOpen, onOpenLink, onTogglePin, onRefresh, onClose, onLoadMore, onManageAccess, onConnect,
  inputRef, onKeyDown, listRef,
}) {
  const [accountOpen, setAccountOpen] = useState(false);
  const connected = Boolean(status?.connected && !status?.needsReconnect);
  const linkTyped = isNotionLink(query);
  let flatIndex = -1;

  return (
    <section className={`nop ${isDarkTheme ? "is-dark" : "is-light"}`} role="dialog" aria-modal="true" aria-labelledby="nop-title" onKeyDown={onKeyDown}>
      <header className="nop-head">
        <span className="nop-logo-tile"><NotionLogo /></span>
        <div className="nop-head-copy">
          <h2 id="nop-title">Open from Notion</h2>
          <p>Edit Notion pages directly in Sketchizi. Changes sync live in both directions.</p>
        </div>
        {status && (
          <div className="nop-account-wrap">
            <button type="button" className="nop-account" aria-haspopup="menu" aria-expanded={accountOpen} onClick={() => setAccountOpen((v) => !v)}>
              <WorkspaceAvatar status={status} />
              <span className="nop-account-copy">
                <strong>{status.workspaceName || (status.configured === false ? "Notion unavailable" : "Notion")}</strong>
                <span className={`nop-state ${connected ? "is-on" : "is-off"}`}>
                  <i aria-hidden="true" />{connected ? "Connected" : status.needsReconnect ? "Reconnect needed" : status.configured === false ? "Not set up on this server" : "Not connected"}
                </span>
              </span>
              <Svg size={16} className="nop-chevron">{I.chevron}</Svg>
            </button>
            {accountOpen && (
              <div className="nop-account-menu" role="menu" onMouseLeave={() => setAccountOpen(false)}>
                {connected
                  ? <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); onManageAccess?.(); }}>Choose which pages Sketchizi can open…</button>
                  : <button type="button" role="menuitem" onClick={() => { setAccountOpen(false); onConnect?.(); }}>{status.needsReconnect ? "Reconnect Notion" : "Connect Notion"}</button>}
              </div>
            )}
          </div>
        )}
        <button type="button" className="nop-icon-btn" onClick={onRefresh} aria-label="Refresh pages" title="Refresh"><Svg size={20}>{I.refresh}</Svg></button>
        <button type="button" className="nop-icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)"><Svg size={20}>{I.close}</Svg></button>
      </header>

      <div className="nop-search-row">
        <label className="nop-search">
          <Svg size={20}>{I.search}</Svg>
          <input ref={inputRef} type="text" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search pages, databases, or paste a Notion link…"
            aria-label="Search Notion pages or paste a link" autoComplete="off" spellCheck={false} disabled={!connected} />
          <kbd>⌘K</kbd>
        </label>
        <button type="button" className="nop-primary" onClick={() => (query.trim() ? onOpenLink() : inputRef?.current?.focus())} disabled={!connected || Boolean(openingKey)}>
          {openingKey === "link" ? "Opening…" : linkTyped || !query.trim() ? "Open Link" : "Open"}
        </button>
      </div>

      <div className="nop-chips" role="tablist" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`nop-chip${filter === f.id ? " is-active" : ""}`} onClick={() => onFilter(f.id)} disabled={!connected}>
            <Svg size={18}>{{ recent: I.clock, favorites: I.star, pages: I.page, databases: I.database, shared: I.share }[f.id]}</Svg>
            {f.label}
          </button>
        ))}
      </div>

      <div className="nop-list" ref={listRef} role="listbox" aria-label="Notion pages" aria-busy={loading}
        onScroll={(e) => { const el = e.currentTarget; if (hasMore && !loadingMore && el.scrollTop + el.clientHeight > el.scrollHeight - 120) onLoadMore?.(); }}>
        {error && <div className="nop-alert" role="alert">{error}</div>}
        {notice}
        {!notice && loading && !sections.length && <div className="nop-empty">Loading pages…</div>}
        {!notice && !loading && !error && !sections.length && (
          <div className="nop-empty">
            {linkTyped ? "Press Enter or Open Link to open this page."
              : query.trim() ? `No pages shared with Sketchizi match “${query.trim()}”.`
                : filter === "favorites" ? "Star a page to pin it here."
                  : "No pages are shared with Sketchizi yet. Use the workspace menu above to choose pages."}
          </div>
        )}
        {sections.map((s) => (
          <div key={s.id} className="nop-section" role="group" aria-label={s.title}>
            <div className="nop-section-title"><Svg size={20}>{I[s.icon] || I.page}</Svg>{s.title}</div>
            {s.rows.map(({ page, pinned }) => {
              flatIndex += 1;
              const key = pageKey(page.id);
              const selected = key === selectedKey;
              const opening = key === openingKey;
              const when = whenText(page);
              return (
                <div key={`${s.id}-${key}`} role="option" aria-selected={selected} data-key={key} data-index={flatIndex}
                  className={`nop-row${selected ? " is-selected" : ""}`} onMouseEnter={() => onSelect(key)} onClick={() => onOpen(page)}>
                  <PageGlyph page={page} />
                  <span className="nop-row-main">
                    <span className="nop-row-title">{page.title}</span>
                    <span className="nop-row-sub">
                      {page.path?.length ? page.path.join(" > ") : null}
                      {page.path?.length && when ? <span className="nop-dot">•</span> : null}
                      {when}
                    </span>
                  </span>
                  <button type="button" className={`nop-star${pinned ? " is-on" : ""}`} aria-label={pinned ? `Unpin ${page.title}` : `Pin ${page.title}`} aria-pressed={pinned}
                    onClick={(e) => { e.stopPropagation(); onTogglePin(page); }}><Svg size={17}>{I.star}</Svg></button>
                  <span className="nop-badge"><Svg size={17}>{page.isDatabaseRow ? I.database : I.page}</Svg>{page.isDatabaseRow ? "Database" : "Page"}</span>
                  {(selected || opening) && (
                    <button type="button" className="nop-open" onClick={(e) => { e.stopPropagation(); onOpen(page); }} disabled={Boolean(openingKey)}>
                      <Svg size={17}>{I.enter}</Svg>{opening ? "Opening…" : "Open"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {loadingMore && <div className="nop-empty">Loading more…</div>}
      </div>

      <footer className="nop-foot">
        <span className="nop-keys"><Svg size={15}>{I.arrows}</Svg>Navigate<span className="nop-dot">•</span><Svg size={15}>{I.enter}</Svg>Enter to Open<span className="nop-dot">•</span>Esc to Close</span>
        <span className="nop-note"><Svg size={20}>{I.info}</Svg>Text, lists, headings, and code sync directly. Sub-pages show as links: click one to open it here.</span>
      </footer>
    </section>
  );
}

/* ------------------------------------------------------------------ dialog (data + keyboard) */

/**
 * "Open from Notion": pick a shared page (or paste its link) and open it as a Markdown tab that stays in sync with
 * Notion. `onOpened({ title, markdown, notionLive })` creates the tab; a page that is already open is switched to.
 */
export default function NotionOpenDialog({ onClose, onOpened, isDarkTheme = true }) {
  const [status, setStatus] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("recent");
  const [pinned, setPinned] = useState(loadPinned);
  const [opened] = useState(loadOpened);
  const [server, setServer] = useState(null); // /pages/recent
  const [listing, setListing] = useState({ pages: [], cursor: null, loading: false, forKey: "" }); // search / all pages
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [openingKey, setOpeningKey] = useState("");
  const [reload, setReload] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const requestRef = useRef(0);

  const connected = Boolean(status?.connected && !status?.needsReconnect);

  // Connection, then the recent lists.
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    notionClient.status(controller.signal)
      .then(async (s) => {
        setStatus(s);
        if (!s.connected || s.needsReconnect) return;
        const recent = await notionClient.recentPages(controller.signal);
        setServer(recent);
      })
      .catch((e) => { if (e?.name !== "AbortError") { setStatus((s) => s || { configured: true, connected: false }); setError(e.message); } });
    return () => controller.abort();
  }, [reload]);

  // Search (typed query) or the full list (Pages / Databases / Shared with Me).
  const needsListing = connected && !isNotionLink(query) && (query.trim() !== "" ? filter !== "favorites" : ["pages", "databases", "shared"].includes(filter));
  const listingKey = needsListing ? `${query.trim()}|${reload}` : "";
  useEffect(() => {
    if (!listingKey) return undefined;
    const id = ++requestRef.current;
    const controller = new AbortController();
    setListing((l) => ({ ...l, loading: true }));
    const timer = window.setTimeout(async () => {
      try {
        const result = await notionClient.searchPages({ query: query.trim(), pageSize: 50, signal: controller.signal });
        if (id !== requestRef.current) return;
        setListing({ pages: result.pages || [], cursor: result.nextCursor || null, loading: false, forKey: listingKey });
      } catch (e) {
        if (e?.name === "AbortError" || id !== requestRef.current) return;
        setListing({ pages: [], cursor: null, loading: false, forKey: listingKey });
        setError(e.message);
      }
    }, query.trim() ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [listingKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = useCallback(async () => {
    if (!listing.cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await notionClient.searchPages({ query: query.trim(), cursor: listing.cursor, pageSize: 50 });
      setListing((l) => ({ ...l, pages: [...l.pages, ...(result.pages || [])], cursor: result.nextCursor || null }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  }, [listing.cursor, loadingMore, query]);

  const sections = useMemo(() => (connected ? buildSections({
    filter, query: isNotionLink(query) ? "" : query, pinned, opened, server,
    all: listing.forKey === listingKey ? listing.pages : [], results: listing.forKey === listingKey ? listing.pages : [],
  }) : []), [connected, filter, query, pinned, opened, server, listing, listingKey]);
  const flat = useMemo(() => sections.flatMap((s) => s.rows.map((r) => r.page)), [sections]);

  // Keep a row highlighted (the first one) so Enter always has a target.
  useEffect(() => {
    if (!flat.length) { setSelectedKey(""); return; }
    if (!flat.some((p) => pageKey(p.id) === selectedKey)) setSelectedKey(pageKey(flat[0].id));
  }, [flat]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus the search box; Escape closes; ⌘K / Ctrl+K returns to the search box.
  useEffect(() => {
    const previous = document.activeElement;
    inputRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") { event.stopPropagation(); onClose?.(); }
      else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); event.stopPropagation(); inputRef.current?.focus(); inputRef.current?.select(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); if (previous && typeof previous.focus === "function") previous.focus(); };
  }, [onClose]);

  const open = useCallback(async (target, key) => {
    if (openingKey) return;
    setOpeningKey(key);
    setError("");
    try {
      const result = await notionClient.livePage(typeof target === "string" ? target : target.id);
      rememberOpened(typeof target === "string"
        ? { id: result.pageId, title: result.title, url: result.url }
        : { ...target, id: result.pageId || target.id, title: result.title || target.title });
      onOpened?.({ title: result.title || "Untitled", markdown: result.markdown || "", notionLive: createNotionLive(result) });
      onClose?.();
    } catch (e) {
      setError(e?.message || "Could not open this page.");
    } finally {
      setOpeningKey("");
    }
  }, [onClose, onOpened, openingKey]);

  // Enter (or Open Link) opens a pasted link, else the highlighted row.
  const openLink = () => {
    const text = query.trim();
    if (!text) return;
    if (isNotionLink(text)) { open(text, "link"); return; }
    const page = flat.find((p) => pageKey(p.id) === selectedKey);
    if (page) open(page, pageKey(page.id));
    else setError("Paste a link to a Notion page (notion.so/…), or pick a page from the list.");
  };

  const move = (delta) => {
    if (!flat.length) return;
    const at = Math.max(0, flat.findIndex((p) => pageKey(p.id) === selectedKey));
    const next = flat[(at + delta + flat.length) % flat.length];
    const key = pageKey(next.id);
    setSelectedKey(key);
    listRef.current?.querySelector(`[data-key="${key}"]`)?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (event) => {
    if (event.target.closest?.(".nop-account-wrap")) return;
    if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
    else if (event.key === "Enter" && event.target.tagName !== "BUTTON") { event.preventDefault(); openLink(); }
  };
  let notice = null;
  if (!status) notice = <div className="nop-empty">Checking your Notion connection…</div>;
  else if (status.configured === false) notice = <div className="nop-empty">The Notion integration is not set up on this Sketchizi server yet.</div>;
  else if (!connected) {
    notice = (
      <div className="nop-connect">
        <p>{status.needsReconnect ? "Notion authorization expired. Reconnect to open your pages." : "Connect a Notion workspace to open its pages here."}</p>
        <button type="button" className="nop-primary" onClick={() => notionClient.connect()}>{status.needsReconnect ? "Reconnect Notion" : "Connect Notion"}</button>
      </div>
    );
  }

  const host = (typeof document !== "undefined" && (document.querySelector(".app") || document.body)) || null;
  const dialog = (
    <div className="nop-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <NotionOpenView
        isDarkTheme={isDarkTheme} status={status} query={query} filter={filter} sections={sections}
        selectedKey={selectedKey} openingKey={openingKey}
        loading={(connected && !server) || (needsListing && (listing.loading || listing.forKey !== listingKey))}
        error={error} notice={notice} hasMore={needsListing && Boolean(listing.cursor)} loadingMore={loadingMore}
        onQuery={(value) => { setQuery(value); setError(""); }} onFilter={(f) => { setFilter(f); setError(""); listRef.current?.scrollTo?.(0, 0); }}
        onSelect={setSelectedKey} onOpen={(page) => open(page, pageKey(page.id))} onOpenLink={openLink}
        onTogglePin={(page) => setPinned(togglePinned(page))}
        onRefresh={() => { setServer(null); setListing({ pages: [], cursor: null, loading: false, forKey: "" }); setReload((n) => n + 1); }}
        onClose={onClose} onLoadMore={loadMore}
        onManageAccess={() => notionClient.connect()} onConnect={() => notionClient.connect()}
        inputRef={inputRef} listRef={listRef} onKeyDown={onKeyDown}
      />
    </div>
  );
  return host ? createPortal(dialog, host) : dialog;
}
