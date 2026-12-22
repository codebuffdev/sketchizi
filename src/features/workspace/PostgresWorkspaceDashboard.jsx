import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setDashboardOpen } from "./dashboardOpenState.js";
import { createPortal } from "react-dom";
import { readWorkspaceCache, workspaceClient, writeWorkspaceCache } from "./workspaceClient.js";
import { cleanProjectName, describeProjectLoadError, isProjectNameTaken, projectDeleteSummary, runLimited } from "./projectActions.js";
import { isStaleStorageError } from "./diagramOwnership.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import { getCustomBackendConfig } from "../../services/storage/storageTargets.js";
import { findDuplicateDiagramName, readDiagramRows } from "./diagramNames.js";
import {
  appendChapter, buildChapterLayout, formatChapterLabel, getChapterChanges, readChapterLayout, removeChapter,
  resolveChapterSequence, suggestNextChapterName, writeChapterLayout,
} from "./chapterSequence.js";
import { computeDocumentBytes, downloadFilename, formatBytes, getDiagramBytes, loadFullDocument, readSizeCache, sumBytes, triggerJsonDownload, writeSizeCache } from "./diagramSize.js";
import { diagramLimitMessage, isAtDiagramLimit } from "./diagramLimit.js";
import {
  buildChapterExport, buildProjectBundle, countNodes, formatRelativeTime, latestActivity, projectBundleFilename, searchWorkspace, sidecarPortLabel,
} from "./workspaceExport.js";
import { readMarkdownText } from "./cloudTabMode.js";
import { markdownPreviewRows, markdownWordsLabel } from "./markdownChapterPreview.js";
import "./postgres-workspace-dashboard.css";

const VIEW_KEY = "sketchizi.pgWorkspace.view.v1";
const SIDEBAR_WIDTH_KEY = "sketchizi.pgWorkspace.sidebarWidth.v1";
const SIDEBAR_OPEN_KEY = "sketchizi.pgWorkspace.sidebarOpen.v1";
export const SIDEBAR_MIN = 210;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 260;
export const clampSidebarWidth = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(n))) : SIDEBAR_DEFAULT;
};
const readStored = (key) => { try { return globalThis.localStorage?.getItem(key); } catch { return null; } };
const writeStored = (key, value) => { try { globalThis.localStorage?.setItem(key, String(value)); } catch { /* preference only */ } };
// The telemetry bar is relative to a 10 MB reference volume, so it moves visibly for typical boards.
const VOLUME_REFERENCE_BYTES = 10 * 1024 * 1024;
const BLANK_DOCUMENT = { elements: [], appState: {}, files: {}, metadata: {}, extensions: {} };

const icon = (path, size = 14) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>;
const PencilIcon = () => icon(<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>);
const DownloadIcon = ({ size = 14 } = {}) => icon(<><path d="M12 4v11" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></>, size);
const CopyIcon = () => icon(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>);
const TrashIcon = () => icon(<><path d="M3 6h18" /><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></>);
const CheckIcon = () => icon(<path d="m5 12 5 5 9-10" />, 13);
const PlusIcon = () => icon(<><path d="M12 5v14" /><path d="M5 12h14" /></>, 15);
const SearchIcon = () => icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, 15);
const DatabaseIcon = () => icon(<><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>, 16);

