import { useEffect, useState } from "react";
import {
  CustomPostgresAdapter,
  LocalBrowserAdapter,
  getCustomBackendConfig,
  saveCustomBackendConfig,
} from "../../services/storage/storageAdapter.js";
import { STORAGE_MODES, switchStorageTarget } from "../../services/storage/storageTargets.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import "./developer-postgres-modal.css";

export const DEFAULT_SIDECAR_URL = "http://localhost:8090";

const POSTGRES_LOCAL_SNIPPET = `# Local sidecar + Postgres (no tunnel needed)
# 1. In the sketchizi-backend folder (contains docker-compose.yml):
cp .env.local.example .env      # configure required env vars & optional DB password
docker compose up -d --build    # Postgres + sidecar container
curl http://localhost:8090/actuator/health

# 2. Local sidecar URL: http://localhost:8090`;

/** Returns an error message for unusable URIs, or "" when the URI looks valid. */
export function validateByodbUri(uri, usingSidecar) {
  const value = String(uri || "").trim();
  if (!value) return "Enter a PostgreSQL connection URI (postgresql://...).";
  if (/^jdbc:/i.test(value)) return "Use a postgresql:// URI rather than a jdbc: URL.";
  if (!/^postgres(ql)?:\/\//i.test(value)) return "The URI must start with postgresql://";
  if (/\s/.test(value)) return "The URI contains whitespace. Percent-encode special password characters (e.g., @ -> %40, # -> %23, space -> %20).";
  let parsed;
  try {
    parsed = new URL(value.replace(/^postgres:\/\//i, "postgresql://"));
  } catch {
    return "Could not parse the PostgreSQL URI. Check host, port, database name, and percent-encoded password characters.";
  }
  if (!parsed.hostname) return "The PostgreSQL URI is missing a host name.";
  const host = parsed.hostname.toLowerCase();
  const privateHost = host === "localhost" || host === "::1" || host === "[::1]" || /^127\./.test(host)
    || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host);
  if (privateHost && !usingSidecar) {
    return "Hosted backend routing cannot reach localhost or private LAN addresses directly. Use the Local Sidecar mode (e.g., http://localhost:8090) or a reachable public host.";
  }
  return "";
}

function buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri }) {
  const raw = String(err?.message || "");
  if (isSidecar) {
    return [
      raw || `Could not reach the local sidecar at ${cleanEndpoint || DEFAULT_SIDECAR_URL}.`,
      "Hint: Confirm the sidecar container is running (`docker compose up -d --build`) and responds on `/actuator/health` or `/api/health/db`.",
    ];
  }
  return [
    raw || "Could not verify connection to the external PostgreSQL target.",
    cleanDbUri
      ? "Hint: Verify host/port reachability, TLS/SSL parameters (such as `?sslmode=require`), and percent-encoding for special characters in credentials."
      : "Hint: Provide a valid `postgresql://` connection URI.",
  ];
}

