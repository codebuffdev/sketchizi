import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { setDashboardOpen } from "./dashboardOpenState.js";
import { createPortal } from "react-dom";
import { readWorkspaceCache, workspaceClient, writeWorkspaceCache } from "./workspaceClient.js";
import { cleanProjectName, describeProjectLoadError, isProjectNameTaken, projectDeleteSummary, runLimited } from "./projectActions.js";
import { isStaleStorageError } from "./diagramOwnership.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import { getCustomBackendConfig } from "../../services/storage/storageTargets.js";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { findDuplicateDiagramName, readDiagramRows } from "./diagramNames.js";
import {
  appendChapter, buildChapterLayout, getChapterChanges, readChapterLayout, removeChapter, reorderChapters,
  resolveChapterSequence, suggestNextChapterName, writeChapterLayout,
} from "./chapterSequence.js";
import { downloadFilename, formatBytes, getDiagramBytes, loadFullDocument, readSizeCache, sumBytes, triggerJsonDownload } from "./diagramSize.js";
import { diagramLimitMessage, isAtDiagramLimit, resolveDiagramLimit } from "./diagramLimit.js";
import {
  buildChapterExport, buildProjectBundle, formatRelativeTime, latestActivity, projectBundleFilename, searchWorkspace, sidecarPortLabel,
} from "./workspaceExport.js";
import { NEW_FILE_KINDS, newFileDocument } from "./newFileDocument.js";
import { markdownPreviewRows } from "./markdownChapterPreview.js";
import { CLUSTER_COLORS, SEMANTIC_TYPES } from "../thinking/thinkingModel.js";
import { FILE_KIND_LABELS, fileKind, thinkingPreview, useFilePreview } from "./filePreview.js";
import { FILE_SORTS, defaultProjectId, filesLabel, isFileSort, lastUsedAt, recentFiles, searchProjects, sortFiles } from "./dashboardModel.js";
import WorkspaceModeIcon from "./WorkspaceModeIcon.jsx";
import "./postgres-workspace-dashboard.css";

const VIEW_KEY = "sketchizi.pgWorkspace.view.v1";
const SORT_KEY = "sketchizi.pgWorkspace.sort.v1";
const SIDEBAR_WIDTH_KEY = "sketchizi.pgWorkspace.sidebarWidth.v1";
const SIDEBAR_OPEN_KEY = "sketchizi.pgWorkspace.sidebarOpen.v1";
export const SIDEBAR_MIN = 190;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 232;
export const clampSidebarWidth = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(n))) : SIDEBAR_DEFAULT;
};
const readStored = (key) => { try { return globalThis.localStorage?.getItem(key); } catch { return null; } };
const writeStored = (key, value) => { try { globalThis.localStorage?.setItem(key, String(value)); } catch { /* preference only */ } };
const HOME = "";

