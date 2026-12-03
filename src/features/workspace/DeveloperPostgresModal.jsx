import { useEffect, useState } from "react";
import {
  CustomPostgresAdapter,
  LocalBrowserAdapter,
  getCustomBackendConfig,
  saveCustomBackendConfig,
} from "../../services/storage/storageAdapter.js";
import { STORAGE_MODES, getTargetHealth, hasCustomBackendConfig, switchStorageTarget } from "../../services/storage/storageTargets.js";
import { checkStorageTargetHealth } from "../../services/storage/storageHealth.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import { describeTargetStatus } from "./storageTargetStatus.js";
import "./developer-postgres-modal.css";

export const DEFAULT_SIDECAR_URL = "http://localhost:8090";

const POSTGRES_LOCAL_SNIPPET = `# Recommended: local sidecar + Postgres (no tunnel needed)
# 1. In the sketchizi-backend repo folder (it contains docker-compose.yml):
cp .env.local.example .env      # then set GROQ_API_KEY (required) and optionally the DB password
docker compose up -d --build    # Postgres 16 + sidecar, data in ./sketchizi-pgdata
curl http://localhost:8090/actuator/health

# 2. Use the local sidecar below with:  http://localhost:8090
#    Postgres is never published to the network. If you need another
#    device, tunnel port 8090 only. NEVER tunnel Postgres (5432).`;

