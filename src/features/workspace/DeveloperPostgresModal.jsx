import { useEffect, useState } from "react";
import {
  CustomPostgresAdapter,
  DEFAULT_LOCAL_BACKEND_URL,
  LocalBrowserAdapter,
  getActiveStorageMode,
  getCustomBackendConfig,
  saveCustomBackendConfig,
  setActiveStorageMode,
} from "../../services/storage/storageAdapter.js";
import "./developer-postgres-modal.css";

const DOCKER_COMPOSE_SNIPPET = `services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: sketchizi
      POSTGRES_USER: sketchizi
      POSTGRES_PASSWORD: sketchizi
    ports:
      - "5432:5432"
    volumes:
      - ./sketchizi-pgdata:/var/lib/postgresql/data

  sketchizi-sidecar:
    build: .
    environment:
      SKETCHIZI_MODE: local
      DATABASE_URL: jdbc:postgresql://postgres:5432/sketchizi
      DATABASE_USERNAME: sketchizi
      DATABASE_PASSWORD: sketchizi
      FRONTEND_ORIGIN: https://sketchizi.pages.dev
    ports:
      - "8090:8080"
    depends_on:
      - postgres`;

export default function DeveloperPostgresModal({ isDarkTheme, onClose, onConnected }) {
  const initial = getCustomBackendConfig();
  const activeMode = getActiveStorageMode();
  const [endpoint, setEndpoint] = useState(initial.url || DEFAULT_LOCAL_BACKEND_URL);
  const [showOverride, setShowOverride] = useState(Boolean(initial.dbUri));
  const [dbUri, setDbUri] = useState(initial.dbUri || "");
  const [migrateLocal, setMigrateLocal] = useState(true);
  const [hasLocalData, setHasLocalData] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusLog, setStatusLog] = useState([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([LocalBrowserAdapter.listWorkspaces(), LocalBrowserAdapter.listTasks()])
      .then(([tabs, taskPayload]) => {
        if (!mounted) return;
        const hasTabs = Array.isArray(tabs) && tabs.some((t) => t?.snapshot?.elements?.length > 0);
        const hasTasks = Array.isArray(taskPayload?.tasks) && taskPayload.tasks.length > 0;
        setHasLocalData(hasTabs || hasTasks);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onClose]);

  const copyCompose = async () => {
    try {
      await navigator.clipboard.writeText(DOCKER_COMPOSE_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleSwitchToLocalBrowser = () => {
    setActiveStorageMode("local_browser");
    onConnected?.({ mode: "local_browser" });
    onClose?.();
  };

  const handleTestAndActivate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setStatusLog(["Checking local sidecar & Postgres container health…"]);
    try {
      const health = await CustomPostgresAdapter.healthCheck({ overrideUrl: endpoint, overrideDbUri: dbUri });
      setStatusLog((prev) => [
        ...prev,
        `✓ Connected to PostgreSQL (${health?.postgresVersion || "ready"})`,
        "Initializing schema tables (workspaces, diagrams, tasks)…",
      ]);
      await CustomPostgresAdapter.bootstrap({ overrideUrl: endpoint, overrideDbUri: dbUri });
      setStatusLog((prev) => [...prev, "✓ Schema verified on local volume"]);

      if (migrateLocal && hasLocalData) {
        const localTabs = await LocalBrowserAdapter.listWorkspaces();
        const localTasks = await LocalBrowserAdapter.listTasks();
        setStatusLog((prev) => [...prev, "Migrating existing local workspaces & tasks…"]);
        const projects = await CustomPostgresAdapter.request("/api/workspace/projects", {
          overrideUrl: endpoint,
          overrideDbUri: dbUri,
        });
        const targetProject = (Array.isArray(projects) && projects[0]) || await CustomPostgresAdapter.request("/api/workspace/projects", {
          method: "POST",
          body: { name: "Local Dev Workspace", description: "Migrated from browser storage" },
          overrideUrl: endpoint,
          overrideDbUri: dbUri,
        });
        for (const tab of localTabs || []) {
          if (!tab?.snapshot?.elements?.length) continue;
          await CustomPostgresAdapter.request("/api/workspace/diagrams", {
            method: "POST",
            body: {
              projectId: targetProject.id,
              name: tab.name || "Untitled",
              format: "excalidraw",
              document: tab.snapshot,
            },
            overrideUrl: endpoint,
            overrideDbUri: dbUri,
          });
        }
        if (localTasks?.tasks?.length) {
          await CustomPostgresAdapter.request("/api/byodb/tasks", {
            method: "PUT",
            body: localTasks,
            overrideUrl: endpoint,
            overrideDbUri: dbUri,
          });
        }
        setStatusLog((prev) => [...prev, "✓ Local data migrated to Postgres volume"]);
      }

      saveCustomBackendConfig({ url: endpoint, dbUri });
      setActiveStorageMode("custom_postgres");
      onConnected?.({ mode: "custom_postgres", url: endpoint });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Could not connect to local Postgres sidecar.");
    } finally {
      setBusy(false);
    }
  };

  const isConnected = activeMode === "custom_postgres";

  return (
    <div
      className="byodb-backdrop"
      data-theme={isDarkTheme ? "dark" : "light"}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose?.()}
    >
      <section className="byodb-modal" role="dialog" aria-modal="true" aria-labelledby="byodb-title">
        <div className="byodb-header">
          <div>
            <div className="byodb-eyebrow">
              <span className={`byodb-eyebrow-dot${isConnected ? " is-active" : ""}`} aria-hidden="true" />
              <span>{isConnected ? "Active · Self-Hosted Postgres" : "Developer BYODB Connector"}</span>
            </div>
            <h2 id="byodb-title">Connect Local Postgres Container</h2>
            <p>Route canvases, storyboards, and tasks directly to your Docker PostgreSQL volume via your local Spring Boot sidecar.</p>
          </div>
          <button type="button" className="byodb-close" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleTestAndActivate}>
          <div className="byodb-field">
            <label className="byodb-label" htmlFor="byodb-endpoint">
              <span>Local Sidecar Endpoint</span>
              <small>HTTP bridge to Postgres</small>
            </label>
            <input
              id="byodb-endpoint"
              className="byodb-input"
              required
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="http://localhost:8090"
            />
          </div>

          <button type="button" className="byodb-disclosure" onClick={() => setShowOverride((v) => !v)}>
            <span>{showOverride ? "▾" : "▸"}</span>
            <span>Optional: Pass PostgreSQL URI override</span>
          </button>

          {showOverride && (
            <div className="byodb-field">
              <label className="byodb-label" htmlFor="byodb-uri">
                <span>PostgreSQL Connection URI</span>
              </label>
              <input
                id="byodb-uri"
                className="byodb-input"
                value={dbUri}
                onChange={(e) => setDbUri(e.target.value)}
                placeholder="postgresql://sketchizi:sketchizi@localhost:5432/sketchizi"
              />
            </div>
          )}

          <div className="byodb-terminal">
            <div className="byodb-terminal-bar">
              <div className="byodb-terminal-title">
                <span>docker-compose.yml</span>
                <span className="byodb-terminal-tag">Postgres 16 + Volume</span>
              </div>
              <button type="button" className="byodb-copy-btn" onClick={copyCompose}>
                {copied ? "✓ Copied" : "Copy YAML"}
              </button>
            </div>
            <pre className="byodb-terminal-pre">{DOCKER_COMPOSE_SNIPPET}</pre>
          </div>

          {hasLocalData && (
            <label className="byodb-checkbox-row">
              <input type="checkbox" checked={migrateLocal} onChange={(e) => setMigrateLocal(e.target.checked)} />
              <span>Migrate existing local workspaces &amp; tasks to this Postgres container</span>
            </label>
          )}

          {statusLog.length > 0 && (
            <div className="byodb-log">
              {statusLog.map((line, i) => <div key={i}>{line}</div>)}
            </div>
          )}

          {error && <p className="byodb-error" role="alert">{error}</p>}

          <div className="byodb-footer">
            {isConnected && (
              <button type="button" className="byodb-btn" disabled={busy} onClick={handleSwitchToLocalBrowser}>
                Use Browser Storage
              </button>
            )}
            <div className="byodb-footer-right">
              <button type="button" className="byodb-btn" disabled={busy} onClick={onClose}>Cancel</button>
              <button type="submit" className="byodb-btn byodb-btn-primary" disabled={busy || !endpoint.trim()}>
                {busy ? "Connecting…" : "Test Connection & Activate"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
