import { useEffect, useState } from "react";
import { workspaceClient } from "./workspaceClient.js";
import { getActiveStorageMode } from "../../services/storage/storageAdapter.js";

function detectTheme() {
  if (typeof document === "undefined") return "light";
  const root = document.querySelector("[data-theme]") || document.documentElement;
  const attr = root.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return document.documentElement.classList.contains("dark") || document.querySelector(".app.theme-dark") ? "dark" : "light";
}

export default function CloudSaveDialog({ initialName, onClose, onSave, isDarkTheme, isAuthenticated = false, onOpenSignIn, onOpenByodb }) {
  const theme = isDarkTheme === undefined ? detectTheme() : isDarkTheme ? "dark" : "light";
  const storageMode = getActiveStorageMode();
  const [chooseDestination, setChooseDestination] = useState(() => storageMode === "local_browser" && !isAuthenticated);
  const [projects, setProjects] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [name, setName] = useState(() => (initialName || "Untitled drawing").replace(/\.(excalidraw|sketchizi)$/i, ""));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [projectCreating, setProjectCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      if (!saving && !projectCreating) onClose?.();
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  }, [onClose, saving, projectCreating]);

  useEffect(() => {
    if (chooseDestination) return undefined;
    let active = true;
    setLoading(true);
    workspaceClient.listProjects()
      .then((result) => {
        if (!active) return;
        const rows = Array.isArray(result) ? result : result?.projects || [];
        setProjects(rows);
        setProjectId((current) => rows.some((project) => project.id === current) ? current : rows[0]?.id || "");
      })
      .catch((cause) => {
        if (active) setError(cause.message || "Could not load Workspace projects.");
      })
      .finally(() => { if (active) setLoading(false); });
    workspaceClient.getLimits()
      .then((limits) => { if (active) setIsAdmin(Boolean(limits?.admin)); })
      .catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, [chooseDestination]);

  const createProject = async (event) => {
    event.preventDefault();
    const trimmedName = newProjectName.trim();
    if (!trimmedName || projectCreating || saving) return;
    setProjectCreating(true);
    setError("");
    try {
      const result = await workspaceClient.createProject({ name: trimmedName, description: "" });
      const project = result?.project || result;
      if (!project?.id) throw new Error("The project was created, but its ID was not returned. Refresh your projects and try again.");
      setProjects((current) => [...current.filter((item) => item.id !== project.id), project]);
      setProjectId(project.id);
      setNewProjectName("");
      setCreatingProject(false);
    } catch (cause) {
      setError(cause.message || "Could not create project.");
    } finally {
      setProjectCreating(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!projectId || !name.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave({ projectId, name: name.trim() });
    } catch (cause) {
      setError(cause.message || "Could not save this drawing.");
      setSaving(false);
    }
  };

  const isLocalPostgres = storageMode === "custom_postgres";

  return (
    <div className="cloud-save-dialog-backdrop" data-theme={theme} onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="cloud-save-dialog" role="dialog" aria-modal="true" aria-labelledby="cloud-save-dialog-title">
        <div className="cloud-save-dialog-header">
          <div>
            <h2 id="cloud-save-dialog-title">{chooseDestination ? "Choose Storage Destination" : isLocalPostgres ? "Save to Local Postgres (:8090)" : "Save to Cloud Workspace"}</h2>
            <p>{chooseDestination
              ? "Select where to persist your canvases, storyboards, and tasks."
              : isLocalPostgres
                ? "Saving directly to your self-hosted Docker PostgreSQL container—unlimited storage, no login required."
                : isAdmin
                  ? "Save this drawing and its embedded assets to a cloud project. Administrator accounts can save up to 4 MB; oversized images can be optimized before upload."
                  : "Save this drawing and its embedded assets to a cloud project. Standard accounts can save up to 2 MB; oversized images can be optimized before upload."}</p>
          </div>
          <button type="button" className="cloud-save-dialog-close" aria-label="Close dialog" disabled={saving} onClick={onClose}>×</button>
        </div>
        {chooseDestination ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 8 }}>
            <button
              type="button"
              className="cloud-save-create-project"
              style={{ textAlign: "left", padding: 14, cursor: "pointer", display: "flex", flexDirection: "column", gap: 6 }}
              onClick={() => {
                if (onOpenSignIn) { onClose?.(); onOpenSignIn(); }
                else setChooseDestination(false);
              }}
            >
              <strong style={{ fontSize: 13 }}>☁️ Sketchizi Cloud (Neon)</strong>
              <span style={{ fontSize: 12, opacity: 0.78, lineHeight: 1.4 }}>Sign in with GitHub or Google to sync across devices (Free tier limits apply).</span>
            </button>
            <button
              type="button"
              className="cloud-save-create-project"
              style={{ textAlign: "left", padding: 14, cursor: "pointer", display: "flex", flexDirection: "column", gap: 6 }}
              onClick={() => {
                onClose?.();
                onOpenByodb?.();
              }}
            >
              <strong style={{ fontSize: 13 }}>🐘 Developer Mode (Local Postgres)</strong>
              <span style={{ fontSize: 12, opacity: 0.78, lineHeight: 1.4 }}>Connect http://localhost:8090 + Docker volume for unlimited local-first storage (no login required).</span>
            </button>
          </div>
        ) : loading ? <div className="cloud-save-dialog-empty" role="status">Loading your workspace projects…</div> : (
          <form onSubmit={submit}>
            <div className="cloud-save-dialog-fields">
              <label htmlFor="cloud-save-name">Diagram name
                <input id="cloud-save-name" autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. System overview" />
              </label>
              <label htmlFor="cloud-save-project">{isLocalPostgres ? "Postgres project" : "Cloud project"}
                <select id="cloud-save-project" required value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                  <option value="" disabled>{projects.length ? "Select a project" : "No projects yet"}</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
              </label>
              {!creatingProject ? (
                <button type="button" className="cloud-save-create-project-trigger" disabled={saving || projectCreating} onClick={() => { setCreatingProject(true); setError(""); }}>+ Create project</button>
              ) : (
                <div className="cloud-save-create-project">
                  <label htmlFor="cloud-save-new-project">New project name
                    <input id="cloud-save-new-project" autoFocus required maxLength={120} value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="e.g. System Design" />
                  </label>
                  <div className="cloud-save-create-project-actions">
                    <button type="button" disabled={projectCreating} onClick={() => { setCreatingProject(false); setNewProjectName(""); }}>Cancel</button>
                    <button type="button" className="primary" disabled={projectCreating || !newProjectName.trim()} onClick={createProject}>{projectCreating ? "Creating…" : "Create project"}</button>
                  </div>
                </div>
              )}
            </div>
            {error && <p className="cloud-save-dialog-error" role="alert">{error}</p>}
            <div className="cloud-save-dialog-actions">
              <button type="button" disabled={saving || projectCreating} onClick={onClose}>Cancel</button>
              <button type="submit" className="primary" disabled={saving || projectCreating || !projectId || !name.trim()}>{saving ? "Saving…" : isLocalPostgres ? "Save to Postgres" : "Save to Cloud"}</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
