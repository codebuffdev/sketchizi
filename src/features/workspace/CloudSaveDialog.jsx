import { useCallback, useEffect, useRef, useState } from "react";
import { workspaceClient } from "./workspaceClient.js";
import { formatBytes } from "./diagramSize.js";
import { getActiveStorageMode } from "../../services/storage/storageAdapter.js";
import { resolveCloudLimitBytes } from "../canvas/imageImport/imageSizePolicy.js";
import { BarIcon } from "../../components/app/barParts.jsx";

const LAST_PROJECT_KEY = "sketchizi:last-cloud-project";
const SEARCH_FROM = 8;
const readLastProject = () => { try { return localStorage.getItem(LAST_PROJECT_KEY) || ""; } catch { return ""; } };
const rememberProject = (id) => { try { localStorage.setItem(LAST_PROJECT_KEY, id); } catch { /* the first project is offered next time */ } };

const WORDS = {
  cloud: { title: "Save to cloud", icon: "cloud", project: "project", unreachable: "Could not load your projects." },
  database: { title: "Save to your database", icon: "database", project: "folder", unreachable: "Could not reach your database." },
};

/** The projects as a small list; the chosen one has a tick. A new one is typed at its end. */
function ProjectMenu({ projects, projectId, word, onPick, onCreate }) {
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(!projects.length);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const menuRef = useRef(null);
  const searchable = projects.length >= SEARCH_FROM;
  const wanted = query.trim().toLowerCase();
  const shown = wanted ? projects.filter((project) => String(project.name).toLowerCase().includes(wanted)) : projects;

  useEffect(() => {
    const menu = menuRef.current;
    menu?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: "nearest" });
    (menu?.querySelector("input") || menu?.querySelector('[aria-checked="true"]') || menu?.querySelector("button"))?.focus({ preventScroll: true });
  }, []);

  const create = async () => {
    if (!newName.trim() || busy) return;
    setBusy(true);
    if (!await onCreate(newName.trim())) setBusy(false);
  };
  const onKeyDown = (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const stops = [...menuRef.current.querySelectorAll("input, [role^=menuitem]")];
    const next = stops.indexOf(document.activeElement) + (event.key === "ArrowDown" ? 1 : -1);
    stops[(next + stops.length) % stops.length]?.focus();
  };
  const onEnter = (run) => (event) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault(); // not the form's Save
    run();
  };

  return (
    <div className="cs-menu" ref={menuRef} onKeyDown={onKeyDown}>
      {searchable && <label className="cs-find"><BarIcon name="search" size={16} /><input type="text" aria-label={`Find a ${word}`} placeholder={`Find a ${word}`} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onEnter(() => { if (wanted && shown[0]) onPick(shown[0].id); })} /></label>}
      <div className="cs-list" role="menu" aria-label={`Choose a ${word}`}>
        {shown.map((project) => (
          <button key={project.id} type="button" role="menuitemradio" aria-checked={project.id === projectId} className="cs-row" title={project.name} onClick={() => onPick(project.id)}>
            <BarIcon name="files" size={17} /><span>{project.name}</span>{project.id === projectId && <BarIcon name="check" size={17} />}
          </button>
        ))}
        {!typing && <button type="button" role="menuitem" className="cs-row is-new" onClick={() => { setNewName(shown.length ? "" : query.trim()); setTyping(true); }}><BarIcon name="plus" size={17} /><span>New {word}</span></button>}
      </div>
      {typing && (
        <div className="cs-row is-typing">
          <BarIcon name="files" size={17} />
          <input type="text" autoFocus aria-label={`New ${word} name`} placeholder={`New ${word}`} maxLength={120} disabled={busy} value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={onEnter(create)} />
          <button type="button" disabled={busy || !newName.trim()} onClick={create}>{busy ? "Creating…" : "Create"}</button>
        </div>
      )}
    </div>
  );
}

/** What to say before saving a drawing over the limit, or nothing. */
function sizeNote(size, maxBytes) {
  if (!size || !maxBytes || size.total <= maxBytes) return "";
  const start = `This drawing has ${formatBytes(size.total)}, and ${formatBytes(maxBytes)} fit.`;
  return size.total - size.pictures < maxBytes ? `${start} Its pictures have to get smaller; you are asked first.` : `${start} Take something out of it first.`;
}

