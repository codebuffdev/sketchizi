import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { createPortal } from "react-dom";
import {
  workspaceClient,
  clearWorkspaceCache,
  isWorkspaceTimeout,
  isWorkspaceUnauthorized,
  readWorkspaceCache,
  writeWorkspaceCache,
} from "../../features/workspace/workspaceClient.js";
import { fetchCurrentUser } from "../../features/auth/authClient.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import { currentName } from "../../features/workspace/tabLabel.js";
import { readDiagramRows } from "../../features/workspace/diagramNames.js";
import { formatBytes, getDiagramBytes, readSizeCache, sumBytes } from "../../features/workspace/diagramSize.js";
import {
  readChapterLayout,
  resolveChapterSequence,
  suggestNextChapterName,
} from "../../features/workspace/chapterSequence.js";
import { defaultProjectId, filesLabel, lastUsedAt, recentFiles } from "../../features/workspace/dashboardModel.js";
import { FILE_KIND_LABELS, NEW_FILE_LABELS, fileKind } from "../../features/workspace/filePreview.js";
import { formatRelativeTime } from "../../features/workspace/workspaceExport.js";
import WorkspaceModeIcon from "../../features/workspace/WorkspaceModeIcon.jsx";

const POPOVER_WIDTH = 760;
const VIEWPORT_GAP = 12;
const EDGE_GAP = 8;

const RECENT = "recent"; // the entry above the projects: the files used last, across all of them
const RECENT_COUNT = 20;
const BROWSER = "browser"; // files saved in this browser, and closed tabs
const CLOUD = "cloud"; // every file of the account, newest first
const PLACES = [RECENT, BROWSER, CLOUD];

const titleOf = (file) => currentName(String(file.name || file.title || "Untitled"));
/** What the file opens as. Lists read from this device have no documents, so the kind is kept beside them. "" = not known yet. */
const kindOf = (file) => fileKind(file.document) || file.kind || "";
const withKinds = (rows) => rows.map((row) => ({ ...row, kind: kindOf(row) }));

/** The icon and colour the file's tab has. */
const KindIcon = ({ kind }) => <WorkspaceModeIcon mode={kind} className={`canvas-tab-icon canvas-tab-icon--${kind}`} />;

const RailIcon = ({ children }) => <svg className="workspace-popover-project-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const FolderIcon = () => <RailIcon><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></RailIcon>;
const BrowserIcon = () => <RailIcon><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 9.5h17" /></RailIcon>;
const CloudIcon = () => <RailIcon><path d="M7 18.5a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6-1A4.5 4.5 0 0 1 17 18.5z" /></RailIcon>;
const NotionIcon = () => <RailIcon><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M9 16V8l6 8V8" /></RailIcon>;
const ClockIcon = () => <RailIcon><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></RailIcon>;

/** The name with the searched part marked. */
function MarkedName({ name, needle }) {
  const at = needle ? name.toLowerCase().indexOf(needle) : -1;
  return at < 0 ? name : <>{name.slice(0, at)}<mark>{name.slice(at, at + needle.length)}</mark>{name.slice(at + needle.length)}</>;
}

const NONE = [];
const readProjectRows = (result) => (Array.isArray(result) ? result : result?.projects || []);

/**
 * Lightweight Projects & Chapters switcher anchored under the header Workspace
 * button. Data is fetched when the popover opens, so nothing is requested at
 * page load. Opening a chapter or the full dashboard is delegated to App.
 */