/** Cache of full documents (thumbnails, node counts, exact sizes), keyed by chapter id + revision stamp. */
const documentCache = new Map();
const pending = [];
let running = 0;
const MAX_PARALLEL_PREVIEWS = 3;
const cacheKey = (chapter) => `${chapter.id}:${chapter.updatedAt || ""}`;
function pumpPreviewQueue() {
  while (running < MAX_PARALLEL_PREVIEWS && pending.length) {
    const job = pending.shift();
    running += 1;
    job().finally(() => { running -= 1; pumpPreviewQueue(); });
  }
}
function useChapterDocument(chapter, enabled) {
  const key = cacheKey(chapter);
  const [doc, setDoc] = useState(() => documentCache.get(key) || null);
  useEffect(() => {
    if (documentCache.has(key)) { setDoc(documentCache.get(key)); return undefined; }
    if (!enabled) return undefined;
    let cancelled = false;
    pending.push(async () => {
      try {
        const { document } = await loadFullDocument(chapter, workspaceClient.getDiagram);
        documentCache.set(key, document);
        const bytes = computeDocumentBytes(document);
        if (bytes !== null) writeSizeCache({ [chapter.id]: bytes });
        if (!cancelled) setDoc(document);
      } catch { /* thumbnails are optional */ }
    });
    pumpPreviewQueue();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return doc;
}

/** A Markdown chapter: the top of the page in miniature (its text lives in the document extensions, not as shapes). */
function MiniPage({ text }) {
  const rows = markdownPreviewRows(text);
  if (!rows.length) return <div className="pgw-thumb-empty" aria-hidden="true">Empty page</div>;
  return (
    <div className="pgw-thumb-page" aria-hidden="true">
      {rows.map((row, index) => {
        if (row.kind === "divider") return <hr key={index} />;
        if (row.kind === "table") return <div key={index} className="pgw-page-table"><span>{row.text}</span></div>;
        if (row.kind === "code") return <code key={index} className="pgw-page-code">{row.text}</code>;
        if (row.kind === "item") {
          return (
            <p key={index} className="pgw-page-item" style={{ paddingLeft: row.depth * 8 }}>
              <i className={row.checked === null ? "is-bullet" : row.checked ? "is-done" : "is-todo"} />
              <span className={row.checked ? "is-struck" : ""}>{row.text}</span>
            </p>
          );
        }
        if (row.kind === "heading") return <p key={index} className={`pgw-page-h pgw-page-h${Math.min(row.level, 3)}`}>{row.text}</p>;
        return <p key={index} className={`pgw-page-p${row.quote ? " is-quote" : ""}`}>{row.text}</p>;
      })}
    </div>
  );
}

function MiniCanvas({ document }) {
  const elements = (Array.isArray(document?.elements) ? document.elements : []).filter((el) => el && !el.isDeleted).slice(0, 160);
  if (!elements.length) return <div className="pgw-thumb-empty" aria-hidden="true">{document ? "Empty canvas" : ""}</div>;
  const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const box = elements.reduce((b, el) => ({
    x0: Math.min(b.x0, num(el.x)), y0: Math.min(b.y0, num(el.y)),
    x1: Math.max(b.x1, num(el.x) + Math.max(1, Math.abs(num(el.width, 1)))), y1: Math.max(b.y1, num(el.y) + Math.max(1, Math.abs(num(el.height, 1)))),
  }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const pad = Math.max(16, Math.max(box.x1 - box.x0, box.y1 - box.y0) * 0.08);
  const viewBox = `${box.x0 - pad} ${box.y0 - pad} ${box.x1 - box.x0 + pad * 2} ${box.y1 - box.y0 + pad * 2}`;
  return (
    <svg className="pgw-thumb-svg" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {elements.map((el, index) => {
        const x = num(el.x); const y = num(el.y); const w = Math.max(1, Math.abs(num(el.width, 1))); const h = Math.max(1, Math.abs(num(el.height, 1)));
        const key = el.id || index;
        const common = { stroke: "#8fa3bd", strokeWidth: 1.4, fill: "none", vectorEffect: "non-scaling-stroke", opacity: 0.85 };
        if (el.type === "ellipse") return <ellipse key={key} {...common} cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} />;
        if (el.type === "diamond") return <polygon key={key} {...common} points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} />;
        if ((el.type === "arrow" || el.type === "line" || el.type === "freedraw") && Array.isArray(el.points) && el.points.length) {
          return <polyline key={key} {...common} stroke="#64748b" points={el.points.map((p) => `${x + num(p[0])},${y + num(p[1])}`).join(" ")} strokeLinecap="round" strokeLinejoin="round" />;
        }
        if (el.type === "text") return <rect key={key} {...common} stroke="#475569" y={y + h * 0.35} height={Math.max(2, h * 0.3)} rx="2" />;
        return <rect key={key} {...common} x={x} y={y} width={w} height={h} rx={el.roundness ? 6 : 0} />;
      })}
    </svg>
  );
}

function InlineName({ value, label, onCommit, onCancel }) {
  const inputRef = useRef(null);
  // Buttons must not steal focus first, or the input's blur would commit before Cancel is handled.
  const keepFocus = (event) => event.preventDefault();
  return (
    <span className="pgw-inline-edit" onClick={(event) => event.stopPropagation()}>
      <input
        ref={inputRef}
        className="pgw-inline-input" autoFocus maxLength={120} aria-label={label} defaultValue={value}
        onFocus={(event) => event.currentTarget.select()} onClick={(event) => event.stopPropagation()}
        onPaste={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); onCommit(event.currentTarget.value); }
          else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); }
        }}
        onBlur={(event) => onCommit(event.currentTarget.value)}
      />
      <button type="button" className="pgw-inline-btn is-save" onMouseDown={keepFocus} onClick={() => onCommit(inputRef.current?.value ?? value)} aria-label={`Save ${label}`} title="Save name (Enter)">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      </button>
      <button type="button" className="pgw-inline-btn" onMouseDown={keepFocus} onClick={onCancel} aria-label={`Cancel renaming ${label}`} title="Cancel (Esc)">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </span>
  );
}