const GLYPHS = {
  back: "m14 6-6 6 6 6",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  move: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 13h6m-2.5-2.500L15 13l-2.5 2.5",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  list: "M4 6h16M4 12h16M4 18h16",
  rename: "m4 20 1-4L16.5 4.500l3 3L8 19z",
  copy: "M9 9h11v11H9zM5 15V4h11",
  download: "M12 4v11m-5-4 5 5 5-5M5 20h14",
  trash: "M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14",
  down: "m7 10 5 5 5-5",
  check: "m5 12 5 5 9-10",
};
const Glyph = ({ name, size = 17 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={GLYPHS[name]} /></svg>;
const DotsIcon = () => <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></svg>;
const titleOf = (chapter) => chapter.name || chapter.title || "Untitled";

/** A Markdown page: the top of the page in miniature (its text lives in the document extensions, not as shapes). */
function MiniPage({ text }) {
  const rows = markdownPreviewRows(text);
  if (!rows.length) return <div className="pgw-thumb-empty" aria-hidden="true">Empty page</div>;
  return (
    <div className="pgw-page" aria-hidden="true">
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

const boardColor = (item, group) => (group ? CLUSTER_COLORS[item?.color] : item?.color || SEMANTIC_TYPES[item?.type]?.color);
/** A thinking board: its cards and groups as boxes. */
function MiniBoard({ board }) {
  const preview = thinkingPreview(board, boardColor);
  if (!preview) return <span className="pgw-thumb-note">Empty</span>;
  const pad = Math.max(preview.width, preview.height) * 0.06;
  return (
    <svg className="pgw-thumb-svg" viewBox={`${preview.x - pad} ${preview.y - pad} ${preview.width + pad * 2} ${preview.height + pad * 2}`} aria-hidden="true">
      {preview.boxes.map((box, index) => (
        <g key={index}>
          <rect x={box.x} y={box.y} width={box.width} height={box.height} rx="12" fill={box.color} fillOpacity={box.group ? 0.07 : 0.16} stroke={box.color} strokeWidth="2" strokeDasharray={box.group ? "8 6" : undefined} />
          {box.title && <text x={box.x + 16} y={box.y + 34} fontSize="18" fill="currentColor">{box.title}</text>}
        </g>
      ))}
    </svg>
  );
}

/** A network: its machines and cables. */
function MiniNetwork({ lab }) {
  const devices = (Array.isArray(lab?.devices) ? lab.devices : []).filter((device) => Number.isFinite(device?.x) && Number.isFinite(device?.y)).slice(0, 80);
  if (!devices.length) return <span className="pgw-thumb-note">Empty</span>;
  const spots = new Map(devices.map((device) => [device.id, device]));
  const x = Math.min(...devices.map((device) => device.x)) - 30, y = Math.min(...devices.map((device) => device.y)) - 30;
  const width = Math.max(420, Math.max(...devices.map((device) => device.x)) + 154 - x), height = Math.max(240, Math.max(...devices.map((device) => device.y)) + 112 - y);
  return (
    <svg className="pgw-thumb-svg" viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true">
      {(Array.isArray(lab.links) ? lab.links : []).map((link) => { const a = spots.get(link?.a?.device), b = spots.get(link?.b?.device); return a && b ? <line key={link.id} x1={a.x + 62} y1={a.y + 41} x2={b.x + 62} y2={b.y + 41} stroke="#059669" strokeWidth="4" /> : null; })}
      {devices.map((device) => <g key={device.id}><rect x={device.x} y={device.y} width="124" height="82" rx="14" fill="var(--pgw-surface, #fff)" stroke="#059669" strokeWidth="3" /><text x={device.x + 62} y={device.y + 48} fontSize="20" textAnchor="middle" fill="currentColor">{String(device.name || "").slice(0, 11)}</text></g>)}
    </svg>
  );
}

/** What is inside a file, drawn once its card scrolls into view. */
function FilePicture({ file, dark }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    if (typeof IntersectionObserver !== "function") { setSeen(true); return undefined; }
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setSeen(true); }, { rootMargin: "200px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen]);
  // A list read from this device has no documents; the fresh one brings them along, so do not fetch them twice.
  const preview = useFilePreview(file, { dark, wanted: seen && !file.fromCache });
  let picture = null;
  if (preview?.failed) picture = <span className="pgw-thumb-note">No preview</span>;
  else if (preview?.text !== null && preview?.text !== undefined) picture = <MiniPage text={preview.text} />;
  else if (preview?.kind === "thinking") picture = <MiniBoard board={preview.board} />;
  else if (preview?.kind === "network") picture = <MiniNetwork lab={preview.lab} />;
  else if (preview?.kind === "ai-lab") picture = <MiniAiLab lab={preview.lab} />;
  else if (preview) picture = preview.url ? <img className="pgw-thumb-img" src={preview.url} alt="" draggable={false} /> : <span className="pgw-thumb-note">Empty</span>;
  return <span ref={ref} className={`pgw-picture${preview ? "" : " is-loading"}`}>{picture}</span>;
}

/** An AI Lab: tokens that become numbers, or the network it is set to. */
function MiniAiLab({ lab }) {
  if (lab?.chapter === "attention") {
    return (
      <svg className="pgw-thumb-svg" viewBox="0 0 420 260" aria-hidden="true">
        {[[90, 0.25, 1.5], [170, 0.35, 2.5], [250, 0.9, 7]].map(([x, opacity, width]) => <path key={x} d={`M330 158Q${(x + 330) / 2} ${158 - (330 - x) * 0.75} ${x} 158`} fill="none" stroke="#059669" strokeWidth={width} opacity={opacity} strokeLinecap="round" />)}
        {["the", "boat", "river", "bank"].map((text, index) => <g key={text}><rect x={56 + index * 80} y="164" width="68" height="38" rx="9" fill={index === 3 ? "#059669" : "var(--pgw-surface, #fff)"} stroke="#059669" strokeWidth="2.5" /><text x={90 + index * 80} y="189" textAnchor="middle" fontSize="17" fontWeight="600" fill={index === 3 ? "#fff" : "#059669"}>{text}</text></g>)}
      </svg>
    );
  }
  if (lab?.chapter === "tokens") {
    return (
      <svg className="pgw-thumb-svg" viewBox="0 0 420 260" aria-hidden="true">
        {[[50, 84, "The"], [146, 104, "cat"], [262, 108, "sleeps"]].map(([x, width, text]) => <g key={text}><rect x={x} y="60" width={width} height="46" rx="10" fill="var(--pgw-surface, #fff)" stroke="#059669" strokeWidth="3" /><text x={x + width / 2} y="90" textAnchor="middle" fontSize="20" fontWeight="600" fill="#059669">{text}</text>{[0, 1, 2, 3].map((row) => <rect key={row} x={x + 12} y={128 + row * 20} width={(width - 24) * [0.9, 0.45, 0.7, 0.3][(row + text.length) % 4]} height="10" rx="5" fill="#059669" opacity="0.4" />)}</g>)}
      </svg>
    );
  }
  const stored = lab?.chapters?.["neural-networks"]?.settings?.network?.hidden;
  const sizes = [2, ...(Array.isArray(stored) && stored.length ? stored : [4]).slice(0, 3).map((size) => Math.min(8, Math.max(1, Math.round(Number(size)) || 1))), 1];
  const at = (layer, index) => [50 + (layer / (sizes.length - 1)) * 320, 130 + (index - (sizes[layer] - 1) / 2) * 28];
  const dots = sizes.flatMap((size, layer) => Array.from({ length: size }, (_, index) => ({ layer, index, spot: at(layer, index) })));
  return (
    <svg className="pgw-thumb-svg" viewBox="0 0 420 260" aria-hidden="true">
      {dots.flatMap((from) => dots.filter((to) => to.layer === from.layer + 1).map((to) => <line key={`${from.layer}-${from.index}-${to.index}`} x1={from.spot[0]} y1={from.spot[1]} x2={to.spot[0]} y2={to.spot[1]} stroke="#059669" strokeOpacity="0.4" strokeWidth="1.5" />))}
      {dots.map(({ layer, index, spot }) => <circle key={`${layer}-${index}`} cx={spot[0]} cy={spot[1]} r="10" fill="var(--pgw-surface, #fff)" stroke="#059669" strokeWidth="3" />)}
    </svg>
  );
}

/** A project's cover: the files edited last, or a note when there is nothing to show. */
function ProjectCover({ files, dark, note }) {
  const shown = files.length >= 3 ? files.slice(0, 3) : files.slice(0, 1);
  if (!shown.length) return <span className="pgw-thumb-note">{note}</span>;
  return <span className={`pgw-cover${shown.length === 1 ? " is-single" : ""}`}>{shown.map((file) => <FilePicture key={file.id} file={file} dark={dark} />)}</span>;
}

/** A small menu under the button that opened it. Arrow keys move, Escape or a click elsewhere closes. */
function Menu({ anchor, label, onClose, children }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    const box = anchor.getBoundingClientRect(); const own = ref.current;
    const left = Math.max(8, Math.min(box.right - own.offsetWidth, window.innerWidth - own.offsetWidth - 8));
    const below = box.bottom + 5;
    const top = below + own.offsetHeight <= window.innerHeight - 8 ? below : Math.max(8, box.top - own.offsetHeight - 5);
    setPlace({ left, top });
  }, [anchor, label]);
  useEffect(() => {
    if (place) ref.current?.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [Boolean(place), label]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const release = closeOnEscape(() => { closeRef.current(); anchor.focus?.(); });
    const onDown = (event) => { if (!ref.current?.contains(event.target) && !anchor.contains(event.target)) closeRef.current(); };
    const close = () => closeRef.current();
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", close);
    return () => { release(); document.removeEventListener("pointerdown", onDown, true); window.removeEventListener("resize", close); };
  }, [anchor]);
  const onKeyDown = (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (event.target instanceof HTMLSelectElement) return;
    event.preventDefault();
    const items = [...ref.current.querySelectorAll("button:not(:disabled)")];
    items[(items.indexOf(document.activeElement) + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return <div ref={ref} className="pgw-menu" role="menu" aria-label={label} style={place || { visibility: "hidden", left: 0, top: 0 }} onKeyDown={onKeyDown}>{children}</div>;
}
const MenuItem = ({ glyph, children, danger = false, checked, disabled = false, onClick }) => (
  <button type="button" role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} className={`pgw-menu-item${danger ? " is-danger" : ""}`} disabled={disabled} onClick={onClick}>
    {glyph}<span>{children}</span>{checked && <Glyph name="check" size={15} />}
  </button>
);

function Modal({ title, titleId, role = "dialog", busy, onClose, children }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => closeOnEscape(() => { if (!busyRef.current) closeRef.current(); }), []);
  return (
    <div className="pgw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="pgw-modal" role={role} aria-modal="true" aria-labelledby={titleId}><h2 id={titleId}>{title}</h2>{children}</div>
    </div>
  );
}

/** One file, as a card or as a row of the list. */
function FileItem({ chapter, owner, list, dark, isCurrent, time, menuOpen, renaming, drag, onOpen, onStartRename, onCommitRename, onCancelRename, onMenu }) {
  const name = titleOf(chapter);
  const kind = fileKind(chapter.document) || "canvas";
  const bytes = getDiagramBytes(chapter, readSizeCache());
  const when = isCurrent ? <span className="pgw-now">Open now</span> : formatRelativeTime(time);
  const thumb = <button type="button" className="pgw-thumb" aria-label={`Open ${name}`} aria-current={isCurrent || undefined}><FilePicture file={chapter} dark={dark} /></button>;
  const nameNode = renaming
    ? <InlineName value={name} label="File name" onCommit={onCommitRename} onCancel={onCancelRename} />
    : <b className="pgw-name" title={name} onDoubleClick={onStartRename}>{name}</b>;
  const more = <button type="button" className={`pgw-icon pgw-more${menuOpen ? " is-open" : ""}`} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`Options for ${name}`} title="Options" onClick={(event) => { event.stopPropagation(); onMenu(event.currentTarget); }}><DotsIcon /></button>;
  // One handler for the whole card: the picture is the button keyboards and screen readers use, and its click bubbles here.
  const shell = { "data-chapter-id": chapter.id, onClick: renaming ? undefined : onOpen, ...(renaming ? {} : drag) };
  if (list) {
    return (
      <div {...shell} className={`pgw-row${drag?.className || ""}`}>
        {thumb}{nameNode}<span>{FILE_KIND_LABELS[kind]}</span><span>{when}</span><span>{Number.isFinite(bytes) ? formatBytes(bytes) : "—"}</span>{more}
      </div>
    );
  }
  return (
    <article {...shell} className={`pgw-card${drag?.className || ""}`}>
      {thumb}
      <div className="pgw-card-foot">
        <span className="pgw-kind" title={FILE_KIND_LABELS[kind]}><WorkspaceModeIcon mode={kind} /></span>
        <div className="pgw-card-text">{nameNode}<small>{when}{owner && <> · {owner.name}</>}</small></div>
        {!renaming && more}
      </div>
    </article>
  );
}

const WIDE = "(min-width: 1300px)";
function useRecentCount() {
  const [count, setCount] = useState(() => (window.matchMedia?.(WIDE).matches ? 5 : 4));
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return undefined;
    const onChange = () => setCount(query.matches ? 5 : 4);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return count;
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

/** One request per project, but only a few at a time: each reply can carry every image in the project. */
const MAX_PARALLEL_PROJECTS = 3;

/**
 * Full-screen Dashboard: the single place to browse projects and their files, for Custom Postgres (dev) and Cloud storage alike.
 * Home shows the files used last and every project; a project shows its files. Files open back into the editor through
 * `onOpenChapter` ("chapter" is the name the code and the saved order use for a project's file).
 */
export default function PostgresWorkspaceDashboard({ open, onClose, onOpenChapter, activeProjectId = "", activeChapterId = "", isDark = false }) {
  const { epoch: storageEpoch, mode: storageMode } = useStorageTarget();
  const isPostgres = storageMode === "custom_postgres";
  const portLabel = sidecarPortLabel(getCustomBackendConfig().url);
  const [projects, setProjects] = useState([]);
  const [chaptersByProject, setChaptersByProject] = useState({});
  const [activeId, setActiveId] = useState(HOME); // the project on screen, or HOME
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState({ admin: false });
  const [query, setQuery] = useState("");
  const [view, setView] = useState(() => (readStored(VIEW_KEY) === "list" ? "list" : "grid"));
  const [sort, setSort] = useState(() => (isFileSort(readStored(SORT_KEY)) ? readStored(SORT_KEY) : "mine"));
  const [menu, setMenu] = useState(null); // { kind, anchor, project, chapter }
  const [newFileIn, setNewFileIn] = useState("");
  const [dragging, setDragging] = useState(null); // { project, chapter }
  const [dropOn, setDropOn] = useState("");
  const recentCount = useRecentCount();
  const [sidebarOpen, setSidebarOpen] = useState(() => readStored(SIDEBAR_OPEN_KEY) !== "false");
  const [sidebarWidth, setSidebarWidth] = useState(() => clampSidebarWidth(readStored(SIDEBAR_WIDTH_KEY) ?? SIDEBAR_DEFAULT));
  const [resizing, setResizing] = useState(false);
  const panelRef = useRef(null);
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;
  const [projectForm, setProjectForm] = useState(false);
  const [slugDraft, setSlugDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  // Which project name is being edited, and where the field is shown: { id, place: "header" | "sidebar" | "card" } or null.
  const [renamingProject, setRenamingProjectState] = useState(null);
  const renamingProjectRef = useRef(null);
  const setRenamingProject = useCallback((next) => { renamingProjectRef.current = next; setRenamingProjectState(next); }, []);
  const [confirmProjectId, setConfirmProjectId] = useState("");
  const [loadErrors, setLoadErrors] = useState({}); // { [projectId]: message } for projects whose files could not be listed
  const [retryingId, setRetryingId] = useState("");
  const [renamingChapter, setRenamingChapter] = useState("");
  const renamingChapterRef = useRef("");
  const [confirmFile, setConfirmFile] = useState(null); // { project, chapter }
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
    // What this device saw last is on screen at once; the server's list replaces it.
    const cached = readWorkspaceCache();
    const seed = (rows) => {
      const seeded = {};
      for (const row of rows) if (Array.isArray(cached.chapters[row.id])) seeded[row.id] = resolveChapterSequence(cached.chapters[row.id], readChapterLayout(row.id)).map((chapter) => ({ ...chapter, fromCache: true }));
      return seeded;
    };
    const known = cached.projects.filter((row) => row?.id);
    setLoading(!known.length); setError(""); setProjects(known); setChaptersByProject(seed(known)); setLoadErrors({}); setActiveId(HOME);
    (async () => {
      try {
        const result = await workspaceClient.listProjects();
        const rows = (Array.isArray(result) ? result : result?.projects || []).filter((row) => row?.id);
        if (cancelled) return;
        writeWorkspaceCache({ projects: rows });
        setProjects(rows);
        setActiveId((current) => (rows.some((p) => p.id === current) ? current : HOME));
        setLoading(false);
        workspaceClient.getLimits().then((value) => { if (!cancelled) setLimits(value || {}); }).catch(() => {});
        setChaptersByProject(seed(rows));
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
    if (!open) { setQuery(""); setProjectForm(false); setRenamingProject(null); setRenamingChapter(""); renamingChapterRef.current = ""; setConfirmFile(null); setConfirmProjectId(""); setMenu(null); setDragging(null); }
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

  // Escape: search → close. Menus, dialogs and name fields handle (and swallow) their own Escape first.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // This listener runs before the name field's own handler, so leave its Escape alone: it cancels the rename.
      if (event.target instanceof Element && event.target.closest(".pgw-inline-edit")) return;
      event.preventDefault(); event.stopPropagation();
      if (queryRef.current) { setQuery(""); return; }
      onClose?.();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  const active = projects.find((p) => p.id === activeId) || null;
  const chapters = chaptersByProject[activeId] || [];
  const searching = query.trim().length > 0;
  const hits = useMemo(() => searchWorkspace(projects, chaptersByProject, query), [projects, chaptersByProject, query]);
  const sizeCache = readSizeCache();
  const bytesOf = (chapter) => getDiagramBytes(chapter, sizeCache);
  const visible = sortFiles(chapters, sort, bytesOf);
  const recent = useMemo(() => recentFiles(projects, chaptersByProject, recentCount), [projects, chaptersByProject, recentCount]);
  const projectHits = useMemo(() => searchProjects(projects, query), [projects, query]);
  const allChapters = projects.flatMap((project) => chaptersByProject[project.id] || []);
  const totalBytes = sumBytes(allChapters.map(bytesOf));
  const confirmProject = projects.find((p) => p.id === confirmProjectId) || null;
  const activeLoadError = active ? loadErrors[active.id] : "";
  const activeListed = Array.isArray(chaptersByProject[activeId]);
  const failedProjects = projects.filter((p) => loadErrors[p.id]);
  const countFor = (project) => (Array.isArray(chaptersByProject[project.id]) ? chaptersByProject[project.id].length : (Number.isFinite(project.diagramCount) ? project.diagramCount : null));
  const changedAt = (project) => latestActivity([project, ...(chaptersByProject[project.id] || [])]);
  const limit = resolveDiagramLimit(limits);
  const usage = `${limits.diagramLimit !== undefined && Number.isFinite(limit) ? `${limits.diagramCount ?? allChapters.length} of ${filesLabel(limit)}` : filesLabel(allChapters.length)}${totalBytes ? ` · ${formatBytes(totalBytes)}` : ""}`;
  const mainRef = useRef(null);
  const go = (id) => { setActiveId(id); setQuery(""); setRenamingProject(null); setMenu(null); mainRef.current?.scrollTo?.(0, 0); };
  const toggleMenu = (kind, anchor, details = {}) => setMenu((current) => (current?.anchor === anchor ? null : { kind, anchor, ...details }));
  const startProjectRename = (project, place) => { setMenu(null); setRenamingProject({ id: project.id, place }); };

  const run = async (task, failure) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await task(); }
    catch (reason) { if (!isStaleStorageError(reason)) setError(reason?.message || failure); }
    finally { setBusy(false); }
  };

  const changeView = (mode) => { setView(mode); writeStored(VIEW_KEY, mode); };
  const changeSort = (value) => { setSort(value); writeStored(SORT_KEY, value); setMenu(null); };

  const startFileRename = (chapter) => { if (busy) return; renamingChapterRef.current = chapter.id; setRenamingChapter(chapter.id); };
  const openChapter = (project, chapter) => {
    if (!project || !chapter) return;
    showToast(`Opening "${titleOf(chapter)}"`);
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
    const next = projects.filter((p) => p.id !== project.id);
    setProjects(next);
    setChaptersByProject((current) => { const { [project.id]: _removed, ...rest } = current; return rest; });
    setLoadErrors((current) => { const { [project.id]: _removed, ...rest } = current; return rest; });
    writeWorkspaceCache({ projects: next, chapters: { [project.id]: [] } });
    if (activeId === project.id) setActiveId(HOME);
    refreshLimits();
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

  const refreshLimits = () => { workspaceClient.getLimits().then((value) => setLimits(value || {})).catch(() => {}); };
  const assertCapacity = async () => {
    const current = await workspaceClient.getLimits();
    setLimits(current || {});
    if (isAtDiagramLimit(current)) throw new Error(diagramLimitMessage(current));
  };

  const commitChapters = async (projectId, next, before) => {
    writeChapterLayout(projectId, buildChapterLayout(next));
    setChaptersByProject((current) => ({ ...current, [projectId]: next }));
    await Promise.allSettled(getChapterChanges(before, next).map((change) => workspaceClient.updateDiagramChapter(change.id, change)));
  };

  const createFile = (project, kind) => run(async () => {
    if (!project) return;
    const existing = readDiagramRows(await workspaceClient.listDiagrams(project.id));
    await assertCapacity();
    const sequence = resolveChapterSequence(existing, readChapterLayout(project.id));
    let name = suggestNextChapterName(sequence);
    if (findDuplicateDiagramName(existing, name)) name = `${name} (${sequence.length + 1})`;
    const document = newFileDocument(kind, name);
    const result = await workspaceClient.createDiagram({ projectId: project.id, name, format: "excalidraw", document });
    const created = result?.diagram || result;
    if (!created?.id) { await loadChapters(project.id); return; }
    const next = appendChapter(sequence, { document, updatedAt: new Date().toISOString(), ...created, name: created.name || name, chapterStatus: "up-next" });
    await commitChapters(project.id, next, sequence);
    go(project.id);
    refreshLimits();
    // Drop straight into naming it, with the suggested name selected.
    renamingChapterRef.current = created.id; setRenamingChapter(created.id);
  }, "Could not create the file.");

  const commitChapterRename = (project, chapter, raw) => {
    if (renamingChapterRef.current !== chapter.id) return;
    renamingChapterRef.current = ""; setRenamingChapter("");
    const name = String(raw ?? "").trim();
    if (!name || name === chapter.name) return;
    run(async () => {
      const existing = readDiagramRows(await workspaceClient.listDiagrams(project.id));
      if (findDuplicateDiagramName(existing, name, chapter.id)) throw new Error("A file with this name already exists in this project. Choose a different name.");
      await workspaceClient.updateDiagram(chapter.id, { name, projectId: project.id });
      setChaptersByProject((current) => ({ ...current, [project.id]: (current[project.id] || []).map((row) => (row.id === chapter.id ? { ...row, name } : row)) }));
      showToast(`Renamed to "${name}"`);
    }, "Could not rename the file.");
  };

  const duplicateChapter = (project, chapter) => run(async () => {
    await assertCapacity();
    await workspaceClient.duplicateDiagram(chapter.id);
    await loadChapters(project.id);
    refreshLimits();
    showToast(`Duplicated "${titleOf(chapter)}"`);
  }, "Could not duplicate the file.");

  const deleteChapter = (project, chapter) => run(async () => {
    try { await workspaceClient.deleteDiagram(chapter.id); } catch (reason) {
      if (reason?.status !== 404) { setConfirmFile(null); throw reason; }
    }
    setConfirmFile(null);
    const before = chaptersByProject[project.id] || [];
    const next = removeChapter(before, chapter.id);
    await commitChapters(project.id, next, before);
    refreshLimits();
    showToast(`Deleted "${titleOf(chapter)}"`);
  }, "Could not delete the file.");

  const moveFile = (project, chapter, target) => run(async () => {
    setMenu(null);
    if (!target || target.id === project.id) return;
    const there = readDiagramRows(await workspaceClient.listDiagrams(target.id));
    if (findDuplicateDiagramName(there, titleOf(chapter))) throw new Error(`"${target.name}" already has a file named "${titleOf(chapter)}". Rename one of them first.`);
    await workspaceClient.updateDiagram(chapter.id, { name: titleOf(chapter), projectId: target.id });
    // An open tab of this file must keep saving and listing its neighbours under the new project.
    window.dispatchEvent(new CustomEvent("sketchizi:cloud-file-moved", { detail: { diagramId: chapter.id, projectId: target.id } }));
    const before = chaptersByProject[project.id] || [];
    await commitChapters(project.id, removeChapter(before, chapter.id), before);
    const sequence = resolveChapterSequence(there, readChapterLayout(target.id));
    await commitChapters(target.id, appendChapter(sequence, { ...chapter, projectId: target.id }), sequence);
    showToast(`Moved "${titleOf(chapter)}" to ${target.name}`);
  }, "Could not move the file.");

  const reorderFile = (project, fromId, toId) => run(async () => {
    const before = chaptersByProject[project.id] || [];
    const next = reorderChapters(before, fromId, toId);
    if (next !== before) await commitChapters(project.id, next, before);
  }, "Could not change the order.");

  const downloadChapter = async (project, chapter) => {
    if (downloadingId) return;
    setDownloadingId(chapter.id); setError("");
    try {
      const { document, name } = await loadFullDocument(chapter, workspaceClient.getDiagram);
      const title = name || chapter.name;
      const payload = buildChapterExport({ project, chapter: { ...chapter, name: title }, document });
      triggerJsonDownload(downloadFilename(title), payload);
      showToast(`Downloaded ${downloadFilename(title)}`);
    } catch (reason) { setError(reason?.message || "Could not download this file."); }
    finally { setDownloadingId(""); }
  };

  const downloadProject = async (project) => {
    const files = chaptersByProject[project.id] || [];
    if (downloadingId || !files.length) return;
    setDownloadingId("project"); setError("");
    try {
      const entries = [];
      for (const [index, chapter] of files.entries()) {
        setExportProgress(`${index + 1}/${files.length}`);
        const { document, name } = await loadFullDocument(chapter, workspaceClient.getDiagram);
        entries.push({ chapter: { ...chapter, name: name || chapter.name }, document });
      }
      const filename = projectBundleFilename(project.name);
      triggerJsonDownload(filename, buildProjectBundle({ project, entries }));
      showToast(`Downloaded ${filename} (${filesLabel(entries.length)})`);
    } catch (reason) { setError(reason?.message || "Could not export this project."); }
    finally { setDownloadingId(""); setExportProgress(""); }
  };

  if (!open) return null;

  const closeMenu = () => setMenu(null);
  const then = (action) => () => { closeMenu(); action(); };
  const dragProps = (project, chapter, reorderable) => ({
    draggable: true,
    className: dropOn === chapter.id ? " is-drop" : dragging?.chapter.id === chapter.id ? " is-dragged" : "",
    onDragStart: (event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", titleOf(chapter)); setMenu(null); setDragging({ project, chapter }); },
    onDragEnd: () => { setDragging(null); setDropOn(""); },
    ...(reorderable && dragging && dragging.chapter.id !== chapter.id ? {
      onDragOver: (event) => { event.preventDefault(); if (dropOn !== chapter.id) setDropOn(chapter.id); },
      onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDropOn(""); },
      onDrop: (event) => { event.preventDefault(); setDropOn(""); setDragging(null); reorderFile(project, dragging.chapter.id, chapter.id); },
    } : {}),
  });
  const renderFile = (project, chapter, { list = false, owner = false, time = chapter.updatedAt, reorderable = false } = {}) => (
    <FileItem
      key={chapter.id} chapter={chapter} owner={owner ? project : null} list={list} dark={isDark} time={time}
      isCurrent={chapter.id === activeChapterId}
      renaming={renamingChapter === chapter.id}
      menuOpen={menu?.chapter?.id === chapter.id}
      drag={dragProps(project, chapter, reorderable)}
      onOpen={() => openChapter(project, chapter)}
      onStartRename={() => startFileRename(chapter)}
      onCommitRename={(value) => commitChapterRename(project, chapter, value)}
      onCancelRename={() => { renamingChapterRef.current = ""; setRenamingChapter(""); }}
      onMenu={(anchor) => toggleMenu("file", anchor, { project, chapter })}
    />
  );
  const renderProject = (project) => {
    const files = chaptersByProject[project.id] || [];
    const count = countFor(project);
    const renaming = renamingProject?.id === project.id && renamingProject.place === "card";
    return (
      <article key={project.id} className="pgw-card" data-project-id={project.id} onClick={renaming ? undefined : () => go(project.id)}>
        <button type="button" className="pgw-thumb" aria-label={`Open project ${project.name}`}>
          <ProjectCover files={sortFiles(files, "edited")} dark={isDark} note={loadErrors[project.id] ? "Files not loaded" : count === 0 ? "No files yet" : ""} />
        </button>
        <div className="pgw-card-foot">
          <div className="pgw-card-text">
            {renaming
              ? <InlineName value={project.name} label="Project name" onCommit={(value) => commitProjectRename(project, value)} onCancel={() => setRenamingProject(null)} />
              : <b className="pgw-name" title={project.name}>{project.name}</b>}
            <small>{loadErrors[project.id] ? <span className="pgw-warn">Files not loaded</span> : count === null ? "Loading…" : filesLabel(count)} · {formatRelativeTime(changedAt(project))}</small>
          </div>
          {!renaming && <button type="button" className={`pgw-icon pgw-more${menu?.kind === "project" && menu.project.id === project.id ? " is-open" : ""}`} aria-haspopup="menu" aria-label={`Options for project ${project.name}`} title="Options" onClick={(event) => { event.stopPropagation(); toggleMenu("project", event.currentTarget, { project, place: "card" }); }}><DotsIcon /></button>}
        </div>
      </article>
    );
  };
  const addTile = (label, onClick) => (
    <article className="pgw-card is-new"><button type="button" className="pgw-thumb" onClick={onClick} disabled={busy}><Glyph name="plus" size={20} />{label}</button></article>
  );
  const openNewFile = (anchor) => {
    if (!projects.length) { setProjectForm(true); return; }
    setNewFileIn(active?.id || defaultProjectId(projects, activeProjectId));
    toggleMenu("new", anchor);
  };
  const retryFailed = async () => { for (const project of failedProjects) await retryProject(project.id); };
  const loadNote = failedProjects.length > 0 && (searching || !active) && (
    <div className="pgw-load-error" role="alert">
      <span>{searching ? "Not searched, because their files could not be loaded: " : "The files of these projects could not be loaded: "}{failedProjects.map((p) => p.name).join(", ")}. They are still stored.</span>
      <button type="button" className="pgw-btn" onClick={retryFailed} disabled={Boolean(retryingId)}>{retryingId ? "Loading…" : "Try again"}</button>
    </div>
  );
  const listHead = <div className="pgw-row is-head" aria-hidden="true"><i /><span>Name</span><span>Type</span><span>Edited</span><span>Size</span><i /></div>;

  let content;
  if (loading) content = <p className="pgw-muted" role="status">Loading your files…</p>;
  else if (!projects.length) {
    content = error ? null : (
      <div className="pgw-empty"><h1>No projects yet</h1><p>A project keeps files that belong together.</p><button type="button" className="pgw-btn is-primary" onClick={() => setProjectForm(true)}><Glyph name="plus" /> New project</button></div>
    );
  } else if (searching) {
    content = (
      <>
        {loadNote}
        {projectHits.length > 0 && <><h2>Projects</h2><div className="pgw-grid">{projectHits.map(renderProject)}</div></>}
        {hits.length > 0 && <><h2>Files</h2><div className="pgw-grid">{hits.map(({ project, chapter }) => renderFile(project, chapter, { owner: true }))}</div></>}
        {!hits.length && !projectHits.length && <p className="pgw-muted" role="status">Nothing found for “{query.trim()}”.</p>}
      </>
    );
  } else if (!active) {
    content = (
      <>
        {loadNote}
        {recent.length > 0 && <><h2>Recent</h2><div className="pgw-grid is-recent" style={{ "--pgw-recent": recentCount }}>{recent.map(({ project, chapter }) => renderFile(project, chapter, { owner: true, time: lastUsedAt(chapter) }))}</div></>}
        <h2>Projects</h2>
        <div className="pgw-grid">{projects.map(renderProject)}{addTile("New project", () => setProjectForm(true))}</div>
      </>
    );
  } else {
    const renaming = renamingProject?.id === active.id && renamingProject.place === "header";
    const addFile = addTile("New file", (event) => openNewFile(event.currentTarget));
    content = (
      <>
        <header className="pgw-header">
          <div>
            {renaming
              ? <InlineName value={active.name} label="Project name" onCommit={(value) => commitProjectRename(active, value)} onCancel={() => setRenamingProject(null)} />
              : <h1 title={active.name} onDoubleClick={() => startProjectRename(active, "header")}>{active.name}</h1>}
            <p>{[active.description, activeLoadError ? "" : countFor(active) === null ? "" : filesLabel(countFor(active)), `edited ${formatRelativeTime(changedAt(active))}`].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" className="pgw-sort" aria-haspopup="menu" aria-label={`Sort files: ${FILE_SORTS.find(([id]) => id === sort)[1]}`} onClick={(event) => toggleMenu("sort", event.currentTarget)}>{FILE_SORTS.find(([id]) => id === sort)[1]} <Glyph name="down" size={15} /></button>
          <div className="pgw-segmented" role="group" aria-label="Layout">
            <button type="button" className={`pgw-icon${view === "grid" ? " is-selected" : ""}`} aria-pressed={view === "grid"} aria-label="Grid" title="Grid" onClick={() => changeView("grid")}><Glyph name="grid" /></button>
            <button type="button" className={`pgw-icon${view === "list" ? " is-selected" : ""}`} aria-pressed={view === "list"} aria-label="List" title="List" onClick={() => changeView("list")}><Glyph name="list" /></button>
          </div>
          <button type="button" className="pgw-icon" aria-haspopup="menu" aria-label="Project options" title="Project options" onClick={(event) => toggleMenu("project", event.currentTarget, { project: active, place: "header" })}><DotsIcon /></button>
        </header>
        {activeLoadError && (
          <div className="pgw-load-error" role="alert">
            <span><b>{activeListed ? "Showing the last list saved on this device." : "The files in this project could not be loaded."}</b> {activeLoadError} Your files are still stored.</span>
            <button type="button" className="pgw-btn" onClick={() => retryProject(active.id)} disabled={Boolean(retryingId)}>{retryingId === active.id ? "Loading…" : "Try again"}</button>
          </div>
        )}
        {!activeListed ? (activeLoadError ? null : <p className="pgw-muted" role="status">Loading this project’s files…</p>)
          : view === "list" && visible.length ? <div className="pgw-list">{listHead}{visible.map((chapter) => renderFile(active, chapter, { list: true, reorderable: sort === "mine" }))}</div>
            : <div className="pgw-grid">{visible.map((chapter) => renderFile(active, chapter, { reorderable: sort === "mine" }))}{addFile}</div>}
      </>
    );
  }

  return createPortal(
    <div className={`pgw-root${isDark ? " is-dark" : ""}`} role="dialog" aria-label={isPostgres ? "Postgres files" : "Saved files"}>
      <div className="pgw-topbar">
        <button type="button" className="pgw-back" onClick={onClose} aria-label="Back to canvas" title="Back to canvas (Esc)"><Glyph name="back" /><span>Canvas</span></button>
        <label className="pgw-search">
          <Glyph name="search" />
          <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search files and projects" aria-label="Search files and projects" title="Press / or Ctrl/Cmd+K" autoComplete="off" spellCheck={false} />
          {query && <button type="button" className="pgw-search-clear" aria-label="Clear search" onClick={() => { setQuery(""); searchRef.current?.focus(); }}>×</button>}
        </label>
        <button type="button" className="pgw-btn is-primary pgw-new" aria-haspopup={projects.length ? "menu" : undefined} disabled={busy || loading} onClick={(event) => openNewFile(event.currentTarget)}><Glyph name="plus" /><span>New file</span></button>
      </div>

      <div
        ref={panelRef}
        className={`pgw-panel${sidebarOpen ? "" : " is-sidebar-hidden"}${resizing ? " is-resizing" : ""}`}
        style={{ "--pgw-sidebar-w": `${sidebarWidth}px` }}
      >
        <nav className="pgw-sidebar" aria-label="Projects">
          <button type="button" className={`pgw-nav${!active && !searching ? " is-selected" : ""}`} aria-current={!active && !searching ? "page" : undefined} onClick={() => go(HOME)}><Glyph name="home" /><span>Home</span></button>
          <div className="pgw-side-head"><span>Projects</span><button type="button" className="pgw-icon" onClick={() => setProjectForm(true)} aria-label="New project" title="New project"><Glyph name="plus" size={15} /></button></div>
          <ul className="pgw-projects">
            {projects.map((project) => {
              const selected = project.id === activeId && !searching;
              const target = dragging && dragging.project.id !== project.id;
              return (
                <li
                  key={project.id} className={`pgw-project-row${dropOn === project.id ? " is-drop" : ""}`}
                  onDragOver={target ? (event) => { event.preventDefault(); if (dropOn !== project.id) setDropOn(project.id); } : undefined}
                  onDragLeave={target ? () => setDropOn("") : undefined}
                  onDrop={target ? (event) => { event.preventDefault(); setDropOn(""); setDragging(null); moveFile(dragging.project, dragging.chapter, project); } : undefined}
                >
                  {renamingProject?.id === project.id && renamingProject.place === "sidebar" ? (
                    <InlineName value={project.name} label="Project name" onCommit={(value) => commitProjectRename(project, value)} onCancel={() => setRenamingProject(null)} />
                  ) : (
                    <>
                      <button type="button" className={`pgw-nav${selected ? " is-selected" : ""}`} aria-current={selected ? "page" : undefined} onClick={() => go(project.id)} title={project.name}>
                        <Glyph name="folder" /><span>{project.name}</span>
                        {loadErrors[project.id] ? <em className="pgw-warn" title={`Files not loaded. ${loadErrors[project.id]}`} aria-label="Files not loaded">!</em> : <em>{countFor(project) ?? "·"}</em>}
                      </button>
                      <button type="button" className={`pgw-icon pgw-more${menu?.place === "sidebar" && menu.project.id === project.id ? " is-open" : ""}`} aria-haspopup="menu" aria-label={`Options for ${project.name}`} title="Options" onClick={(event) => toggleMenu("project", event.currentTarget, { project, place: "sidebar" })}><DotsIcon /></button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="pgw-usage">{isPostgres && <>Postgres{portLabel}<br /></>}{usage}</p>
        </nav>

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
          <button type="button" className="pgw-divider-toggle" onClick={toggleSidebar} aria-label={sidebarOpen ? "Hide projects sidebar" : "Show projects sidebar"} aria-expanded={sidebarOpen} title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}>
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={sidebarOpen ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} /></svg>
          </button>
        </div>

        <main ref={mainRef} className="pgw-main" onScroll={menu ? closeMenu : undefined}>
          <div className="pgw-content">
            {error && <div className="pgw-error" role="alert">{error}<button type="button" aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}
            {content}
          </div>
        </main>
      </div>

      {menu?.kind === "file" && (
        <Menu anchor={menu.anchor} label="File options" onClose={closeMenu}>
          <MenuItem glyph={<Glyph name="rename" />} disabled={busy} onClick={then(() => startFileRename(menu.chapter))}>Rename</MenuItem>
          {projects.length > 1 && <MenuItem glyph={<Glyph name="move" />} disabled={busy} onClick={() => setMenu({ ...menu, kind: "move" })}>Move to project…</MenuItem>}
          <MenuItem glyph={<Glyph name="copy" />} disabled={busy} onClick={then(() => duplicateChapter(menu.project, menu.chapter))}>Duplicate</MenuItem>
          <MenuItem glyph={<Glyph name="download" />} disabled={Boolean(downloadingId)} onClick={then(() => downloadChapter(menu.project, menu.chapter))}>Download</MenuItem>
          <hr />
          <MenuItem glyph={<Glyph name="trash" />} danger disabled={busy} onClick={then(() => setConfirmFile({ project: menu.project, chapter: menu.chapter }))}>Delete</MenuItem>
        </Menu>
      )}
      {menu?.kind === "move" && (
        <Menu anchor={menu.anchor} label="Move to project" onClose={closeMenu}>
          <p className="pgw-menu-title">Move to</p>
          {projects.filter((project) => project.id !== menu.project.id).map((project) => <MenuItem key={project.id} glyph={<Glyph name="folder" />} disabled={busy} onClick={() => moveFile(menu.project, menu.chapter, project)}>{project.name}</MenuItem>)}
        </Menu>
      )}
      {menu?.kind === "project" && (
        <Menu anchor={menu.anchor} label="Project options" onClose={closeMenu}>
          <MenuItem glyph={<Glyph name="rename" />} disabled={busy} onClick={() => startProjectRename(menu.project, menu.place)}>Rename</MenuItem>
          <MenuItem glyph={<Glyph name="download" />} disabled={!chaptersByProject[menu.project.id]?.length || Boolean(downloadingId)} onClick={then(() => downloadProject(menu.project))}>Download project</MenuItem>
          <hr />
          <MenuItem glyph={<Glyph name="trash" />} danger disabled={busy} onClick={then(() => setConfirmProjectId(menu.project.id))}>Delete project</MenuItem>
        </Menu>
      )}
      {menu?.kind === "sort" && (
        <Menu anchor={menu.anchor} label="Sort files" onClose={closeMenu}>
          {FILE_SORTS.map(([id, label]) => <MenuItem key={id} checked={sort === id} onClick={() => changeSort(id)}>{label}</MenuItem>)}
        </Menu>
      )}
      {menu?.kind === "new" && (
        <Menu anchor={menu.anchor} label="New file" onClose={closeMenu}>
          {NEW_FILE_KINDS.map((kind) => <MenuItem key={kind} glyph={<WorkspaceModeIcon mode={kind} />} onClick={then(() => createFile(projects.find((p) => p.id === newFileIn), kind))}>{FILE_KIND_LABELS[kind]}</MenuItem>)}
          {!active && <label className="pgw-menu-field">in<select value={newFileIn} onChange={(event) => setNewFileIn(event.target.value)} aria-label="Project for the new file">{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>}
        </Menu>
      )}

      {projectForm && (
        <Modal title="New project" titleId="pgw-new-title" busy={busy} onClose={() => setProjectForm(false)}>
          <form className="pgw-form" onSubmit={createProject}>
            <input autoFocus maxLength={120} value={slugDraft} onChange={(event) => setSlugDraft(event.target.value)} placeholder="Project name" aria-label="Project name" />
            <input maxLength={240} value={descDraft} onChange={(event) => setDescDraft(event.target.value)} placeholder="Description (optional)" aria-label="Project description" />
            {error && <p className="pgw-warn" role="alert">{error}</p>}
            <div className="pgw-modal-buttons"><button type="button" className="pgw-btn" onClick={() => setProjectForm(false)}>Cancel</button><button type="submit" className="pgw-btn is-primary" disabled={busy || !cleanProjectName(slugDraft)}>Create</button></div>
          </form>
        </Modal>
      )}
      {confirmFile && (
        <Modal title={`Delete “${titleOf(confirmFile.chapter)}”?`} titleId="pgw-delete-file-title" role="alertdialog" busy={busy} onClose={() => setConfirmFile(null)}>
          <p>This permanently deletes the file. It cannot be undone.{confirmFile.chapter.id === activeChapterId ? " You have it open now; it will no longer be able to save here." : ""}</p>
          <div className="pgw-modal-buttons">
            <button type="button" className="pgw-btn" autoFocus onClick={() => setConfirmFile(null)} disabled={busy}>Cancel</button>
            <button type="button" className="pgw-btn is-delete" onClick={() => deleteChapter(confirmFile.project, confirmFile.chapter)} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
          </div>
        </Modal>
      )}
      {confirmProject && (
        <Modal title={`Delete “${confirmProject.name}”?`} titleId="pgw-delete-title" role="alertdialog" busy={busy} onClose={() => setConfirmProjectId("")}>
          <p>{projectDeleteSummary({
            count: loadErrors[confirmProject.id] ? null : countFor(confirmProject) ?? NaN,
            hasOpenChapter: confirmProject.id === activeProjectId,
          })}</p>
          <div className="pgw-modal-buttons">
            <button type="button" className="pgw-btn" autoFocus onClick={() => setConfirmProjectId("")} disabled={busy}>Cancel</button>
            <button type="button" className="pgw-btn is-delete" onClick={() => deleteProject(confirmProject)} disabled={busy}>{busy ? "Deleting…" : "Delete project"}</button>
          </div>
        </Modal>
      )}
      {(toast || downloadingId === "project") && <div className="pgw-toast" role="status" aria-live="polite">{downloadingId === "project" ? `Preparing download ${exportProgress}` : toast}</div>}
    </div>,
    document.body,
  );
}