export default function CloudSaveDialog({ initialName, onClose, onSave, isDarkTheme, measure }) {
  const isDatabase = getActiveStorageMode() === "custom_postgres";
  const words = WORDS[isDatabase ? "database" : "cloud"];
  const [projects, setProjects] = useState(null); // null until they are loaded
  const [projectId, setProjectId] = useState("");
  const [maxBytes, setMaxBytes] = useState(0);
  const [size, setSize] = useState(null);
  const [name, setName] = useState(() => (initialName || "Untitled drawing").replace(/\.(excalidraw|sketchizi)$/i, ""));
  const [menuOpen, setMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const nameRef = useRef(null);
  const placeRef = useRef(null);
  const chipRef = useRef(null);
  const project = projects?.find((item) => item.id === projectId);
  const loadFailed = !projects && Boolean(error);

  const closeMenu = useCallback(() => { setMenuOpen(false); chipRef.current?.focus(); }, []);

  useEffect(() => {
    const field = nameRef.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
  }, []);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      if (menuOpen) closeMenu();
      else if (!saving) onClose?.();
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  }, [onClose, saving, menuOpen, closeMenu]);

  useEffect(() => {
    // After the panel is on the screen: a drawing full of pictures takes a moment to measure.
    const timer = setTimeout(() => setSize(measure?.() || null), 60);
    return () => clearTimeout(timer);
  }, [measure]);

  useEffect(() => {
    let active = true;
    workspaceClient.listProjects()
      .then(async (result) => {
        let rows = Array.isArray(result) ? result : result?.projects || [];
        if (active && isDatabase && rows.length === 0) {
          // a new database gets a first folder, so that saving takes one click
          try {
            const created = await workspaceClient.createProject({ name: "My Diagrams", description: "Default Postgres workspace" });
            const first = created?.project || created;
            if (first?.id) rows = [first];
          } catch { /* one can be made by hand */ }
        }
        if (!active) return;
        const last = readLastProject();
        setProjects(rows);
        setProjectId((rows.find((item) => item.id === last) || rows[0])?.id || "");
      })
      .catch((cause) => { if (active) setError(cause.message || words.unreachable); });
    workspaceClient.getLimits()
      .then((limits) => { if (active) setMaxBytes(resolveCloudLimitBytes(limits)); })
      .catch(() => { /* saving checks the limit again */ });
    return () => { active = false; };
  }, [attempt, isDatabase, words]);

  const pick = (id) => { setProjectId(id); setError(""); closeMenu(); };
  const createProject = async (projectName) => {
    setError("");
    try {
      const result = await workspaceClient.createProject({ name: projectName, description: "" });
      const made = result?.project || result;
      if (!made?.id) throw new Error(`The ${words.project} was made, but could not be chosen. Close this and try again.`);
      setProjects((current) => [...(current || []).filter((item) => item.id !== made.id), made]);
      pick(made.id);
      return true;
    } catch (cause) {
      setError(cause.message || `Could not make the ${words.project}.`);
      return false;
    }
  };

  const submit = async (event) => {
    event?.preventDefault();
    if (loadFailed) { setError(""); setAttempt((count) => count + 1); return; }
    if (!project || !name.trim() || saving) return;
    setMenuOpen(false);
    setSaving(true);
    setSaveFailed(false);
    setError("");
    try {
      await onSave({ projectId, name: name.trim() });
      rememberProject(projectId);
    } catch (cause) {
      setError(cause.message || "Could not save this drawing.");
      setSaveFailed(true);
      setSaving(false);
    }
  };

  const onPress = (event) => {
    if (!event.target.closest("input, textarea")) event.preventDefault(); // the focus stays in the panel, and with it Escape
    if (menuOpen && !placeRef.current?.contains(event.target)) closeMenu();
    else if (event.target === event.currentTarget && !saving) onClose();
  };
  const note = error ? "" : sizeNote(size, maxBytes);

  return (
    <div className="cloud-save-dialog-backdrop" data-theme={isDarkTheme ? "dark" : "light"} onMouseDown={onPress}>
      <section className="cloud-save-dialog cs-panel" role="dialog" aria-modal="true" aria-labelledby="cloud-save-dialog-title">
        <form onSubmit={submit}>
          <div className="cs-head">
            <BarIcon name={words.icon} size={20} />
            <h2 id="cloud-save-dialog-title">{words.title}</h2>
            <button type="button" className="cs-close" aria-label="Close" disabled={saving} onClick={onClose}><BarIcon name="close" size={18} /></button>
          </div>
          {/* the hidden copy of the text gives the field its height */}
          <div className="cs-name" data-text={`${name} `}>
            <textarea ref={nameRef} rows={1} aria-label="Name" placeholder="Name" required maxLength={120} disabled={saving} value={name}
              onChange={(event) => setName(event.target.value.replace(/[\r\n]+/g, " "))}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
          </div>
          <div className="cs-place" ref={placeRef}>
            <span>in</span>
            <button ref={chipRef} type="button" className="cs-chip" aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`${words.project === "folder" ? "Folder" : "Project"}: ${project?.name || "none"}`} disabled={!projects || saving} onClick={() => setMenuOpen((open) => !open)}>
              <BarIcon name={projects && !projects.length ? "plus" : "files"} size={16} />
              <span>{project?.name || (projects ? `New ${words.project}` : loadFailed ? `No ${words.project}` : "Loading…")}</span>
              <BarIcon name="down" size={15} />
            </button>
            {menuOpen && <ProjectMenu projects={projects} projectId={projectId} word={words.project} onPick={pick} onCreate={createProject} />}
          </div>
          {error && <p className="cs-note is-error" role="alert">{error}</p>}
          {note && <p className="cs-note" role="status">{note}</p>}
          <div className="cs-foot">
            <span>{size ? formatBytes(size.total) : ""}</span>
            <button type="submit" className="ob-gold" disabled={saving || (!loadFailed && (!project || !name.trim()))}>{saving ? "Saving…" : loadFailed || (error && saveFailed) ? "Try again" : "Save"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
