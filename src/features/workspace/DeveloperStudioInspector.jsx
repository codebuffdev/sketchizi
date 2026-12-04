import { useEffect, useState } from "react";
import {
  CustomPostgresAdapter,
  LocalBrowserAdapter,
  getCustomBackendConfig,
  saveCustomBackendConfig,
} from "../../services/storage/storageAdapter.js";
import { STORAGE_MODES, switchStorageTarget } from "../../services/storage/storageTargets.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import {
  DEFAULT_SIDECAR_URL,
  buildFailureHints,
  buildHealthSteps,
  maskDbUri,
  validateByodbUri,
} from "./developerInspectorModel.js";
import "./developer-studio-inspector.css";

export { DEFAULT_SIDECAR_URL, validateByodbUri };

const POSTGRES_LOCAL_SNIPPET = `# In the sketchizi-backend folder (has docker-compose.yml)
cp .env.local.example .env
docker compose up -d --build
curl http://localhost:8090/actuator/health`;

const STEP_ICON = { ok: "✓", warn: "!", fail: "✕", pending: "…" };

export default function DeveloperStudioInspector({ isDarkTheme, onClose, onConnected }) {
  const initial = getCustomBackendConfig();
  const { mode: activeMode } = useStorageTarget();
  const isDevCustomActive = activeMode === STORAGE_MODES.CUSTOM;

  // Option 1 (public URI) is the default; only a previously saved sidecar-only config reopens on Option 2.
  const [connMode, setConnMode] = useState(() => (initial.url && !initial.dbUri ? "sidecar" : "uri"));
  const [endpoint, setEndpoint] = useState(initial.url || DEFAULT_SIDECAR_URL);
  const [dbUri, setDbUri] = useState(initial.dbUri || "");
  const [showSecret, setShowSecret] = useState(false);
  const [uriFocused, setUriFocused] = useState(false);
  const [migrateLocal, setMigrateLocal] = useState(false);
  const [hasLocalData, setHasLocalData] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedSignature, setVerifiedSignature] = useState("");
  const [verifiedHealth, setVerifiedHealth] = useState(null);
  const [steps, setSteps] = useState([]);
  const [setupLog, setSetupLog] = useState([]);
  const [hints, setHints] = useState([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const isSidecar = connMode === "sidecar";
  const cleanEndpoint = isSidecar ? endpoint.trim().replace(/\/+$/, "") : "";
  const cleanDbUri = !isSidecar ? dbUri.trim() : "";
  const currentSignature = `${connMode}|${cleanEndpoint}|${cleanDbUri}`;
  const isVerified = Boolean(verifiedSignature) && verifiedSignature === currentSignature;
  const inputsLocked = busy || verifying;
  const uriInputValue = showSecret || uriFocused ? dbUri : maskDbUri(dbUri);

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

  // Any edit to source / URI / sidecar URL invalidates earlier telemetry (the signature check already blocks entry).
  const clearResult = () => { setError(""); setHints([]); setSteps([]); setSetupLog([]); };

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText("docker compose up -d --build");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  const handleVerifyConnection = async () => {
    clearResult();
    setVerifiedSignature("");
    setVerifiedHealth(null);

    if (isSidecar) {
      let parsedOk = Boolean(cleanEndpoint);
      if (parsedOk) { try { new URL(cleanEndpoint); } catch { parsedOk = false; } }
      if (!parsedOk) {
        setError("Enter a valid sidecar URL (for example, http://localhost:8090) before verifying.");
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
    setSteps([{ id: "route", state: "pending", label: isSidecar ? `Probing sidecar at ${cleanEndpoint}` : "Verifying via BYODB router", detail: "" }]);

    try {
      const health = await CustomPostgresAdapter.healthCheck({ overrideUrl: cleanEndpoint, overrideDbUri: cleanDbUri });
      setVerifiedHealth(health || { ok: true });
      setVerifiedSignature(currentSignature);
      setSteps(buildHealthSteps(health, { isSidecar, target: isSidecar ? cleanEndpoint : "public PostgreSQL URI" }));
    } catch (err) {
      setSteps([{ id: "route", state: "fail", label: "Connection verification failed", detail: "" }]);
      const [message, ...recovery] = buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri });
      setError(message);
      setHints(recovery);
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
    setHints([]);
    setBusy(true);
    try {
      const schemaReady = verifiedHealth?.schemaReady ?? verifiedHealth?.schemaCurrent;
      if (schemaReady !== true) {
        setSetupLog((prev) => [...prev, "Ensuring schema tables exist (projects, diagrams, files, tasks)…"]);
        await CustomPostgresAdapter.bootstrap({ overrideUrl: cleanEndpoint, overrideDbUri: cleanDbUri });
        setSetupLog((prev) => [...prev, "✓ Schema verified"]);
      }

      if (migrateLocal && hasLocalData) {
        const localTabs = await LocalBrowserAdapter.listWorkspaces();
        const localTasks = await LocalBrowserAdapter.listTasks();
        setSetupLog((prev) => [...prev, "Copying This Device items → Custom Postgres (originals stay untouched)…"]);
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
        setSetupLog((prev) => [...prev, "✓ Optional copy complete"]);
      }

      saveCustomBackendConfig({ url: cleanEndpoint, dbUri: cleanDbUri });
      await switchStorageTarget(STORAGE_MODES.CUSTOM);
      onConnected?.({ mode: STORAGE_MODES.CUSTOM, url: cleanEndpoint, dbUri: cleanDbUri });
      onClose?.();
    } catch (err) {
      const [message, ...recovery] = buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri });
      setError(message);
      setHints(recovery);
    } finally {
      setBusy(false);
    }
  };

  const activeDescription = initial.url ? `Local Sidecar (${initial.url})` : "Public external PostgreSQL URI";

  return (
    <aside
      className="byodb-inspector"
      data-theme={isDarkTheme ? "dark" : "light"}
      role="dialog"
      aria-modal="false"
      aria-labelledby="byodb-title"
    >
      <header className="byodb-header">
        <div>
          <div className="byodb-eyebrow">Studio Inspector · Developer Mode</div>
          <h2 id="byodb-title">Custom DB</h2>
        </div>
        <button type="button" className="byodb-close" aria-label="Close inspector" disabled={inputsLocked} onClick={onClose}>×</button>
      </header>

      <div className="byodb-scroll">
        {isDevCustomActive && (
          <section className="byodb-card byodb-active-card" aria-label="Developer Mode status">
            <div className="byodb-row">
              <span className="byodb-card-title">Developer Mode is active</span>
              <span className="byodb-chip is-active">Custom Postgres</span>
            </div>
            <p className="byodb-desc">Active target: <strong>{activeDescription}</strong>. Switching back does not modify any data.</p>
            <div className="byodb-btn-row">
              <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={() => handleSwitchStandardTarget(STORAGE_MODES.LOCAL)}>
                Switch to This Device (IndexedDB)
              </button>
              <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={() => handleSwitchStandardTarget(STORAGE_MODES.CLOUD)}>
                Switch to Cloud (Neon)
              </button>
            </div>
          </section>
        )}

        <details className="byodb-disclosure">
          <summary>How Developer Mode &amp; Isolation Work</summary>
          <p className="byodb-desc">
            Standard mode stays <strong>This Device (IndexedDB) + Cloud (Neon)</strong>. Switching to Custom Postgres isolates
            workspaces, provider keys, and local caches, so existing Cloud (Neon) and This Device (IndexedDB) data is preserved
            with no silent migration or deletion. You can switch back at any time.
          </p>
        </details>

        <form onSubmit={handleEnterDeveloperMode} noValidate>
          <fieldset className="byodb-sources" disabled={inputsLocked}>
            <legend className="byodb-section-label">Connection source</legend>

            <label className={`byodb-source${!isSidecar ? " is-selected" : ""}`}>
              <input type="radio" name="byodb-source" checked={!isSidecar} onChange={() => { setConnMode("uri"); clearResult(); }} />
              <span>
                <strong>Public External PostgreSQL URI</strong>
                <small>Any provider. The host and port must be publicly reachable from the backend BYODB router.</small>
              </span>
            </label>

            {!isSidecar && (
              <div className="byodb-source-body">
                <div className="byodb-secret-row">
                  <input
                    id="byodb-uri"
                    className="byodb-input"
                    value={uriInputValue}
                   
                    onFocus={() => setUriFocused(true)}
                    onBlur={() => setUriFocused(false)}
                    onChange={(e) => { setDbUri(e.target.value); clearResult(); }}
                    placeholder="postgresql://user:password@public-host:5432/dbname?sslmode=require"
                    spellCheck={false}
                    autoComplete="off"
                    aria-label="PostgreSQL connection URI"
                  />
                  <button
                    type="button"
                    className="byodb-eye"
                    aria-pressed={showSecret}
                    aria-label={showSecret ? "Hide password in URI" : "Show password in URI"}
                    title={showSecret ? "Hide password" : "Show password"}
                    onClick={() => setShowSecret((v) => !v)}
                  >👁</button>
                </div>
                <p className="byodb-hint">
                  Percent-encode special password characters: <code>@</code> → <code>%40</code>, <code>#</code> → <code>%23</code>.
                  Localhost and private LAN hosts are rejected; use Option 2 for those.
                </p>
              </div>
            )}

            <label className={`byodb-source${isSidecar ? " is-selected" : ""}`}>
              <input type="radio" name="byodb-source" checked={isSidecar} onChange={() => { setConnMode("sidecar"); clearResult(); }} />
              <span>
                <strong>Local Sidecar</strong>
                <small>Local Docker Postgres for development, without exposing any port publicly.</small>
              </span>
            </label>

            {isSidecar && (
              <div className="byodb-source-body">
                <label className="byodb-hint" htmlFor="byodb-endpoint">Sidecar URL (default {DEFAULT_SIDECAR_URL})</label>
                <input
                  id="byodb-endpoint"
                  className="byodb-input"
                  value={endpoint}
                  onChange={(e) => { setEndpoint(e.target.value); clearResult(); }}
                  placeholder={DEFAULT_SIDECAR_URL}
                  spellCheck={false}
                />
                <div className="byodb-terminal">
                  <div className="byodb-terminal-bar">
                    <span>Quick start</span>
                    <button type="button" className="byodb-copy-btn" onClick={copySnippet}>
                      {copied ? "✓ Copied" : "Copy"}
                    </button>
                  </div>
                  <pre className="byodb-terminal-pre">{POSTGRES_LOCAL_SNIPPET}</pre>
                </div>
              </div>
            )}
          </fieldset>

          {hasLocalData && (
            <label className="byodb-checkbox-row">
              <input type="checkbox" checked={migrateLocal} onChange={(e) => setMigrateLocal(e.target.checked)} disabled={inputsLocked} />
              <span>
                Also copy existing This Device workspaces &amp; tasks to Custom Postgres on entry
                <small className="byodb-hint">Opt-in only. Nothing is removed or migrated automatically.</small>
              </span>
            </label>
          )}

          <section className="byodb-card" aria-label="Verification">
            <div className="byodb-row">
              <span className="byodb-card-title">Step 1 · Verify connection</span>
              <span className={`byodb-chip${isVerified ? " is-ok" : ""}`}>{isVerified ? "Verified" : "Not verified"}</span>
            </div>
            <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={handleVerifyConnection}>
              {verifying ? "Verifying…" : isVerified ? "✓ Verified · Re-run" : "Verify Connection"}
            </button>

            {steps.length > 0 && (
              <ol className="byodb-steps" aria-live="polite">
                {steps.map((s) => (
                  <li key={s.id} className={`is-${s.state}`}>
                    <span className="byodb-step-icon" aria-hidden="true">{STEP_ICON[s.state]}</span>
                    <span className="byodb-step-label">{s.label}</span>
                    {s.detail && <span className="byodb-step-detail">{s.detail}</span>}
                  </li>
                ))}
              </ol>
            )}

            {error && (
              <div className="byodb-error" role="alert">
                <p>{error}</p>
                {hints.length > 0 && <ul>{hints.map((h, i) => <li key={i}>{h}</li>)}</ul>}
              </div>
            )}
          </section>

          {setupLog.length > 0 && (
            <div className="byodb-log">{setupLog.map((line, i) => <div key={i}>{line}</div>)}</div>
          )}

          <div className="byodb-footer">
            <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="byodb-btn byodb-btn-primary"
              disabled={busy || verifying || !isVerified}
              title={!isVerified ? "Verify the connection first" : "Enter Developer Mode (Custom DB)"}
            >
              {busy ? "Entering…" : "Enter Developer Mode (Custom DB)"}
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
}