export default function WorkspaceQuickPopover({
  open,
  anchorRef,
  isDark = false,
  activeProjectId = "",
  activeDiagramId = "",
  onClose,
  onOpenDiagram,
  onCreateChapter,
  onOpenDashboard,
  isAuthenticated,
  authUser = null,
  onOpenSignIn,
  localFiles = NONE,
  onOpenLocal = null,
  onOpenNotion = null,
  onManageBrowserFiles = null,
  onDeleteDraft = null,
  onDeleteAllDrafts = null,
  workspaceProjects = null,
}) {
  // Reactive storage target: `epoch` changes on every switch, so lists reload from the new target and late replies are dropped.
  const { mode: storageMode, epoch: storageEpoch, providerKey } = useStorageTarget();
  const lastEpochRef = useRef(storageEpoch);
  const popoverRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const searchActiveRef = useRef(false);
  const [position, setPosition] = useState({ top: 56, right: 12, width: POPOVER_WIDTH });
  const [projects, setProjects] = useState([]);
  // Selected in the left rail: RECENT or a project.
  const [scope, setScope] = useState(RECENT);
  const [chaptersByProject, setChaptersByProject] = useState({});
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [error, setError] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [newKind, setNewKind] = useState("canvas");
  const [busy, setBusy] = useState(false);
  // "checking" until we know; "authed" / "anon" afterwards.
  const [authState, setAuthState] = useState("checking");
  // True when the last background refresh failed and the list on screen is cached.
  const [stale, setStale] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  searchActiveRef.current = query.length > 0;
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState("");

  // Project whose chapters fill the right pane and that "+ New chapter" targets.
  const recent = scope === RECENT;
  const targetId = PLACES.includes(scope) ? defaultProjectId(projects, activeProjectId) : scope;
  const project = projects.find((candidate) => candidate.id === targetId) || projects[0] || null;
  const knownSignedIn = typeof isAuthenticated === "boolean" ? isAuthenticated : (authUser ? true : undefined);

  // Anchor below the right edge of the button; clamp inside the viewport. When the button sits in the vertical
  // right-side rail, open to the LEFT of the rail, level with the button, so the rest of the rail stays usable.
  const place = useCallback(() => {
    const anchor = anchorRef?.current;
    const rect = anchor?.getBoundingClientRect?.();
    if (!rect) return;
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_GAP);
    const rail = anchor.closest?.(".desktop-app-header-right-rail");
    if (rail) {
      const railLeft = rail.getBoundingClientRect().left;
      const right = Math.max(EDGE_GAP, Math.min(window.innerWidth - railLeft + 8, window.innerWidth - width - EDGE_GAP));
      const top = Math.max(EDGE_GAP, Math.min(rect.top - 6, window.innerHeight - 320));
      setPosition({ top, right, width });
      return;
    }
    // A trigger in the left half of the screen (the button beside the hamburger) opens rightwards from its left edge.
    if (rect.left + rect.width / 2 < window.innerWidth / 2) {
      const left = Math.max(EDGE_GAP, Math.min(rect.left, window.innerWidth - width - EDGE_GAP));
      setPosition({ top: rect.bottom + 14, left: rect.left < 200 ? EDGE_GAP + 4 : left, width });
      return;
    }
    const right = Math.max(EDGE_GAP, Math.min(window.innerWidth - rect.right, window.innerWidth - width - EDGE_GAP));
    setPosition({ top: rect.bottom + 8, right, width });
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, place]);

  // Escape and outside click close it (Escape closes the project selector first).
  useEffect(() => {
    if (!open) return undefined;
    const releaseEscape = closeOnEscape(() => {
      if (searchActiveRef.current) { setQuery(""); return; } // First Esc clears the search; the next one closes.
      onClose?.();
      anchorRef?.current?.focus?.();
    });
    const onPointerDown = (event) => {
      if (popoverRef.current?.contains(event.target) || anchorRef?.current?.contains(event.target)) return;
      onClose?.();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      releaseEscape();
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, onClose, anchorRef]);

  // Forget a selection whose project disappeared.
  const pickProject = useCallback((rows) => {
    setScope((current) => (!current || PLACES.includes(current) || rows.some((row) => row.id === current) ? current : RECENT));
  }, []);

  // Step 1 on open: resolve auth. Props win; otherwise ask the shared, cached
  // auth check. A failed check is not "signed out": try the cloud and let a
  // real 401 decide.
  useEffect(() => {
    if (!open) return undefined;
    if (storageMode === "custom_postgres") { setAuthState("authed"); return undefined; }
    if (knownSignedIn !== undefined) { setAuthState(knownSignedIn ? "authed" : "anon"); return undefined; }
    const controller = new AbortController();
    setAuthState("checking");
    fetchCurrentUser(controller.signal)
      .then(({ authenticated }) => setAuthState(authenticated ? "authed" : "anon"))
      .catch((reason) => { if (reason?.name !== "AbortError") setAuthState("authed"); });
    return () => controller.abort();
  }, [open, knownSignedIn, storageMode, storageEpoch]);

  // A different storage target is now active: drop everything shown for the previous one.
  useEffect(() => {
    if (lastEpochRef.current === storageEpoch) return;
    lastEpochRef.current = storageEpoch;
    setProjects([]); setChaptersByProject({}); setScope(RECENT); setError(""); setStale(false);
  }, [storageEpoch]);

  // Step 2 on open: seed instantly from props / localStorage so the list
  // renders with no wait, then revalidate in the background.
  useEffect(() => {
    if (!open) return;
    const cache = readWorkspaceCache(providerKey);
    const seeded = Array.isArray(workspaceProjects) && workspaceProjects.length ? workspaceProjects : cache.projects;
    const rows = seeded.filter((row) => row?.id);
    setProjects(rows);
    setScope(RECENT);
    setFormOpen(false);
    setProjectFormOpen(false);
    setQuery("");
    setHighlight(0);
    setError("");
    setStale(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, storageEpoch]);

  // Step 3: background revalidation of the project list.
  useEffect(() => {
    if (!open || authState === "checking") return undefined;
    if (authState === "anon") { setLoadingProjects(false); setLoadingChapters(false); return undefined; }
    let cancelled = false;
    const targetKey = providerKey;
    setLoadingProjects(true);
    workspaceClient.listProjects()
      .then((result) => {
        if (cancelled) return;
        const rows = readProjectRows(result).filter((row) => row?.id);
        setProjects(rows);
        pickProject(rows);
        setStale(false);
        setError("");
        writeWorkspaceCache({ projects: rows }, targetKey);
      })
      .catch((reason) => {
        if (cancelled) return;
        if (isWorkspaceUnauthorized(reason)) {
          // Session ended: show the signed-out card, never the raw error, and
          // drop the snapshot so it cannot leak to the next account.
          clearWorkspaceCache();
          setProjects([]); setChaptersByProject({}); setStale(false); setError("");
          setAuthState("anon");
          return;
        }
        // Timeout / offline / server error: keep whatever is on screen.
        setStale(true);
        setError(isWorkspaceTimeout(reason) ? "timeout" : "unavailable");
      })
      .finally(() => { if (!cancelled) setLoadingProjects(false); });
    return () => { cancelled = true; };
  }, [open, authState, retryNonce, pickProject, storageEpoch]);

  // Step 4: chapters for every project (global search and the counts need
  // them), cache first, then one revalidation request per project.
  const projectKey = projects.map((row) => row.id).join("|");
  useEffect(() => {
    if (!open || authState !== "authed" || !projects.length) return undefined;
    let cancelled = false;
    const targetKey = providerKey;
    const cached = readWorkspaceCache(targetKey).chapters;
    const seeded = {};
    let missing = 0;
    for (const row of projects) {
      if (Array.isArray(cached[row.id])) seeded[row.id] = resolveChapterSequence(cached[row.id], readChapterLayout(row.id));
      else missing += 1;
    }
    setChaptersByProject((current) => ({ ...seeded, ...current }));
    setLoadingChapters(missing > 0);
    let pending = projects.length;
    const settle = () => { pending -= 1; if (!cancelled && pending <= 0) setLoadingChapters(false); };
    projects.forEach((row) => {
      workspaceClient.listDiagrams(row.id)
        .then((result) => {
          if (cancelled) return;
          const rows = withKinds(readDiagramRows(result));
          setChaptersByProject((current) => ({ ...current, [row.id]: resolveChapterSequence(rows, readChapterLayout(row.id)) }));
          writeWorkspaceCache({ chapters: { [row.id]: rows } }, targetKey);
          setStale(false);
        })
        .catch((reason) => {
          if (cancelled) return;
          if (isWorkspaceUnauthorized(reason)) { clearWorkspaceCache(); setAuthState("anon"); return; }
          setStale(true);
          setError(isWorkspaceTimeout(reason) ? "timeout" : "unavailable");
        })
        .finally(settle);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectKey, authState, retryNonce, storageEpoch]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Right pane rows: the selected project's chapters, or — while searching —
  // matches across every project (owner shown only then).
  const needle = query.trim().toLowerCase();
  const searching = needle.length > 0;
  const hasNeedle = (chapter) => Number(titleOf(chapter).toLowerCase().includes(needle));
  // In one list: { id, name, kind, about, at, current, open } of a file in this browser, or { chapter, owner } of one in the cloud.
  const cloudRows = scope === BROWSER && !searching ? []
    : !searching && PLACES.includes(scope)
      ? recentFiles(projects, chaptersByProject, recent ? RECENT_COUNT : Infinity).map(({ project: owner, chapter }) => ({ id: chapter.id, chapter, owner, at: lastUsedAt(chapter) }))
      : projects
        .filter((candidate) => searching || candidate.id === project?.id)
        .flatMap((candidate) => (chaptersByProject[candidate.id] || []).map((chapter) => ({ id: chapter.id, chapter, owner: candidate, at: lastUsedAt(chapter) })))
        .filter(({ chapter, owner }) => !searching
          || titleOf(chapter).toLowerCase().includes(needle)
          || String(owner.name || "").toLowerCase().includes(needle));
  const localRows = searching ? localFiles.filter((file) => file.name.toLowerCase().includes(needle)) : recent || scope === BROWSER ? localFiles : NONE;
  const mixed = [...localRows, ...cloudRows];
  const visibleRows = searching
    // Files that carry the word themselves come before those that only stand in a project that does.
    ? mixed.sort((a, b) => (b.chapter ? hasNeedle(b.chapter) : 1) - (a.chapter ? hasNeedle(a.chapter) : 1))
    : recent ? mixed.sort((a, b) => (Number(new Date(b.at || 0)) || 0) - (Number(new Date(a.at || 0)) || 0)).slice(0, RECENT_COUNT) : mixed;
  const visibleKey = visibleRows.map(({ id }) => id).join("|");

  // Start the highlight on the open chapter (else the first row) whenever the list changes. In Recent it starts on the
  // file used before the open one, so that Enter goes back to it.
  useEffect(() => {
    const current = visibleRows.findIndex(({ id }) => id === activeDiagramId);
    if (recent && !searching) setHighlight(Math.max(0, visibleRows.findIndex(({ id }) => id !== activeDiagramId)));
    else setHighlight(!searching && current >= 0 ? current : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey, scope, searching]);

  useEffect(() => {
    listRef.current?.querySelector?.(".is-highlighted")?.scrollIntoView?.({ block: "nearest" });
  }, [highlight, visibleKey]);

  if (!open) return null;

  const openDiagram = async (diagram, owner = project) => {
    if (busy) return;
    if (diagram.id === activeDiagramId) { onClose?.(); return; }
    setBusy(true);
    setOpeningId(diagram.id);
    setError("");
    try {
      await onOpenDiagram?.(owner, diagram);
      onClose?.();
    } catch { setError("open-failed"); } finally { setBusy(false); setOpeningId(""); }
  };

  const openRow = (row) => { if (row.chapter) return openDiagram(row.chapter, row.owner); onClose?.(); return row.open(); };
  const pickScope = (next) => { setScope(next); setQuery(""); setFormOpen(false); inputRef.current?.focus(); };
  const leaveFor = (action) => () => { onClose?.(); action(); };

  const startCreate = () => {
    setNameDraft(suggestNextChapterName(chaptersByProject[project?.id] || []));
    setNewKind("canvas");
    setError("");
    setFormOpen(true);
  };

  const submitCreate = async (event) => {
    event.preventDefault();
    const name = nameDraft.trim();
    if (!name || !project || busy) return;
    setBusy(true);
    setError("");
    try {
      await onCreateChapter?.(project, name, newKind);
      onClose?.();
    } catch (reason) {
      if (isWorkspaceUnauthorized(reason)) { clearWorkspaceCache(); setAuthState("anon"); }
      else setError("create-failed");
    } finally { setBusy(false); }
  };

  const createProject = async (event) => {
    event.preventDefault();
    const name = projectNameDraft.trim();
    if (!name || busy) return;
    setBusy(true);
    const targetKey = providerKey;
    try {
      const created = await workspaceClient.createProject({ name, description: "" });
      const next = [created, ...projects.filter((row) => row.id !== created?.id)].filter((row) => row?.id);
      setProjects(next);
      if (created?.id) setScope(created.id);
      writeWorkspaceCache({ projects: next }, targetKey);
      setProjectFormOpen(false);
      setProjectNameDraft("");
    } catch (reason) {
      if (isWorkspaceUnauthorized(reason)) { clearWorkspaceCache(); setAuthState("anon"); }
      else setError("create-failed");
    } finally { setBusy(false); }
  };

  const signIn = () => {
    onClose?.();
    if (onOpenSignIn) { onOpenSignIn(); return; }
    // AuthenticationControl listens for this and opens the existing sign-in dialog.
    window.dispatchEvent(new CustomEvent("sketchizi:auth-required", {
      detail: {
        message: "Sign in to access Saved Files. Your projects and diagrams are saved to your account.",
        returnTo: window.location.pathname + window.location.search + window.location.hash,
      },
    }));
  };

  const countFor = (candidate) => {
    const loaded = chaptersByProject[candidate.id];
    if (Array.isArray(loaded)) return loaded.length;
    return Number.isFinite(candidate?.diagramCount) ? candidate.diagramCount : null;
  };
  const sizeCache = readSizeCache();
  const totalBytes = sumBytes(Object.values(chaptersByProject).flat().map((chapter) => getDiagramBytes(chapter, sizeCache)));
  const holdsOpenChapter = (candidate) => candidate.id === activeProjectId
    || (chaptersByProject[candidate.id] || []).some((chapter) => chapter.id === activeDiagramId);
  const chapterCount = project ? countFor(project) : null;

  const onFilterKeyDown = (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!visibleRows.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((value) => (value + step + visibleRows.length) % visibleRows.length);
    } else if (event.key === "Enter") {
      const target = visibleRows[highlight];
      if (!target) return;
      event.preventDefault();
      openRow(target);
    }
  };

  const retry = () => { setError(""); setRetryNonce((value) => value + 1); };

  const cloudName = storageMode === "custom_postgres" ? "Your database" : "Sketchizi cloud";
  // What stands in for the cloud's files while there are none to list.
  const cloudState = (() => {
    if (authState === "anon") {
      return (
        <div className="workspace-popover-auth" role="region" aria-label="Sign in required">
          <strong>Sign in to open your files on any device</strong>
          <p>Files saved in this browser stay here and need no account.</p>
          <button type="button" className="workspace-popover-primary" onClick={signIn}>Sign in</button>
        </div>
      );
    }
    if (projects.length) return null;
    if (authState === "checking" || loadingProjects) return <p className="workspace-popover-note">Loading your files…</p>;
    if (stale) {
      return (
        <div className="workspace-popover-banner" role="status">
          <span>{error === "timeout" ? "The cloud took too long to answer" : "The cloud cannot be reached right now"}</span>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      );
    }
    return <p className="workspace-popover-note">No files in the cloud yet. Save one there from “{cloudName}” in the save panel.</p>;
  })();
  const inProject = !PLACES.includes(scope);
  const empty = searching ? "No file has that in its name."
    : loadingChapters && scope !== BROWSER ? "Loading files…"
      : inProject ? "No files in this project yet."
        : scope === CLOUD ? "" : scope === BROWSER ? "Nothing saved in this browser yet. Press Ctrl S in a tab to keep it here." : "Files you save or close show up here.";

  const listId = "workspace-popover-listbox";
  const highlighted = visibleRows[highlight];
  const dialogProps = {
    ref: popoverRef,
    className: `workspace-popover${isDark ? " is-dark" : ""}`,
    role: "dialog",
    "aria-label": "Files: Switch files without leaving the editor",
    style: position.left != null ? { top: position.top, left: position.left, right: "auto", width: position.width } : { top: position.top, right: position.right, width: position.width },
  };
  const searchIcon = <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;

  return createPortal(
    <div {...dialogProps}>
      <div className="workspace-popover-topbar" title="Switch files without leaving the editor">
        <span className="workspace-popover-search-icon">{searchIcon}</span>
        <input
          ref={inputRef}
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={highlighted ? `workspace-popover-row-${highlighted.id}` : undefined}
          aria-label="Search files and projects"
          placeholder="Search your files"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onFilterKeyDown}
        />
        {query && (
          <button type="button" className="workspace-popover-esc" aria-label="Clear search" onClick={() => { setQuery(""); inputRef.current?.focus(); }}>Esc</button>
        )}
        {authState !== "anon" && <button type="button" className="workspace-popover-full" aria-label="Open Dashboard" title="All projects and files" onClick={() => { onClose?.(); onOpenDashboard?.(); }}>Open dashboard</button>}
      </div>

      <div className="workspace-popover-split">
        <aside className="workspace-popover-rail" aria-label="Places">
          {[[RECENT, "Recent", ClockIcon], [BROWSER, "This browser", BrowserIcon], [CLOUD, cloudName, CloudIcon]].map(([id, label, Icon]) => (
            <button key={id} type="button" tabIndex={-1} aria-pressed={!searching && scope === id} className={`workspace-popover-project workspace-popover-recent${!searching && scope === id ? " is-selected" : ""}`} onClick={() => pickScope(id)}>
              <Icon /><span className="workspace-popover-project-name">{label}</span>
            </button>
          ))}
          {authState !== "anon" && <div className="workspace-popover-pane-head">
            <span>Projects</span>
            {stale && projects.length > 0 && <span role="status" title="The cloud cannot be reached: this is the list from last time">Offline <button type="button" className="workspace-popover-link" onClick={retry}>Try again</button></span>}
          </div>}
          {projectFormOpen && (
            <form className="workspace-popover-form" onSubmit={createProject}>
              <input autoFocus maxLength={120} value={projectNameDraft} onChange={(event) => setProjectNameDraft(event.target.value)} aria-label="New project name" placeholder="Project name" />
              <button type="submit" className="workspace-popover-primary" disabled={busy || !projectNameDraft.trim()}>{busy ? "…" : "Add"}</button>
            </form>
          )}
          <ul className="workspace-popover-projects" role="listbox" aria-label="Project list">
            {projects.map((candidate) => {
              const count = countFor(candidate);
              const selected = !searching && candidate.id === scope;
              return (
                <li key={candidate.id} role="option" aria-selected={selected}>
                  <button type="button" tabIndex={-1} title={candidate.name} className={`workspace-popover-project${selected ? " is-selected" : ""}`} onClick={() => pickScope(candidate.id)}>
                    <FolderIcon />
                    <span className="workspace-popover-project-name">{candidate.name}</span>
                    {holdsOpenChapter(candidate) && <span className="workspace-popover-project-dot" title="Holds the open file" />}
                    {count !== null && <span className="workspace-popover-project-count">{count}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {authState !== "anon" && !projectFormOpen && <button type="button" className="workspace-popover-project workspace-popover-recent workspace-popover-add-project" aria-label="Create new project" onClick={() => setProjectFormOpen(true)}>
            <RailIcon><path d="M12 5v14M5 12h14" /></RailIcon><span className="workspace-popover-project-name">New project</span>
          </button>}
        </aside>

        <section className="workspace-popover-pane" aria-label="Files">
          {(searching || inProject) && <div className="workspace-popover-pane-head">
            <span className="workspace-popover-pane-title">{searching ? "Found" : project?.name || "Files"}</span>
            <span className="workspace-popover-pane-count">
              {searching ? `${visibleRows.length} match${visibleRows.length === 1 ? "" : "es"}` : chapterCount !== null ? `${filesLabel(chapterCount)}${totalBytes !== null ? ` · ${formatBytes(totalBytes)}` : ""}` : ""}
            </span>
          </div>}
          {scope === CLOUD && !searching && cloudState}
          <ul ref={listRef} id={listId} role="listbox" className="workspace-popover-chapters" aria-label="Files">
            {!visibleRows.length && empty && <li className="workspace-popover-note">{empty}</li>}
            {visibleRows.map((row, index) => {
              const { id, chapter, owner } = row;
              const current = id === activeDiagramId;
              const kind = chapter ? kindOf(chapter) : row.tabMode;
              const name = chapter ? titleOf(chapter) : row.name;
              const bytes = chapter ? getDiagramBytes(chapter, sizeCache) : null;
              // Where it is when files of several places are listed; and when it was last used.
              const about = current ? "Open now" : openingId === id ? "Opening…"
                : [chapter ? (inProject && !searching ? bytes !== null && formatBytes(bytes) : owner.name) : "", chapter ? row.at && formatRelativeTime(row.at) : row.kind].filter(Boolean).join(" · ");
              return (
                <li key={id} id={`workspace-popover-row-${id}`} role="option" aria-selected={current}>
                  <button
                    type="button"
                    tabIndex={-1}
                    className={`workspace-popover-chapter${current ? " is-current" : ""}${index === highlight ? " is-highlighted" : ""}`}
                    onClick={() => openRow(row)}
                    onMouseMove={() => { if (index !== highlight) setHighlight(index); }}
                    aria-current={current ? "true" : undefined}
                  >
                    <span className="workspace-popover-chapter-icon" title={FILE_KIND_LABELS[kind]}>{kind && <KindIcon kind={kind} />}</span>
                    <span className="workspace-popover-chapter-name" title={name}><MarkedName name={name} needle={needle} /></span>
                    <span className="workspace-popover-chapter-meta" role={openingId === id ? "status" : undefined}>{about}</span>
                  </button>
                  {row.closedId && onDeleteDraft && <button type="button" className="workspace-popover-remove" aria-label={`Delete draft ${name}`} title="Delete this draft for good" onClick={() => onDeleteDraft(row.closedId)}><RailIcon><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5h10L18 7M9 7V4.5h6V7" /></RailIcon></button>}
                </li>
              );
            })}
          </ul>
          {error === "open-failed" && <p className="workspace-popover-note" role="status">Couldn't open that. Please try again.</p>}
          {error === "create-failed" && <p className="workspace-popover-note" role="status">Couldn't create that. Please try again.</p>}
          {formOpen ? (
            <form className="workspace-popover-form workspace-popover-section" onSubmit={submitCreate}>
              <div className="workspace-popover-kinds" role="radiogroup" aria-label="Kind of file">
                {Object.entries(NEW_FILE_LABELS).map(([kind, label]) => (
                  <button key={kind} type="button" role="radio" aria-checked={kind === newKind} aria-label={label} title={label} className={kind === newKind ? "is-selected" : ""} onClick={() => setNewKind(kind)}><KindIcon kind={kind} /></button>
                ))}
                <span>{FILE_KIND_LABELS[newKind]} in {project?.name}</span>
              </div>
              <input autoFocus maxLength={120} value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} aria-label="New file name" placeholder="File name" />
              <button type="submit" className="workspace-popover-primary" disabled={busy || !nameDraft.trim()}>{busy ? "Creating…" : "Create"}</button>
            </form>
          ) : inProject && !searching ? (
            <button type="button" className="workspace-popover-footer" onClick={startCreate} disabled={busy || !project}>
              <span className="workspace-popover-footer-label">+ New file in {project?.name}</span>
            </button>
          ) : scope === BROWSER && !searching && localRows.length > 0 && (
            <div className="workspace-popover-footers">
              {onManageBrowserFiles && localRows.some((row) => !row.closedId) && <button type="button" className="workspace-popover-footer" onClick={leaveFor(onManageBrowserFiles)}><span className="workspace-popover-footer-label">Rename or delete…</span></button>}
              {onDeleteAllDrafts && localRows.some((row) => row.closedId) && <button type="button" className="workspace-popover-footer" onClick={onDeleteAllDrafts}><span className="workspace-popover-footer-label">Delete all local drafts</span></button>}
            </div>
          )}
        </section>
      </div>
      <div className="workspace-popover-from">
        {onOpenLocal && <button type="button" className="workspace-popover-project" onClick={leaveFor(onOpenLocal)}><FolderIcon /><span>Open from this computer</span></button>}
        {onOpenNotion && <button type="button" className="workspace-popover-project" onClick={leaveFor(onOpenNotion)}><NotionIcon /><span>Open a Notion page</span></button>}
      </div>
    </div>,
    document.body,
  );
}