function ChapterItem({ chapter, owner, variant, showOwner, isCurrent, renaming, confirming, busy, downloading, onOpen, onStartRename, onCommitRename, onCancelRename, onDownload, onDuplicate, onAskDelete, onCancelDelete, onConfirmDelete }) {
  const doc = useChapterDocument(chapter, !chapter.fromCache); // the fresh list brings its documents along, so do not fetch them twice
  const bytes = getDiagramBytes(chapter, readSizeCache()) ?? computeDocumentBytes(doc);
  const markdownText = doc ? readMarkdownText(doc) : null; // null for a canvas chapter
  const nodes = doc ? countNodes(doc) : null;
  const name = chapter.name || chapter.title || "Untitled";
  const label = formatChapterLabel(chapter.chapterNumber);
  const stop = (fn) => (event) => { event.stopPropagation(); fn(); };
  const actions = (
    <span className="pgw-actions">
      <button type="button" disabled={busy || renaming} onClick={stop(onStartRename)} aria-label={`Rename chapter ${name}`} title="Rename chapter"><PencilIcon /></button>
      <button type="button" disabled={busy || downloading} onClick={stop(onDownload)} aria-label={`Download chapter ${name}`} title="Download chapter (.sketchizi.json)"><DownloadIcon /></button>
      <button type="button" disabled={busy} onClick={stop(onDuplicate)} aria-label={`Duplicate chapter ${name}`} title="Duplicate chapter"><CopyIcon /></button>
      <button type="button" className="is-danger" disabled={busy} onClick={stop(onAskDelete)} aria-label={`Delete chapter ${name}`} title="Delete chapter"><TrashIcon /></button>
    </span>
  );
  const nameNode = renaming
    ? <InlineName value={name} label="Chapter name" onCommit={onCommitRename} onCancel={onCancelRename} />
    : <b className="pgw-chapter-name" title={name} onDoubleClick={(event) => { event.stopPropagation(); if (!busy) onStartRename(); }}>{name}</b>;
  const meta = `${Number.isFinite(bytes) ? formatBytes(bytes) : "— KB"} · ${markdownText !== null ? markdownWordsLabel(markdownText) : nodes === null ? "— nodes" : `${nodes} node${nodes === 1 ? "" : "s"}`}`;
  const onKeyDown = (event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } };
  const confirmBar = confirming && (
    <div className="pgw-confirm" role="alertdialog" aria-label={`Delete ${label}?`} onClick={(event) => event.stopPropagation()}>
      <span>Delete {label}? Later chapters are renumbered.</span>
      <button type="button" onClick={onCancelDelete} disabled={busy}>Cancel</button>
      <button type="button" className="is-danger" onClick={onConfirmDelete} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
    </div>
  );

  if (variant === "list") {
    return (
      <div className={`pgw-row${isCurrent ? " is-current" : ""}`} role="button" tabIndex={0} onClick={onOpen} onKeyDown={onKeyDown} data-chapter-id={chapter.id}>
        <span className="pgw-badge">{label}</span>
        <span className="pgw-row-title">{nameNode}{showOwner && <small>{owner.name}</small>}</span>
        {isCurrent && <span className="pgw-current-tag">Current</span>}
        <span className="pgw-mono pgw-row-meta">{meta}</span>
        <span className="pgw-sync" title="Synced"><CheckIcon /></span>
        {actions}
        {confirmBar}
      </div>
    );
  }
  return (
    <article className={`pgw-card${isCurrent ? " is-current" : ""}`} role="button" tabIndex={0} onClick={onOpen} onKeyDown={onKeyDown} data-chapter-id={chapter.id}>
      <div className="pgw-thumb">
        {markdownText !== null ? <MiniPage text={markdownText} /> : <MiniCanvas document={doc} />}
        <span className="pgw-badge pgw-thumb-badge">{label}</span>
        <span className={`pgw-open-pill${isCurrent ? " is-active" : ""}`}>{isCurrent ? "Active" : "Open"}</span>
      </div>
      <div className="pgw-card-body">
        <div className="pgw-card-title">{nameNode}{!renaming && <button type="button" className="pgw-mini-icon" disabled={busy} onClick={stop(onStartRename)} aria-label={`Rename chapter ${name}`} title="Rename chapter"><PencilIcon /></button>}</div>
        {showOwner && <small className="pgw-owner">{owner.name}</small>}
        <div className="pgw-card-foot"><span className="pgw-mono">{meta}</span><span className="pgw-sync" title="Synced"><CheckIcon /></span>{actions}</div>
      </div>
      {confirmBar}
    </article>
  );
}

/** One request per project, but only a few at a time: each reply can carry every image in the project. */
const MAX_PARALLEL_PROJECTS = 3;

/**
 * Full-screen Dashboard: the single place to browse projects and chapters, for Custom Postgres (dev) and Cloud storage alike.
 * Opened from the header's DB Files popover ("Dashboard ↗"); chapters open back into the canvas through `onOpenChapter`.
 */