export default function DeveloperPostgresModal({ isDarkTheme, onClose, onConnected }) {
  const initial = getCustomBackendConfig();
  const { mode: activeMode } = useStorageTarget();
  const isDevCustomActive = activeMode === STORAGE_MODES.CUSTOM;

  const [connMode, setConnMode] = useState(() => (initial.dbUri && !initial.url ? "uri" : "sidecar"));
  const [endpoint, setEndpoint] = useState(initial.url || DEFAULT_SIDECAR_URL);
  const [dbUri, setDbUri] = useState(initial.dbUri || "");
  const [migrateLocal, setMigrateLocal] = useState(false);
  const [hasLocalData, setHasLocalData] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedSignature, setVerifiedSignature] = useState("");
  const [verifiedHealth, setVerifiedHealth] = useState(null);
  const [statusLog, setStatusLog] = useState([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const isSidecar = connMode === "sidecar";
  const cleanEndpoint = isSidecar ? endpoint.trim().replace(/\/+$/, "") : "";
  const cleanDbUri = !isSidecar ? dbUri.trim() : "";
  const currentSignature = `${connMode}|${cleanEndpoint}|${cleanDbUri}`;
  const isVerified = Boolean(verifiedSignature) && verifiedSignature === currentSignature;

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
      if (e.key === "Escape" && !busy && !verifying) {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, verifying, onClose]);

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(POSTGRES_LOCAL_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleVerifyConnection = async () => {
    setError("");
    setVerifiedSignature("");
    setVerifiedHealth(null);

    if (isSidecar) {
      if (!cleanEndpoint) {
        setError("Enter a local sidecar URL (e.g., http://localhost:8090) before verifying.");
        return;
      }
      try {
        new URL(cleanEndpoint);
      } catch {
        setError("Enter a valid sidecar URL (for example, http://localhost:8090).");
        return;
      }
    } else {
      const uriProblem = validateByodbUri(cleanDbUri, false);
      if (uriProblem) {
        setError(uriProblem);
        return;
      }
    }

    setVerifying(true);
    setStatusLog([
      isSidecar
        ? `Probing local sidecar at ${cleanEndpoint}…`
        : "Verifying PostgreSQL connection via BYODB router…",
    ]);

    try {
      const health = await CustomPostgresAdapter.healthCheck({
        overrideUrl: cleanEndpoint,
        overrideDbUri: cleanDbUri,
      });
      setVerifiedHealth(health || { ok: true });
      setVerifiedSignature(currentSignature);
      setStatusLog((prev) => [
        ...prev,
        `✓ Connection verified${health?.postgresVersion ? ` (PostgreSQL ${health.postgresVersion})` : ""}${health?.latencyMs != null ? ` · ${health.latencyMs} ms` : ""}`.trim(),
        health?.schemaCurrent === true
          ? "✓ Schema is already up to date"
          : "Ready to bootstrap missing schema tables on entry",
      ]);
    } catch (err) {
      const hints = buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri });
      setError(hints.join(" "));
      setStatusLog((prev) => [...prev, "✕ Connection verification failed"]);
    } finally {
      setVerifying(false);
    }
  };

  const handleSwitchStandardTarget = async (targetMode) => {
    if (busy || verifying) return;
    setError("");
    setBusy(true);
    try {
      await switchStorageTarget(targetMode);
      onConnected?.({ mode: targetMode });
      onClose?.();
    } catch (err) {
      setError(err?.message || "Could not switch storage target.");
    } finally {
      setBusy(false);
    }
  };

  const handleEnterDeveloperMode = async (e) => {
    e.preventDefault();
    if (!isVerified) {
      setError("Verify the connection first before entering Developer Mode (Custom DB).");
      return;
    }

    setError("");
    setBusy(true);
    try {
      if (verifiedHealth?.schemaCurrent !== true) {
        setStatusLog((prev) => [...prev, "Ensuring schema tables exist (projects, diagrams, files, tasks)…"]);
        await CustomPostgresAdapter.bootstrap({
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
        });
        setStatusLog((prev) => [...prev, "✓ Schema verified"]);
      }

      if (migrateLocal && hasLocalData) {
        const localTabs = await LocalBrowserAdapter.listWorkspaces();
        const localTasks = await LocalBrowserAdapter.listTasks();
        setStatusLog((prev) => [...prev, "Copying selected local items → Custom Postgres (This Device data remains untouched)…"]);
        const projects = await CustomPostgresAdapter.request("/api/workspace/projects", {
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
        });
        const targetProject = (Array.isArray(projects) && projects[0]) || await CustomPostgresAdapter.request("/api/workspace/projects", {
          method: "POST",
          body: { name: "Developer Postgres Workspace", description: "Copied from This Device" },
          overrideUrl: cleanEndpoint,
          overrideDbUri: cleanDbUri,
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
            overrideUrl: cleanEndpoint,
            overrideDbUri: cleanDbUri,
          });
        }
        if (localTasks?.tasks?.length) {
          await CustomPostgresAdapter.request("/api/byodb/tasks", {
            method: "PUT",
            body: localTasks,
            overrideUrl: cleanEndpoint,
            overrideDbUri: cleanDbUri,
          });
        }
        setStatusLog((prev) => [...prev, "✓ Optional copy to Custom Postgres complete"]);
      }

      saveCustomBackendConfig({ url: cleanEndpoint, dbUri: cleanDbUri });
      await switchStorageTarget(STORAGE_MODES.CUSTOM);
      onConnected?.({ mode: STORAGE_MODES.CUSTOM, url: cleanEndpoint, dbUri: cleanDbUri });
      onClose?.();
    } catch (err) {
      const hints = buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri });
      setError(hints.join(" "));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="byodb-backdrop"
      data-theme={isDarkTheme ? "dark" : "light"}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && !verifying && onClose?.()}
    >
      <section className="byodb-modal" role="dialog" aria-modal="true" aria-labelledby="byodb-title">
        <div className="byodb-header">
          <div>
            <div className="byodb-eyebrow">DEVELOPER MODE · CUSTOM POSTGRES</div>
            <h2 id="byodb-title">Developer Mode (Custom DB) Wizard</h2>
          </div>
          <button
            type="button"
            className="byodb-close"
            aria-label="Close dialog"
            disabled={busy || verifying}
            onClick={onClose}
          >×</button>
        </div>

        <div className="byodb-pg-panel" style={{ marginBottom: 12 }}>
          <div className="byodb-target-title-row">
            <span className="byodb-target-title">How Developer Mode &amp; Isolation Work</span>
            <span className="byodb-target-badge is-green">Isolated Target</span>
          </div>
          <p className="byodb-target-desc" style={{ marginTop: 4 }}>
            Standard mode stays <strong>This Device (IndexedDB) + Cloud (Neon)</strong> by default. Developer Mode routes
            active workspace persistence to your Custom Postgres target with a distinct provider key and separate cache.
            Existing Cloud and IndexedDB data is preserved without silent migration or deletion, and you can switch back anytime.
          </p>
        </div>

        {isDevCustomActive && (
          <div className="byodb-pg-panel" style={{ marginBottom: 12 }}>
            <div className="byodb-target-title-row">
              <span className="byodb-target-title">Developer Mode is Currently Active</span>
              <span className="byodb-target-status is-active">Custom Postgres</span>
            </div>
            <p className="byodb-target-desc" style={{ marginTop: 4, marginBottom: 10 }}>
              Active target: <strong>{initial.url ? `Local Sidecar (${initial.url})` : "External PostgreSQL URI"}</strong>.
              Switch back to return to standard storage without modifying any data.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="byodb-btn"
                disabled={busy || verifying}
                onClick={() => handleSwitchStandardTarget(STORAGE_MODES.LOCAL)}
              >
                Switch to This Device (IndexedDB)
              </button>
              <button
                type="button"
                className="byodb-btn"
                disabled={busy || verifying}
                onClick={() => handleSwitchStandardTarget(STORAGE_MODES.CLOUD)}
              >
                Switch to Cloud (Neon)
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleEnterDeveloperMode}>
          <div className="byodb-pg-panel">
            <div className="byodb-field">
              <label className="byodb-label">
                <span>Connection Source</span>
                <small>{isVerified ? "Verified for current settings" : "Verification required before entering"}</small>
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={`byodb-btn${isSidecar ? " byodb-btn-primary" : ""}`}
                  disabled={busy || verifying}
                  onClick={() => { setConnMode("sidecar"); setError(""); }}
                >
                  Local Sidecar
                </button>
                <button
                  type="button"
                  className={`byodb-btn${!isSidecar ? " byodb-btn-primary" : ""}`}
                  disabled={busy || verifying}
                  onClick={() => { setConnMode("uri"); setError(""); }}
                >
                  External PostgreSQL URI
                </button>
              </div>
            </div>

            {isSidecar ? (
              <>
                <div className="byodb-field">
                  <label className="byodb-label" htmlFor="byodb-endpoint">
                    <span>Local Sidecar URL</span>
                    <small>Default: {DEFAULT_SIDECAR_URL}</small>
                  </label>
                  <input
                    id="byodb-endpoint"
                    className="byodb-input"
                    value={endpoint}
                    onChange={(e) => { setEndpoint(e.target.value); setError(""); }}
                    placeholder={DEFAULT_SIDECAR_URL}
                  />
                </div>
                <div className="byodb-terminal">
                  <div className="byodb-terminal-bar">
                    <span>Local sidecar quick start</span>
                    <button type="button" className="byodb-copy-btn" onClick={copySnippet}>
                      {copied ? "✓ Copied" : "Copy Commands"}
                    </button>
                  </div>
                  <pre className="byodb-terminal-pre">{POSTGRES_LOCAL_SNIPPET}</pre>
                </div>
              </>
            ) : (
              <div className="byodb-field">
                <label className="byodb-label" htmlFor="byodb-uri">
                  <span>PostgreSQL Connection URI</span>
                  <small>postgresql://user:pass@host:5432/db</small>
                </label>
                <input
                  id="byodb-uri"
                  className="byodb-input"
                  value={dbUri}
                  onChange={(e) => { setDbUri(e.target.value); setError(""); }}
                  placeholder="postgresql://user:password@db.example.com:5432/sketchizi?sslmode=require"
                />
              </div>
            )}

            {hasLocalData && (
              <label className="byodb-checkbox-row">
                <input
                  type="checkbox"
                  checked={migrateLocal}
                  onChange={(e) => setMigrateLocal(e.target.checked)}
                />
                <span>
                  Also copy existing This Device workspaces &amp; tasks to Custom Postgres on entry
                  <small className="byodb-migrate-hint">Opt-in copy only; nothing is removed or migrated automatically.</small>
                </span>
              </label>
            )}

            <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                className="byodb-btn"
                disabled={busy || verifying}
                onClick={handleVerifyConnection}
              >
                {verifying ? "Verifying…" : isVerified ? "✓ Connection Verified" : "Verify Connection"}
              </button>
              <span className="byodb-target-desc">
                {isVerified ? "Ready to enter Developer Mode" : "Step 1: Verify connectivity"}
              </span>
            </div>
          </div>

          {statusLog.length > 0 && (
            <div className="byodb-log">
              {statusLog.map((line, i) => <div key={i}>{line}</div>)}
            </div>
          )}

          {error && <p className="byodb-error" role="alert">{error}</p>}

          <div className="byodb-footer">
            <button
              type="button"
              className="byodb-btn"
              disabled={busy || verifying}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="byodb-btn byodb-btn-primary"
              disabled={busy || verifying || !isVerified}
              title={!isVerified ? "Verify connection first before entering Developer Mode" : "Enter Developer Mode (Custom DB)"}
            >
              {busy ? "Entering…" : "Enter Developer Mode (Custom DB)"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