/** Returns an error message for obviously unusable URIs, or "" when the URI looks fine. */
export function validateByodbUri(uri, usingSidecar) {
  const value = String(uri || "").trim();
  if (!value) return "";
  if (/^jdbc:/i.test(value)) return "Use a postgresql:// URI, not a jdbc: URL.";
  if (!/^postgres(ql)?:\/\//i.test(value)) return "The URI must start with postgresql://";
  if (/\s/.test(value)) return "The URI contains a space. Percent-encode special characters in the password (space → %20, @ → %40, # → %23).";
  let parsed;
  try {
    parsed = new URL(value.replace(/^postgres:\/\//i, "postgresql://"));
  } catch {
    return "That URI is not valid. Percent-encode special characters in the password (@ → %40, # → %23, / → %2F).";
  }
  if (!parsed.hostname) return "The URI is missing a host name.";
  const host = parsed.hostname.toLowerCase();
  const privateHost = host === "localhost" || host === "::1" || host === "[::1]" || /^127\./.test(host)
    || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host);
  if (privateHost && !usingSidecar) {
    return "The hosted backend cannot reach localhost or private addresses. Use the local sidecar (http://localhost:8090) or a public tunnel/host.";
  }
  if (!privateHost && !usingSidecar && /(sketchizi:sketchizi@|:postgres@|:password@)/i.test(value)) {
    return "This looks like a default password on a public address. Set a strong password before exposing Postgres.";
  }
  return "";
}

export default function DeveloperPostgresModal({ isDarkTheme, onClose, onConnected }) {
  const initial = getCustomBackendConfig();
  const { mode: activeMode } = useStorageTarget();
  const customConfigured = hasCustomBackendConfig();
  const [selectedTarget, setSelectedTarget] = useState(activeMode);
  const [dbUri, setDbUri] = useState(initial.dbUri || "");
  const [showSidecarOverride, setShowSidecarOverride] = useState(Boolean(initial.url) || !initial.dbUri);
  const [endpoint, setEndpoint] = useState(initial.url || DEFAULT_SIDECAR_URL);
  // Migration is explicit: it is OFF unless the person ticks it. Switching storage never copies or moves data.
  const [migrateLocal, setMigrateLocal] = useState(false);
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
    // Read-only probe so the Custom Postgres card can show whether a saved connection is reachable.
    if (customConfigured) checkStorageTargetHealth(STORAGE_MODES.CUSTOM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(POSTGRES_LOCAL_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleApplyTarget = async (e) => {
    e.preventDefault();
    setError("");

    if (selectedTarget === "local_browser" || selectedTarget === "neon_cloud") {
      // Let writes already in flight finish against the target they were started for, then switch. No data moves.
      setBusy(true);
      try { await switchStorageTarget(selectedTarget); } finally { setBusy(false); }
      onConnected?.({ mode: selectedTarget });
      onClose?.();
      return;
    }

    const cleanDbUri = dbUri.trim();
    const cleanEndpoint = showSidecarOverride ? endpoint.trim() : "";
    if (!cleanDbUri && !cleanEndpoint) {
      setError("Enter your PostgreSQL Connection URI (e.g. postgresql://sketchizi:sketchizi@host:port/sketchizi).");
      return;
    }

    const uriProblem = validateByodbUri(cleanDbUri, Boolean(cleanEndpoint));
    if (uriProblem) { setError(uriProblem); return; }

    setBusy(true);
    setStatusLog([
      cleanEndpoint
        ? `Connecting via sidecar (${cleanEndpoint})…`
        : "Routing via hosted backend BYODB router to your Postgres container…",
    ]);
    try {
      const health = await CustomPostgresAdapter.healthCheck({
        overrideUrl: cleanEndpoint,
        overrideDbUri: cleanDbUri,
      });
      setStatusLog((prev) => [
        ...prev,
        `✓ Connected to PostgreSQL ${health?.postgresVersion || ""}${health?.latencyMs != null ? ` · ${health.latencyMs} ms` : ""}`.trim(),
        "Bootstrapping schema tables (projects, diagrams, files, tasks)…",
      ]);
      // Only create missing tables; a schema that is already current is left completely untouched.
      if (health?.schemaCurrent !== true) {
        await CustomPostgresAdapter.bootstrap({
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
        });
      }
      setStatusLog((prev) => [...prev, "✓ Schema verified on your Postgres container"]);

      if (migrateLocal && hasLocalData) {
        const localTabs = await LocalBrowserAdapter.listWorkspaces();
        const localTasks = await LocalBrowserAdapter.listTasks();
        setStatusLog((prev) => [...prev, "Copying from This Device (IndexedDB) → Custom Postgres. Nothing is removed from This Device…"]);
        const projects = await CustomPostgresAdapter.request("/api/workspace/projects", {
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
        });
        const targetProject = (Array.isArray(projects) && projects[0]) || await CustomPostgresAdapter.request("/api/workspace/projects", {
          method: "POST",
          body: { name: "Custom Postgres Workspace", description: "Migrated from browser storage" },
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
        });
        let migrated = 0;
        let skipped = 0;
        for (const tab of localTabs || []) {
          if (!tab?.snapshot?.elements?.length) { skipped += 1; continue; }
          try {
            await CustomPostgresAdapter.request("/api/workspace/diagrams", {
              method: "POST",
              body: {
                projectId: targetProject.id,
                name: tab.name || "Untitled",
                format: "excalidraw",
                document: tab.snapshot,
              },
              overrideUrl: cleanEndpoint,
              overrideDbUri: cleanDbUri,
            });
            migrated += 1;
          } catch (tabError) {
            skipped += 1;
            setStatusLog((prev) => [...prev, `! Could not migrate "${tab.name || "Untitled"}": ${tabError?.message || "unknown error"}`]);
          }
        }
        setStatusLog((prev) => [...prev, `✓ ${migrated} workspace tab${migrated === 1 ? "" : "s"} migrated${skipped ? ` (${skipped} empty or skipped)` : ""}`]);
        if (localTasks?.tasks?.length) {
          await CustomPostgresAdapter.request("/api/byodb/tasks", {
            method: "PUT",
            body: localTasks,
            overrideUrl: cleanEndpoint,
            overrideDbUri: cleanDbUri,
          });
        }
        setStatusLog((prev) => [...prev, "✓ Local data migrated to your Postgres container"]);
      }

      saveCustomBackendConfig({ url: cleanEndpoint, dbUri: cleanDbUri });
      await switchStorageTarget("custom_postgres");
      onConnected?.({ mode: "custom_postgres", url: cleanEndpoint, dbUri: cleanDbUri });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Could not connect to your PostgreSQL container.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="byodb-backdrop"
      data-theme={isDarkTheme ? "dark" : "light"}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose?.()}
    >
      <section className="byodb-modal" role="dialog" aria-modal="true" aria-labelledby="byodb-title">
        <div className="byodb-header">
          <div>
            <div className="byodb-eyebrow">PRIMARY STORAGE TARGET</div>
            <h2 id="byodb-title">Where should sketchizi save your work?</h2>
          </div>
          <button type="button" className="byodb-close" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleApplyTarget}>
          <div className="byodb-targets" role="radiogroup" aria-label="Primary storage target">
            {/* Option 1: This Device */}
            <button
              type="button"
              role="radio"
              aria-checked={selectedTarget === "local_browser"}
              className={`byodb-target-card${selectedTarget === "local_browser" ? " is-selected" : ""}`}
              onClick={() => { setSelectedTarget("local_browser"); setError(""); }}
            >
              <div className="byodb-target-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="12" rx="2" />
                  <path d="M2 20h20" />
                </svg>
              </div>
              <div className="byodb-target-body">
                <div className="byodb-target-title-row">
                  <span className="byodb-target-title">This Device</span>
                  <span className="byodb-target-badge">IndexedDB</span>
                  {(() => { const st = describeTargetStatus("local_browser", activeMode, getTargetHealth("local_browser"), customConfigured); return <span className={`byodb-target-status is-${st.tone}`}>{st.label}</span>; })()}
                </div>
                <p className="byodb-target-desc">Saved locally in this browser. Zero login, instant offline drafting.</p>
              </div>
              <span className="byodb-radio" aria-hidden="true">
                {selectedTarget === "local_browser" && <span className="byodb-radio-dot" />}
              </span>
            </button>

            {/* Option 2: Cloud */}
            <button
              type="button"
              role="radio"
              aria-checked={selectedTarget === "neon_cloud"}
              className={`byodb-target-card${selectedTarget === "neon_cloud" ? " is-selected" : ""}`}
              onClick={() => { setSelectedTarget("neon_cloud"); setError(""); }}
            >
              <div className="byodb-target-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
                </svg>
              </div>
              <div className="byodb-target-body">
                <div className="byodb-target-title-row">
                  <span className="byodb-target-title">Cloud</span>
                  <span className="byodb-target-badge">Neon · Free / Pro</span>
                  {(() => { const st = describeTargetStatus("neon_cloud", activeMode, getTargetHealth("neon_cloud"), customConfigured); return <span className={`byodb-target-status is-${st.tone}`}>{st.label}</span>; })()}
                </div>
                <p className="byodb-target-desc">Synced across devices via Google or GitHub login with cloud quotas.</p>
              </div>
              <span className="byodb-radio" aria-hidden="true">
                {selectedTarget === "neon_cloud" && <span className="byodb-radio-dot" />}
              </span>
            </button>

            {/* Option 3: Custom Postgres (BYODB) */}
            <button
              type="button"
              role="radio"
              aria-checked={selectedTarget === "custom_postgres"}
              className={`byodb-target-card${selectedTarget === "custom_postgres" ? " is-selected" : ""}`}
              onClick={() => { setSelectedTarget("custom_postgres"); setError(""); }}
            >
              <div className="byodb-target-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
                  <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
                </svg>
              </div>
              <div className="byodb-target-body">
                <div className="byodb-target-title-row">
                  <span className="byodb-target-title">Custom Postgres</span>
                  <span className="byodb-target-badge is-green">BYODB · ∞</span>
                  {(() => { const st = describeTargetStatus("custom_postgres", activeMode, getTargetHealth("custom_postgres"), customConfigured); return <span className={`byodb-target-status is-${st.tone}`}>{st.label}</span>; })()}
                </div>
                <p className="byodb-target-desc">Use the local Docker sidecar (no tunnel) or any external Postgres URI.</p>
              </div>
              <span className="byodb-radio" aria-hidden="true">
                {selectedTarget === "custom_postgres" && <span className="byodb-radio-dot" />}
              </span>
            </button>
          </div>

          <p className="byodb-switch-note">
            Switching only changes where Sketchizi saves from now on. It never copies, moves or deletes data:
            each target keeps its own workspaces, and you can switch back at any time. Tasks stay on this device in every mode.
          </p>

          {selectedTarget === "custom_postgres" && (
            <div className="byodb-pg-panel">
              <div className="byodb-field">
                <label className="byodb-label" htmlFor="byodb-uri">
                  <span>PostgreSQL Connection URI</span>
                  <small>Only needed with the hosted backend; not used with the local sidecar</small>
                </label>
                <input
                  id="byodb-uri"
                  className="byodb-input"
                  value={dbUri}
                  onChange={(e) => setDbUri(e.target.value)}
                  placeholder="postgresql://user:password@db.example.com:5432/sketchizi?sslmode=require"
                />
              </div>

              <button type="button" className="byodb-disclosure" onClick={() => setShowSidecarOverride((v) => !v)}>
                <span>{showSidecarOverride ? "▾" : "▸"}</span>
                <span>Recommended: use the local sidecar (no tunnel needed)</span>
              </button>

              {showSidecarOverride && (
                <div className="byodb-field">
                  <input
                    id="byodb-endpoint"
                    className="byodb-input"
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder={DEFAULT_SIDECAR_URL}
                  />
                </div>
              )}

              <div className="byodb-terminal">
                <div className="byodb-terminal-bar">
                  <span>Start Postgres + local sidecar</span>
                  <button type="button" className="byodb-copy-btn" onClick={copySnippet}>
                    {copied ? "✓ Copied" : "Copy Commands"}
                  </button>
                </div>
                <pre className="byodb-terminal-pre">{POSTGRES_LOCAL_SNIPPET}</pre>
              </div>

              {hasLocalData && (
                <label className="byodb-checkbox-row">
                  <input type="checkbox" checked={migrateLocal} onChange={(e) => setMigrateLocal(e.target.checked)} />
                  <span>
                    Migrate existing local workspaces &amp; tasks to this Postgres container
                    <small className="byodb-migrate-hint">Optional copy: This Device (IndexedDB) → Custom Postgres. Off by default; nothing is deleted from This Device.</small>
                  </span>
                </label>
              )}
            </div>
          )}

          {statusLog.length > 0 && (
            <div className="byodb-log">
              {statusLog.map((line, i) => <div key={i}>{line}</div>)}
            </div>
          )}

          {error && <p className="byodb-error" role="alert">{error}</p>}

          <div className="byodb-footer">
            <button type="button" className="byodb-btn" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" className="byodb-btn byodb-btn-primary" disabled={busy || (selectedTarget === "custom_postgres" && !dbUri.trim() && !endpoint.trim())}>
              {busy
                ? "Connecting…"
                : selectedTarget === "custom_postgres"
                  ? "Test Connection & Activate"
                  : selectedTarget === "neon_cloud"
                    ? "Use Cloud Storage"
                    : "Use This Device"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