export default function PostgresWorkspaceDashboard({ open, onClose, onOpenChapter, activeProjectId = "", activeChapterId = "" }) {
  const { epoch: storageEpoch, mode: storageMode } = useStorageTarget();
  const isPostgres = storageMode === "custom_postgres";
  const portLabel = sidecarPortLabel(getCustomBackendConfig().url);
  const [projects, setProjects] = useState([]);
  const [chaptersByProject, setChaptersByProject] = useState({});
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState({ admin: false });
  const [query, setQuery] = useState("");
  const [view, setView] = useState(() => { try { return globalThis.localStorage?.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; } });
  const [sidebarOpen, setSidebarOpen] = useState(() => readStored(SIDEBAR_OPEN_KEY) !== "false");
  const [sidebarWidth, setSidebarWidth] = useState(() => clampSidebarWidth(readStored(SIDEBAR_WIDTH_KEY) ?? SIDEBAR_DEFAULT));
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef(null);
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;
  const [projectForm, setProjectForm] = useState(false);
  const [slugDraft, setSlugDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  // Which project name is being edited, and where the field is shown: { id, place: "header" | "sidebar" } or null.
  const [renamingProject, setRenamingProjectState] = useState(null);
  const renamingProjectRef = useRef(null);
  const setRenamingProject = useCallback((next) => { renamingProjectRef.current = next; setRenamingProjectState(next); }, []);
  const [confirmProjectId, setConfirmProjectId] = useState("");
  const [loadErrors, setLoadErrors] = useState({}); // { [projectId]: message } for projects whose files could not be listed
  const [retryingId, setRetryingId] = useState("");
  const [renamingChapter, setRenamingChapter] = useState("");
  const renamingChapterRef = useRef("");
  const [confirmId, setConfirmId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [exportProgress, setExportProgress] = useState("");
  const [toast, setToast] = useState("");
  const toastTimer = useRef(0);
  const searchRef = useRef(null);
  const queryRef = useRef("");
  queryRef.current = query;

  const showToast = useCallback((message) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3500);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const loadChapters = useCallback(async (projectId) => {
    const rows = readDiagramRows(await workspaceClient.listDiagrams(projectId));
    const resolved = resolveChapterSequence(rows, readChapterLayout(projectId));
    writeChapterLayout(projectId, buildChapterLayout(resolved));
    setChaptersByProject((current) => ({ ...current, [projectId]: resolved }));
    return resolved;
  }, []);

  // Load every project and its chapters when opened (and after a storage-target switch). Late replies are dropped.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true); setError(""); setProjects([]); setChaptersByProject({}); setLoadErrors({});
    (async () => {
      try {
        const result = await workspaceClient.listProjects();
        const rows = (Array.isArray(result) ? result : result?.projects || []).filter((row) => row?.id);
        if (cancelled) return;
        writeWorkspaceCache({ projects: rows });
        setProjects(rows);
        setActiveId((current) => rows.find((p) => p.id === activeProjectId)?.id || rows.find((p) => p.id === current)?.id || rows[0]?.id || "");
        setLoading(false);
        workspaceClient.getLimits().then((value) => { if (!cancelled) setLimits(value || {}); }).catch(() => {});
        // The last known list is shown while (or if) the real one cannot be loaded.
        const cached = readWorkspaceCache().chapters;
        const seeded = {};
        for (const row of rows) if (Array.isArray(cached[row.id])) seeded[row.id] = resolveChapterSequence(cached[row.id], readChapterLayout(row.id)).map((chapter) => ({ ...chapter, fromCache: true }));
        setChaptersByProject(seeded);
        // The project on screen first, then the rest.
        const firstId = rows.find((p) => p.id === activeProjectId)?.id || rows[0]?.id;
        const ordered = [...rows].sort((a, b) => Number(b.id === firstId) - Number(a.id === firstId));
        await runLimited(ordered, MAX_PARALLEL_PROJECTS, async (row) => {
          if (cancelled) return;
          try {
            const rowsForProject = readDiagramRows(await workspaceClient.listDiagrams(row.id));
            if (cancelled) return;
            const resolved = resolveChapterSequence(rowsForProject, readChapterLayout(row.id));
            setChaptersByProject((current) => ({ ...current, [row.id]: resolved }));
            writeWorkspaceCache({ chapters: { [row.id]: rowsForProject } });
          } catch (reason) {
            // Never let a failed request look like an empty project.
            if (!cancelled && !isStaleStorageError(reason)) setLoadErrors((current) => ({ ...current, [row.id]: describeProjectLoadError(reason) }));
          }
        });
      } catch (reason) {
        if (cancelled || isStaleStorageError(reason)) return;
        setError(reason?.message || (isPostgres ? "Could not load projects from Postgres." : "Could not load your projects."));
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, storageEpoch]);

  useEffect(() => {
    if (!open) { setQuery(""); setProjectForm(false); setRenamingProject(null); setRenamingChapter(""); renamingChapterRef.current = ""; setConfirmId(""); setConfirmProjectId(""); }
  }, [open, setRenamingProject]);

  // Tell the canvas the dashboard is covering it so the floating primary dock unmounts.
  useEffect(() => {
    if (!open) return undefined;
    setDashboardOpen(true);
    return () => setDashboardOpen(false);
  }, [open]);

  // "/" and Ctrl/Cmd+K focus the search field (ignored while typing in another field for "/").
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      const target = event.target;
      const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || Boolean(target?.isContentEditable);
      const isK = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";
      const isSlash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !typing;
      if (!isK && !isSlash) return;
      event.preventDefault(); event.stopPropagation();
      searchRef.current?.focus(); searchRef.current?.select?.();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((value) => { writeStored(SIDEBAR_OPEN_KEY, !value); return !value; });
  }, []);

  const startResize = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (event.target.closest?.(".pgw-divider-toggle")) return;
    event.preventDefault();
    const left = panelRef.current?.getBoundingClientRect().left || 0;
    setResizing(true);
    const onMove = (move) => setSidebarWidth(clampSidebarWidth(move.clientX - left));
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      setResizing(false);
      writeStored(SIDEBAR_WIDTH_KEY, sidebarWidthRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };
  const onDividerKeyDown = (event) => {
    const step = event.shiftKey ? 40 : 16;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const next = clampSidebarWidth(sidebarWidthRef.current + (event.key === "ArrowRight" ? step : -step));
      setSidebarWidth(next); writeStored(SIDEBAR_WIDTH_KEY, next);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? SIDEBAR_MIN : SIDEBAR_MAX;
      setSidebarWidth(next); writeStored(SIDEBAR_WIDTH_KEY, next);
    } else if (event.key === "Enter") { event.preventDefault(); toggleSidebar(); }
  };
  const resetSidebarWidth = () => { setSidebarWidth(SIDEBAR_DEFAULT); writeStored(SIDEBAR_WIDTH_KEY, SIDEBAR_DEFAULT); };

  // Escape: confirmation → search → close. Inline inputs handle (and swallow) their own Escape first.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // This listener runs before the name field's own handler, so leave its Escape alone: it cancels the rename.
      if (event.target instanceof Element && event.target.closest(".pgw-inline-edit")) return;
      event.preventDefault(); event.stopPropagation();
      if (confirmProjectId) { setConfirmProjectId(""); return; }
      if (confirmId) { setConfirmId(""); return; }
      if (projectForm) { setProjectForm(false); return; }
      if (queryRef.current) { setQuery(""); return; }
      onClose?.();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose, confirmId, confirmProjectId, projectForm]);

  const active = projects.find((p) => p.id === activeId) || null;
  const chapters = chaptersByProject[activeId] || [];
  const searching = query.trim().length > 0;
  const hits = useMemo(() => searchWorkspace(projects, chaptersByProject, query), [projects, chaptersByProject, query]);
  const visible = searching ? hits : chapters.map((chapter) => ({ project: active, chapter }));
  const sizeCache = readSizeCache();
  const bytesOf = (chapter) => getDiagramBytes(chapter, sizeCache);
  const projectBytes = sumBytes(chapters.map(bytesOf));
  const allChapters = Object.values(chaptersByProject).flat();
  const totalBytes = sumBytes(allChapters.map(bytesOf));
  const volumePct = Math.max(3, Math.min(100, ((totalBytes || 0) / VOLUME_REFERENCE_BYTES) * 100));
  const lastSync = latestActivity(chapters);
  const confirmProject = projects.find((p) => p.id === confirmProjectId) || null;
  const activeLoadError = active ? loadErrors[active.id] : "";
  const activeListed = Array.isArray(chaptersByProject[activeId]);
  const failedProjects = projects.filter((p) => loadErrors[p.id]);
  const startProjectRename = (project, place) => { setActiveId(project.id); setQuery(""); setRenamingProject({ id: project.id, place }); };
  const activeChapterLabel = (() => {
    const found = allChapters.find((chapter) => chapter.id === activeChapterId);
    return found ? formatChapterLabel(found.chapterNumber) : "";
  })();
  const countFor = (project) => (Array.isArray(chaptersByProject[project.id]) ? chaptersByProject[project.id].length : (Number.isFinite(project.diagramCount) ? project.diagramCount : "·"));

  const run = async (task, failure) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await task(); }
    catch (reason) { if (!isStaleStorageError(reason)) setError(reason?.message || failure); }
    finally { setBusy(false); }
  };

  const changeView = (mode) => { setView(mode); try { globalThis.localStorage?.setItem(VIEW_KEY, mode); } catch { /* preference only */ } };

  const openChapter = (project, chapter) => {
    if (!project || !chapter) return;
    const title = chapter.name || chapter.title || "Untitled";
    showToast(`Loaded ${formatChapterLabel(chapter.chapterNumber)} · "${title}"`);
    if (chapter.id === activeChapterId) { onClose?.(); return; }
    onOpenChapter?.(project, chapter);
  };

  const createProject = (event) => {
    event.preventDefault();
    const name = cleanProjectName(slugDraft);
    if (!name) return;
    if (isProjectNameTaken(projects, name)) { setError(`A project named "${name}" already exists.`); return; }
    run(async () => {
      const created = await workspaceClient.createProject({ name, description: descDraft.trim() });
      const next = [created, ...projects].filter((row) => row?.id);
      setProjects(next); writeWorkspaceCache({ projects: next });
      if (created?.id) { setActiveId(created.id); setChaptersByProject((current) => ({ ...current, [created.id]: [] })); }
      setSlugDraft(""); setDescDraft(""); setProjectForm(false);
      showToast(`Created project ${name}`);
    }, "Could not create project.");
  };

  const commitProjectRename = (project, raw) => {
    // Enter commits and unmounts the field, which can also fire its blur: only the first one counts.
    if (renamingProjectRef.current?.id !== project.id) return;
    setRenamingProject(null);
    const name = cleanProjectName(raw);
    if (!name || name === project.name) return;
    if (isProjectNameTaken(projects, name, project.id)) { setError(`A project named "${name}" already exists.`); return; }
    run(async () => {
      await workspaceClient.updateProject(project.id, { name, description: project.description || "" });
      const next = projects.map((p) => (p.id === project.id ? { ...p, name } : p));
      setProjects(next); writeWorkspaceCache({ projects: next });
      showToast(`Renamed project to "${name}"`);
    }, "Could not rename this project.");
  };

  const deleteProject = (project) => run(async () => {
    try {
      await workspaceClient.deleteProject(project.id);
    } catch (reason) {
      if (reason?.status !== 404) { setConfirmProjectId(""); throw reason; } // 404: already deleted elsewhere, so just drop it here
    }
    setConfirmProjectId("");
    const index = projects.findIndex((p) => p.id === project.id);
    const next = projects.filter((p) => p.id !== project.id);
    setProjects(next);
    setChaptersByProject((current) => { const { [project.id]: _removed, ...rest } = current; return rest; });
    setLoadErrors((current) => { const { [project.id]: _removed, ...rest } = current; return rest; });
    writeWorkspaceCache({ projects: next, chapters: { [project.id]: [] } });
    if (activeId === project.id) setActiveId((next[index] || next[index - 1])?.id || "");
    workspaceClient.getLimits().then((value) => setLimits(value || {})).catch(() => {});
    showToast(`Deleted project "${project.name}"`);
  }, "Could not delete this project.");

  const retryProject = async (projectId) => {
    if (retryingId) return;
    setRetryingId(projectId);
    try {
      await loadChapters(projectId);
      setLoadErrors((current) => { const { [projectId]: _removed, ...rest } = current; return rest; });
    } catch (reason) {
      if (!isStaleStorageError(reason)) setLoadErrors((current) => ({ ...current, [projectId]: describeProjectLoadError(reason) }));
    } finally { setRetryingId(""); }
  };

  const assertCapacity = async () => {
    const current = await workspaceClient.getLimits();
    setLimits(current || {});
    if (isAtDiagramLimit(current)) throw new Error(diagramLimitMessage(current));
  };

  const commitChapters = async (next, before) => {
    writeChapterLayout(activeId, buildChapterLayout(next));
    setChaptersByProject((current) => ({ ...current, [activeId]: next }));
    await Promise.allSettled(getChapterChanges(before, next).map((change) => workspaceClient.updateDiagramChapter(change.id, change)));
  };

  const createChapter = () => run(async () => {
    if (!active) return;
    const existing = readDiagramRows(await workspaceClient.listDiagrams(active.id));
    await assertCapacity();
    const sequence = resolveChapterSequence(existing, readChapterLayout(active.id));
    let name = suggestNextChapterName(sequence);
    if (findDuplicateDiagramName(existing, name)) name = `${name} (${sequence.length + 1})`;
    const result = await workspaceClient.createDiagram({ projectId: active.id, name, format: "excalidraw", document: BLANK_DOCUMENT });
    const created = result?.diagram || result;
    if (!created?.id) { await loadChapters(active.id); return; }
    const next = appendChapter(sequence, { ...created, name: created.name || name, chapterStatus: "up-next" });
    await commitChapters(next, sequence);
    showToast(`Created ${formatChapterLabel(next.length)} · "${created.name || name}"`);
    // Drop straight into naming it, with the suggested name selected.
    renamingChapterRef.current = created.id; setRenamingChapter(created.id);
  }, "Could not create chapter.");

  const commitChapterRename = (project, chapter, raw) => {
    if (renamingChapterRef.current !== chapter.id) return;
    renamingChapterRef.current = ""; setRenamingChapter("");
    const name = String(raw ?? "").trim();
    if (!name || name === chapter.name) return;
    run(async () => {
      const existing = readDiagramRows(await workspaceClient.listDiagrams(project.id));
      if (findDuplicateDiagramName(existing, name, chapter.id)) throw new Error("A chapter with this name already exists in this project. Choose a different name.");
      await workspaceClient.updateDiagram(chapter.id, { name, projectId: project.id });
      setChaptersByProject((current) => ({ ...current, [project.id]: (current[project.id] || []).map((row) => (row.id === chapter.id ? { ...row, name } : row)) }));
      showToast(`Renamed ${formatChapterLabel(chapter.chapterNumber)} · "${name}"`);
    }, "Could not rename chapter.");
  };

  const duplicateChapter = (project, chapter) => run(async () => {
    await assertCapacity();
    await workspaceClient.duplicateDiagram(chapter.id);
    const previousActive = activeId;
    await loadChapters(project.id);
    if (previousActive) setActiveId(previousActive);
    showToast(`Duplicated ${formatChapterLabel(chapter.chapterNumber)}`);
  }, "Could not duplicate chapter.");

  const deleteChapter = (project, chapter) => run(async () => {
    await workspaceClient.deleteDiagram(chapter.id);
    setConfirmId("");
    const before = chaptersByProject[project.id] || [];
    const next = removeChapter(before, chapter.id);
    writeChapterLayout(project.id, buildChapterLayout(next));
    setChaptersByProject((current) => ({ ...current, [project.id]: next }));
    await Promise.allSettled(getChapterChanges(before, next).map((change) => workspaceClient.updateDiagramChapter(change.id, change)));
    showToast(`Deleted "${chapter.name}"`);
  }, "Could not delete chapter.");

  const downloadChapter = async (project, chapter) => {
    if (downloadingId) return;
    setDownloadingId(chapter.id); setError("");
    try {
      const { document, name } = await loadFullDocument(chapter, workspaceClient.getDiagram);
      const title = name || chapter.name;
      const payload = buildChapterExport({ project, chapter: { ...chapter, name: title }, document });
      triggerJsonDownload(downloadFilename(title), payload);
      showToast(`Downloaded ${downloadFilename(title)}`);
    } catch (reason) { setError(reason?.message || "Could not download this chapter."); }
    finally { setDownloadingId(""); }
  };

  const downloadProject = async () => {
    if (!active || downloadingId || !chapters.length) return;
    setDownloadingId("project"); setError("");
    try {
      const entries = [];
      for (const [index, chapter] of chapters.entries()) {
        setExportProgress(`${index + 1}/${chapters.length}`);
        const { document, name } = await loadFullDocument(chapter, workspaceClient.getDiagram);
        entries.push({ chapter: { ...chapter, name: name || chapter.name }, document });
      }
      const filename = projectBundleFilename(active.name);
      triggerJsonDownload(filename, buildProjectBundle({ project: active, entries }));
      showToast(`Downloaded ${filename} (${entries.length} chapter${entries.length === 1 ? "" : "s"})`);
    } catch (reason) { setError(reason?.message || "Could not export this project."); }
    finally { setDownloadingId(""); setExportProgress(""); }
  };

  if (!open) return null;

  const gridClass = view === "list" ? "pgw-list" : "pgw-grid";
  const itemProps = (project, chapter) => ({
    chapter, owner: project, variant: view, showOwner: searching, busy,
    isCurrent: chapter.id === activeChapterId,
    renaming: renamingChapter === chapter.id,
    confirming: confirmId === chapter.id,
    downloading: downloadingId === chapter.id,
    onOpen: () => openChapter(project, chapter),
    onStartRename: () => { renamingChapterRef.current = chapter.id; setRenamingChapter(chapter.id); },
    onCommitRename: (value) => commitChapterRename(project, chapter, value),
    onCancelRename: () => { renamingChapterRef.current = ""; setRenamingChapter(""); },
    onDownload: () => downloadChapter(project, chapter),
    onDuplicate: () => duplicateChapter(project, chapter),
    onAskDelete: () => setConfirmId(chapter.id),
    onCancelDelete: () => setConfirmId(""),
    onConfirmDelete: () => deleteChapter(project, chapter),
  });

  return createPortal(
    <div className="pgw-root" role="dialog" aria-label={isPostgres ? "Postgres Workspace Dashboard" : "Dashboard"}>
      <div className="pgw-topbar">
        <button type="button" className="pgw-back" onClick={onClose}>
          <span aria-hidden="true">←</span> Back to Canvas{activeChapterLabel && <span className="pgw-badge">{activeChapterLabel}</span>}
        </button>
        <div className="pgw-topbar-right">
          <span className="pgw-conn"><i aria-hidden="true" />{isPostgres ? <>Dev - Postgres{portLabel}</> : "Saved Files"}</span>
        </div>
      </div>

      <div className="pgw-shell">
        <div
          ref={panelRef}
          className={`pgw-panel${sidebarOpen ? "" : " is-sidebar-hidden"}${resizing ? " is-resizing" : ""}`}
          style={{ "--pgw-sidebar-w": `${sidebarWidth}px` }}
        >
          {sidebarOpen && (
            <aside className="pgw-sidebar" aria-label="Projects">
              <div className="pgw-brand">
                <span className="pgw-brand-icon"><DatabaseIcon /></span>
                <span className="pgw-brand-text"><b>{isPostgres ? "Workspace DB" : "Saved Files"}</b><small><i aria-hidden="true" />{isPostgres ? <>Postgres{portLabel}</> : "Synced to your account"}</small></span>
                <span className="pgw-pill">SKETCHIZI</span>
              </div>
              <div className="pgw-side-head">
                <span>PROJECTS ({projects.length})</span>
                <button type="button" onClick={() => setProjectForm((value) => !value)} aria-expanded={projectForm}>+ New</button>
              </div>
              {projectForm && (
                <form className="pgw-project-form" onSubmit={createProject}>
                  <input autoFocus maxLength={120} value={slugDraft} onChange={(event) => setSlugDraft(event.target.value)} placeholder="Project name" aria-label="Project name" />
                  <input maxLength={240} value={descDraft} onChange={(event) => setDescDraft(event.target.value)} placeholder="Description (optional)" aria-label="Project description" />
                  <div><button type="button" onClick={() => setProjectForm(false)}>Cancel</button><button type="submit" className="is-primary" disabled={busy || !cleanProjectName(slugDraft)}>Create</button></div>
                </form>
              )}
              <ul className="pgw-projects">
                {projects.map((project) => (
                  <li key={project.id} className="pgw-project-row">
                    {renamingProject?.id === project.id && renamingProject.place === "sidebar" ? (
                      <InlineName value={project.name} label="Project name" onCommit={(value) => commitProjectRename(project, value)} onCancel={() => setRenamingProject(null)} />
                    ) : (
                      <>
                        <button type="button" className={`pgw-project${project.id === activeId && !searching ? " is-selected" : ""}`} onClick={() => { setActiveId(project.id); setQuery(""); setRenamingProject(null); }} onDoubleClick={() => { if (!busy) startProjectRename(project, "sidebar"); }} title={project.name}>
                          <i className={project.id === activeProjectId ? "is-open" : ""} aria-hidden="true" />
                          <span>{project.name}</span>
                          {loadErrors[project.id]
                            ? <em className="is-warning" title={`Files not loaded. ${loadErrors[project.id]}`} aria-label="Files not loaded">!</em>
                            : <em>{countFor(project)}</em>}
                        </button>
                        <span className="pgw-project-actions">
                          <button type="button" disabled={busy} onClick={() => startProjectRename(project, "sidebar")} aria-label={`Rename project ${project.name}`} title="Rename project"><PencilIcon /></button>
                          <button type="button" className="is-danger" disabled={busy} onClick={() => setConfirmProjectId(project.id)} aria-label={`Delete project ${project.name}`} title="Delete project"><TrashIcon /></button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
                {!projects.length && !loading && <li className="pgw-muted">No projects yet.</li>}
              </ul>
              <div className="pgw-volume">
                <div className="pgw-volume-top"><span>Synced Volume</span><b className="pgw-mono">{totalBytes === null ? "—" : formatBytes(totalBytes)}</b></div>
                <div className="pgw-bar" role="progressbar" aria-label="Synced volume" aria-valuenow={Math.round(volumePct)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${volumePct}%` }} /></div>
                <div className="pgw-volume-foot"><span>{allChapters.length} chapter{allChapters.length === 1 ? "" : "s"}</span><span>{isPostgres ? "Local Docker Vol" : "Cloud storage"}</span></div>
              </div>
            </aside>
          )}

          <div
            className="pgw-divider"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize projects sidebar"
            aria-valuemin={SIDEBAR_MIN}
            aria-valuemax={SIDEBAR_MAX}
            aria-valuenow={sidebarOpen ? sidebarWidth : 0}
            tabIndex={sidebarOpen ? 0 : -1}
            onPointerDown={sidebarOpen ? startResize : undefined}
            onDoubleClick={sidebarOpen ? resetSidebarWidth : undefined}
            onKeyDown={sidebarOpen ? onDividerKeyDown : undefined}
          >
            {sidebarOpen && <span className="pgw-divider-grip" aria-hidden="true" />}
            <button
              type="button"
              className="pgw-divider-toggle"
              onClick={toggleSidebar}
              aria-label={sidebarOpen ? "Collapse projects sidebar" : "Expand projects sidebar"}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={sidebarOpen ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
              </svg>
            </button>
          </div>

          <main className="pgw-main">
            <div className="pgw-toolbar">
              <label className="pgw-search">
                <SearchIcon />
                <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isPostgres ? "Jump to chapter or project across Postgres..." : "Jump to chapter or project across your cloud files..."} aria-label="Search chapters and projects" autoComplete="off" spellCheck={false} />
                {query && <button type="button" className="pgw-search-clear" aria-label="Clear search" onClick={() => { setQuery(""); searchRef.current?.focus(); }}>×</button>}
                <kbd className="pgw-kbd" aria-hidden="true" title="Press / or Ctrl/Cmd+K to search">/</kbd>
              </label>
              <div className="pgw-segmented" role="group" aria-label="Chapter layout">
                <button type="button" className={view === "grid" ? "is-selected" : ""} aria-pressed={view === "grid"} onClick={() => changeView("grid")}>Grid</button>
                <button type="button" className={view === "list" ? "is-selected" : ""} aria-pressed={view === "list"} onClick={() => changeView("list")}>List</button>
              </div>
              <span className="pgw-toolbar-divider" aria-hidden="true" />
              <button type="button" className="pgw-btn" onClick={downloadProject} disabled={!active || !chapters.length || Boolean(downloadingId)} title="Download the whole project as one bundle">
                <DownloadIcon size={15} /> {downloadingId === "project" ? `Exporting ${exportProgress}` : "Download project"}
              </button>
              <button type="button" className="pgw-btn is-primary" onClick={createChapter} disabled={!active || busy}><PlusIcon /> New chapter</button>
            </div>

            {error && <div className="pgw-error" role="alert">{error}<button type="button" aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}

            {loading ? <p className="pgw-muted pgw-pad">{isPostgres ? "Loading your Postgres workspace…" : "Loading your cloud workspace…"}</p> : !active && !projects.length ? (
              <div className="pgw-empty"><h2>No projects in this database yet</h2><p>Create a project to start organizing chapters.</p><button type="button" className="pgw-btn is-primary" onClick={() => { setSidebarOpen(true); setProjectForm(true); }}>+ New project</button></div>
            ) : (
              <>
                <header className="pgw-header">
                  <div className="pgw-title-row">
                    {active && renamingProject?.id === active.id && renamingProject.place === "header"
                      ? <InlineName value={active.name} label="Workspace project name" onCommit={(value) => commitProjectRename(active, value)} onCancel={() => setRenamingProject(null)} />
                      : <h1 title={active?.name}>{active?.name}</h1>}
                    {!renamingProject && active && <button type="button" className="pgw-mini-icon" disabled={busy} onClick={() => startProjectRename(active, "header")} aria-label="Rename workspace project" title="Rename workspace project"><PencilIcon /></button>}
                    {!renamingProject && active && <button type="button" className="pgw-mini-icon is-danger" disabled={busy} onClick={() => setConfirmProjectId(active.id)} aria-label="Delete workspace project" title="Delete workspace project"><TrashIcon /></button>}
                    {!activeLoadError && <span className="pgw-synced"><CheckIcon /> Synced</span>}
                  </div>
                  <p>{active?.description || (isPostgres ? "Chapters stored in your Postgres database." : "Chapters stored in your Saved Files.")}</p>
                  <div className="pgw-kpis">
                    <div><small>Chapters</small><b className="pgw-mono">{searching ? hits.length : active ? countFor(active) : 0}</b></div>
                    <div><small>Project Size</small><b className="pgw-mono">{projectBytes === null ? "—" : formatBytes(projectBytes)}</b></div>
                    <div><small>Last Sync</small><b>{formatRelativeTime(lastSync)}</b></div>
                  </div>
                </header>

                {searching && failedProjects.length > 0 && <p className="pgw-muted pgw-pad-x">Not searched, because their files could not be loaded: {failedProjects.map((p) => p.name).join(", ")}.</p>}
                {!searching && activeLoadError && (
                  <div className="pgw-load-error" role="alert">
                    <span><b>{activeListed ? "Showing the last list saved on this device." : "The files in this project could not be loaded."}</b> {activeLoadError} Your files are still stored.</span>
                    <button type="button" className="pgw-btn" onClick={() => retryProject(active.id)} disabled={Boolean(retryingId)}>{retryingId === active.id ? "Loading…" : "Try again"}</button>
                  </div>
                )}
                {searching && <p className="pgw-muted pgw-pad-x">{hits.length} match{hits.length === 1 ? "" : "es"} across all projects</p>}
                {visible.length ? (
                  <div className={gridClass}>
                    {visible.map(({ project, chapter }) => <ChapterItem key={chapter.id} {...itemProps(project, chapter)} />)}
                  </div>
                ) : !searching && active && !activeListed ? (
                  activeLoadError ? null : <p className="pgw-muted pgw-pad" role="status">Loading this project’s files…</p>
                ) : <p className="pgw-muted pgw-pad">{searching ? "No matching chapters or projects." : "No chapters yet. Use “+ New chapter” to add CH 01."}</p>}
              </>
            )}
          </main>
        </div>
      </div>
      {confirmProject && (
        <div className="pgw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setConfirmProjectId(""); }}>
          <div className="pgw-modal" role="alertdialog" aria-modal="true" aria-labelledby="pgw-delete-title" aria-describedby="pgw-delete-text">
            <h2 id="pgw-delete-title">Delete “{confirmProject.name}”?</h2>
            <p id="pgw-delete-text">{projectDeleteSummary({
              count: loadErrors[confirmProject.id] ? null : countFor(confirmProject),
              hasOpenChapter: confirmProject.id === activeProjectId,
            })}</p>
            <div>
              <button type="button" className="pgw-btn" autoFocus onClick={() => setConfirmProjectId("")} disabled={busy}>Cancel</button>
              <button type="button" className="pgw-btn is-delete" onClick={() => deleteProject(confirmProject)} disabled={busy}>{busy ? "Deleting…" : "Delete project"}</button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="pgw-toast" role="status" aria-live="polite">{toast}</div>}
    </div>,
    document.body,
  );
}
