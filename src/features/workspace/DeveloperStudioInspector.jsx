import { useEffect, useRef, useState } from "react";
import { mergeTaskPayloads } from "../offline/taskMerge.js";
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
  PRIVATE_HOST_HINT,
  buildFailureHints,
  deriveConnectionStatus,
  inspectDbUri,
  maskDbUri,
  schemaNote,
  validateByodbUri,
} from "./developerInspectorModel.js";
import {
  GUIDE_SECTIONS,
  SECURITY_NOTES,
  SHELLS,
  SHELL_LABELS,
  SHELL_SHORT_LABELS,
  SIDECAR_IMAGE,
  TROUBLESHOOTING,
  buildGuideCommands,
  buildOneLinePreview,
  buildQuickStartSteps,
  buildQuickStartText,
} from "./developerSidecarGuide.js";
import "./developer-studio-inspector.css";

export { DEFAULT_SIDECAR_URL, validateByodbUri };

const Icon = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>
);
const ServerIcon = () => <Icon><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></Icon>;
const GlobeIcon = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Icon>;
const TerminalIcon = () => <Icon><path d="m5 8 4 4-4 4M12 16h7" /></Icon>;
const ShieldCheckIcon = () => <Icon><path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></Icon>;
const CloseIcon = () => <Icon size={18}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
const EyeIcon = () => <Icon><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Icon>;
const EyeOffIcon = () => <Icon><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></Icon>;
const ChevronIcon = () => <Icon size={14}><path d="m6 9 6 6 6-6" /></Icon>;
const RefreshIcon = () => <Icon size={14}><path d="M20 11a8 8 0 0 0-14.6-4M4 5v3.5h3.5M4 13a8 8 0 0 0 14.6 4M20 19v-3.5h-3.5" /></Icon>;

function CopyButton({ text, label = "Copy", primary = false, doneLabel = "Copied ✓" }) {
  const [done, setDone] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch { /* clipboard unavailable */ }
  };
  return <button type="button" className={primary ? "byodb-copy-all" : "byodb-copy-btn"} onClick={onCopy} aria-live="polite">{done ? doneLabel : label}</button>;
}

/** A database keeps one file of each name in a project; open tabs can share one. */
function freeName(name, taken) {
  let free = name;
  for (let n = 2; taken.has(free.trim().toLowerCase()); n += 1) free = `${name} (${n})`;
  taken.add(free.trim().toLowerCase());
  return free;
}

function ShellToggle({ shell, onChange, short = false }) {
  const labels = short ? SHELL_SHORT_LABELS : SHELL_LABELS;
  return (
    <div className="byodb-shell-toggle" role="group" aria-label="Shell syntax">
      {Object.values(SHELLS).map((value) => (
        <button key={value} type="button" aria-pressed={shell === value} onClick={() => onChange(value)}>{labels[value]}</button>
      ))}
    </div>
  );
}

function GuideStep({ id, title, children, command }) {
  return (
    <section className="byodb-guide-step" id={`byodb-guide-${id}`}>
      <div className="byodb-row">
        <h3>{title}</h3>
        {command && <CopyButton text={command} />}
      </div>
      {children}
      {command && <pre className="byodb-terminal-pre byodb-guide-pre">{command}</pre>}
    </section>
  );
}

export default function DeveloperStudioInspector({ isDarkTheme, centered = false, onClose, onConnected }) {
  const initial = getCustomBackendConfig();
  const { mode: activeMode } = useStorageTarget();
  const isDevCustomActive = activeMode === STORAGE_MODES.CUSTOM;

  // Local Sidecar is the first tab and the default; a previously saved external URI reopens on the URI tab.
  const [connMode, setConnMode] = useState(() => (initial.dbUri ? "uri" : "sidecar"));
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
  const [setupLog, setSetupLog] = useState([]);
  const [hints, setHints] = useState([]);
  const [error, setError] = useState("");
  const [view, setView] = useState("config");
  const [shell, setShell] = useState(SHELLS.BASH);
  const [showIsolation, setShowIsolation] = useState(false);
  const [showHowToRun, setShowHowToRun] = useState(false);

  const isSidecar = connMode === "sidecar";
  const cleanEndpoint = isSidecar ? endpoint.trim().replace(/\/+$/, "") : "";
  const cleanDbUri = !isSidecar ? dbUri.trim() : "";
  const currentSignature = `${connMode}|${cleanEndpoint}|${cleanDbUri}`;
  const isVerified = Boolean(verifiedSignature) && verifiedSignature === currentSignature;
  const inputsLocked = busy || verifying;
  const uriMeta = !isSidecar ? inspectDbUri(cleanDbUri) : null;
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

  const windowRef = useRef(null);
  useEffect(() => {
    if (!centered) return undefined;
    const before = document.activeElement;
    windowRef.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, [centered]);
  // A click beside the window closes it, unless something typed would be lost.
  const isUntouched = endpoint === (initial.url || DEFAULT_SIDECAR_URL) && dbUri === (initial.dbUri || "") && !verifiedSignature;
  const onBackdrop = (e) => { if (e.target === e.currentTarget && isUntouched && !inputsLocked) onClose?.(); };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy && !verifying) {
        e.preventDefault();
        e.stopPropagation();
        if (view === "guide") setView("config");
        else onClose?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, verifying, onClose, view]);

  // Any edit to source / URI / sidecar URL invalidates earlier telemetry (the signature check already blocks entry).
  const clearResult = () => { setError(""); setHints([]); setSetupLog([]); setVerifiedSignature(""); setVerifiedHealth(null); };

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

    try {
      const health = await CustomPostgresAdapter.healthCheck({ overrideUrl: cleanEndpoint, overrideDbUri: cleanDbUri });
      setVerifiedHealth(health || { ok: true });
      setVerifiedSignature(currentSignature);
    } catch (err) {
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
      setError("Test the connection first before entering Developer Mode (Custom DB).");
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
        const taken = new Set();
        for (const tab of localTabs || []) {
          if (!tab?.snapshot?.elements?.length) continue;
          await CustomPostgresAdapter.request("/api/workspace/diagrams", {
            method: "POST",
            body: {
              projectId: targetProject.id,
              name: freeName(tab.name || "Untitled", taken),
              format: "excalidraw",
              document: tab.snapshot,
            },
            overrideUrl: cleanEndpoint,
            overrideDbUri: cleanDbUri,
          });
        }
        if (localTasks?.tasks?.length) {
          // Merge, never overwrite: tasks already in the target database are kept next to the copied ones.
          const remoteTasks = await CustomPostgresAdapter.request("/api/byodb/tasks", { overrideUrl: cleanEndpoint, overrideDbUri: cleanDbUri }).catch(() => ({ tasks: [], edges: [] }));
          const { merged, changedRemote } = mergeTaskPayloads({ base: null, local: localTasks, remote: remoteTasks });
          if (changedRemote) {
            await CustomPostgresAdapter.request("/api/byodb/tasks", {
              method: "PUT",
              body: merged,
              overrideUrl: cleanEndpoint,
              overrideDbUri: cleanDbUri,
            });
          }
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
  const switchTo = (mode) => { setConnMode(mode); clearResult(); };

  const renderGuide = () => {
    const cmd = buildGuideCommands(shell);
    const jump = (id) => document.getElementById(`byodb-guide-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    return (
      <div className="byodb-form">
        <div className="byodb-guide-nav">
          <ShellToggle shell={shell} onChange={setShell} />
          <nav className="byodb-jump" aria-label="Guide sections">
            {GUIDE_SECTIONS.map((sec) => <button key={sec.id} type="button" className="byodb-jump-pill" onClick={() => jump(sec.id)}>{sec.pill}</button>)}
          </nav>
        </div>
        <div className="byodb-scroll byodb-guide-scroll">
          <GuideStep id="prereqs" title={GUIDE_SECTIONS[0].title}>
            <p className="byodb-note">Install Docker Desktop (or Docker Engine) and make sure <code>docker version</code> works. You need about 1 GB free disk space. No repository clone is needed.</p>
          </GuideStep>
          <GuideStep id="pull" title={GUIDE_SECTIONS[1].title} command={cmd.pull}>
            <p className="byodb-note">Downloads the pre-built sidecar image <code>{SIDECAR_IMAGE}</code>.</p>
          </GuideStep>
          <GuideStep id="network" title={GUIDE_SECTIONS[2].title} command={cmd.network}>
            <p className="byodb-note">Both containers join this network so the sidecar can reach Postgres by name.</p>
          </GuideStep>
          <GuideStep id="postgres" title={GUIDE_SECTIONS[3].title} command={cmd.postgres}>
            <p className="byodb-note">Data lives in the <code>sketchizi-pgdata</code> volume. There is deliberately no <code>-p 5432:5432</code>, so the database is not exposed.</p>
          </GuideStep>
          <GuideStep id="sidecar" title={GUIDE_SECTIONS[4].title} command={cmd.sidecar}>
            <p className="byodb-note">Published on <code>127.0.0.1:8090</code> only. Wait a few seconds for it to start.</p>
          </GuideStep>
          <GuideStep id="verify" title={GUIDE_SECTIONS[5].title} command={cmd.verify}>
            <p className="byodb-note">A healthy sidecar answers with a status of <code>UP</code>.</p>
          </GuideStep>
          <GuideStep id="connect" title={GUIDE_SECTIONS[6].title}>
            <p className="byodb-note">Go back, keep <code>{DEFAULT_SIDECAR_URL}</code> as the Sidecar Endpoint, choose <b>Test Connection</b>, then <b>Enter Developer Mode</b>.</p>
            <p className="byodb-note">Chrome or Edge may ask to let this site connect to <b>Apps on device</b> (local network access). Choose <b>Allow</b>. If you blocked it before, click the icon left of the address bar, open Site settings, turn <b>Apps on device</b> on, then reload. See Troubleshooting below.</p>
          </GuideStep>
          <GuideStep id="logs" title={GUIDE_SECTIONS[7].title} command={cmd.logs} />
          <section className="byodb-guide-step" id="byodb-guide-troubleshoot">
            <h3>{GUIDE_SECTIONS[8].title}</h3>
            {TROUBLESHOOTING.map((item) => (
              <details key={item.id} className="byodb-accordion">
                <summary>{item.title}</summary>
                <p>{item.body}</p>
              </details>
            ))}
          </section>
          <GuideStep id="reset" title={GUIDE_SECTIONS[9].title} command={cmd.reset}>
            <p className="byodb-note is-fail">Removes the containers and the <code>sketchizi-pgdata</code> volume. Everything stored in this Custom Postgres database is deleted. Cloud (Neon) and This Device data are not affected.</p>
          </GuideStep>
          <GuideStep id="security" title={GUIDE_SECTIONS[10].title}>
            <ul className="byodb-guide-list">{SECURITY_NOTES.map((n) => <li key={n}>{n}</li>)}</ul>
          </GuideStep>
        </div>
        <footer className="byodb-footer">
          <button type="button" className="byodb-btn byodb-btn-primary" onClick={() => setView("config")}>Back to Verify &amp; Connect</button>
        </footer>
      </div>
    );
  };

  const status = deriveConnectionStatus({ verifying, error, isVerified, health: verifiedHealth, active: isDevCustomActive });
  const statusTone = status.tone;
  const quickSteps = buildQuickStartSteps(shell);

  const inspector = (
    <aside ref={windowRef} tabIndex={-1} className={`byodb-inspector${view === "guide" ? " is-guide" : ""}`} data-theme={isDarkTheme ? "dark" : "light"} role="dialog" aria-modal={centered} aria-labelledby="byodb-title">
      <header className="byodb-header">
        <div className="byodb-header-main">
          <div className="byodb-eyebrow-row">
            <span className="byodb-eyebrow">Developer Mode</span>
            <span className="byodb-eyebrow-sep" aria-hidden="true">·</span>
            <button type="button" className="byodb-isolation-link" aria-expanded={showIsolation} aria-controls="byodb-isolation" onClick={() => setShowIsolation((v) => !v)}>How isolation works</button>
          </div>
          <h2 id="byodb-title">Custom Postgres DB</h2>
        </div>
        <button type="button" className="byodb-close" aria-label="Close" disabled={inputsLocked} onClick={onClose}><CloseIcon /></button>
        {showIsolation && (
          <div id="byodb-isolation" className="byodb-isolation" role="note">
            <ShieldCheckIcon />
            <p>Canvases and tasks sync to your own Postgres database. Cloud (Neon) and This Device data stay isolated, and nothing in your browser is deleted. Switch back at any time.</p>
          </div>
        )}
      </header>

      {view === "guide" ? renderGuide() : (
      <form className="byodb-form" onSubmit={handleEnterDeveloperMode} noValidate>
        <div className="byodb-scroll">
          {isDevCustomActive && (
            <section className="byodb-card byodb-active-card" aria-label="Developer Mode status">
              <div className="byodb-row">
                <span className="byodb-card-title"><span className="byodb-live-dot" aria-hidden="true" />Developer Mode active</span>
                <span className="byodb-chip is-active">Custom Postgres</span>
              </div>
              <p className="byodb-mono-line">{activeDescription}</p>
              <div className="byodb-btn-row">
                <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={() => handleSwitchStandardTarget(STORAGE_MODES.LOCAL)}>Switch to This Device (IndexedDB)</button>
                <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={() => handleSwitchStandardTarget(STORAGE_MODES.CLOUD)}>Switch to Cloud (Neon)</button>
              </div>
            </section>
          )}

          <div className="byodb-segmented" role="tablist" aria-label="Connection source" data-active={isSidecar ? "sidecar" : "uri"}>
            <button type="button" role="tab" aria-selected={isSidecar} disabled={inputsLocked} onClick={() => switchTo("sidecar")}><span className="byodb-tab-icon is-local"><ServerIcon /></span>Local Sidecar</button>
            <button type="button" role="tab" aria-selected={!isSidecar} disabled={inputsLocked} onClick={() => switchTo("uri")}><span className="byodb-tab-icon is-cloud"><GlobeIcon /></span>Cloud / External URI</button>
          </div>

          {isSidecar ? (
            <div className="byodb-pane" role="tabpanel">
              <section className={`byodb-step-card byodb-howto${showHowToRun ? " is-open" : ""}`} aria-label="How to run sidecar?">
                <button type="button" className="byodb-howto-head" aria-expanded={showHowToRun} aria-controls="byodb-howto-body" onClick={() => setShowHowToRun((v) => !v)}>
                  <span className="byodb-howto-icon" aria-hidden="true"><TerminalIcon /></span>
                  <span className="byodb-step-titles">
                    <h3>How to run sidecar?</h3>
                    <p>Docker setup commands for Postgres 16 + Sketchizi sidecar</p>
                  </span>
                  <span className="byodb-collapse-state">{showHowToRun ? "Hide" : "Setup guide"}<span className={`byodb-chevron${showHowToRun ? " is-open" : ""}`}><ChevronIcon /></span></span>
                </button>
                {showHowToRun && (
                  <div id="byodb-howto-body" className="byodb-howto-body">
                    <ShellToggle shell={shell} onChange={setShell} short />
                    <div className="byodb-cmdbar">
                      <span className="byodb-cmdbar-icon"><TerminalIcon /></span>
                      <code className="byodb-cmd-line" title="One-click launch command">{buildOneLinePreview(shell)}</code>
                      <CopyButton text={buildQuickStartText(shell)} label="Copy All" primary />
                    </div>
                    <ol className="byodb-quick-steps">
                      {quickSteps.map((step) => (
                        <li key={step.id} className="byodb-quick-step">
                          <div className="byodb-quick-head">
                            <span className="byodb-quick-num">{step.number}</span>
                            <span className="byodb-quick-title">{step.title}</span>
                            <CopyButton text={step.command} />
                          </div>
                          <pre className="byodb-cmd-wrap">{step.command}</pre>
                        </li>
                      ))}
                    </ol>
                    <button type="button" className="byodb-link" disabled={inputsLocked} onClick={() => setView("guide")}>More info &amp; full setup guide →</button>
                  </div>
                )}
              </section>

              <section className="byodb-step-card" aria-label="Sidecar Endpoint">
                <div className="byodb-step-head">
                  <div className="byodb-step-titles"><h3><label htmlFor="byodb-endpoint">Sidecar Endpoint</label></h3></div>
                  <span className="byodb-hint-chip">Default :8090</span>
                </div>
                <input
                  id="byodb-endpoint"
                  className="byodb-input"
                  value={endpoint}
                  onChange={(e) => { setEndpoint(e.target.value); clearResult(); }}
                  placeholder={DEFAULT_SIDECAR_URL}
                  spellCheck={false}
                  disabled={inputsLocked}
                />
              </section>
            </div>
          ) : (
            <div className="byodb-pane" role="tabpanel">
              <section className="byodb-step-card" aria-label="PostgreSQL Connection URI">
                <div className="byodb-step-head">
                  <div className="byodb-step-titles"><h3><label htmlFor="byodb-uri">PostgreSQL Connection URI</label></h3></div>
                  <span className="byodb-hint-chip">Neon · Supabase · RDS</span>
                </div>
                <div className="byodb-input-wrap">
                  <input
                    id="byodb-uri"
                    className="byodb-input has-inline-btn"
                    value={uriInputValue}
                    onFocus={() => setUriFocused(true)}
                    onBlur={() => setUriFocused(false)}
                    onChange={(e) => { setDbUri(e.target.value); clearResult(); }}
                    placeholder="postgresql://user:pass@host:5432/sketchizi?sslmode=require"
                    spellCheck={false}
                    autoComplete="off"
                    disabled={inputsLocked}
                  />
                  <button
                    type="button"
                    className="byodb-eye"
                    aria-pressed={showSecret}
                    aria-label={showSecret ? "Hide password in URI" : "Show password in URI"}
                    title={showSecret ? "Hide password" : "Show password"}
                    onClick={() => setShowSecret((v) => !v)}
                  >{showSecret ? <EyeOffIcon /> : <EyeIcon />}</button>
                </div>
                <p className="byodb-note">Kept in this browser as plain text, password included, until you connect another database. Use a database user that can reach only this database.</p>
                {uriMeta && (
                  <div className="byodb-pills" aria-label="URI details">
                    <span className="byodb-pill">Host <b>{uriMeta.host}</b></span>
                    <span className="byodb-pill">Port <b>{uriMeta.port}</b></span>
                    <span className="byodb-pill">DB <b>{uriMeta.db}</b></span>
                    <span className={`byodb-pill ${uriMeta.sslOn ? "is-ok" : "is-warn"}`}>SSL <b>{uriMeta.ssl}</b></span>
                    <span className={`byodb-pill ${uriMeta.isPublic ? "is-ok" : "is-fail"}`}>{uriMeta.isPublic ? "Public Reachable" : "Private IP"}</span>
                  </div>
                )}
                {uriMeta && !uriMeta.isPublic && <p className="byodb-note is-fail">{PRIVATE_HOST_HINT}</p>}
                <p className="byodb-note">
                  Tip: percent-encode special password characters, <code>@</code> → <code>%40</code>, <code>#</code> → <code>%23</code>.
                  The host must be reachable from the backend BYODB router.
                </p>
              </section>
            </div>
          )}

          <div className="byodb-toggle-row">
            <span id="byodb-copy-label">
              Copy local workspaces &amp; tasks on entry
              <small>{hasLocalData ? "Imports current device drawings into Postgres safely without deleting local copies" : "No local drawings or tasks found on this device to copy"}</small>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={migrateLocal}
              aria-labelledby="byodb-copy-label"
              className={`byodb-switch${migrateLocal ? " is-on" : ""}`}
              disabled={inputsLocked || !hasLocalData}
              onClick={() => setMigrateLocal((v) => !v)}
            ><span /></button>
          </div>
        </div>

        <footer className="byodb-footer">
          <div className={`byodb-status is-${statusTone}`} aria-live="polite">
            <div className="byodb-status-main">
              {statusTone === "pending" ? <span className="byodb-spin"><RefreshIcon /></span> : <span className="byodb-status-dot" aria-hidden="true" />}
              <span className="byodb-status-text">{status.label}</span>
              {status.badge && <span className="byodb-active-badge">{status.badge}</span>}
            </div>
            {statusTone === "ok" && <div className="byodb-status-sub">{schemaNote(verifiedHealth)}</div>}
            {statusTone === "fail" && hints.length > 0 && (
              <ul className="byodb-status-hints">{hints.map((h, i) => <li key={i}>{h}</li>)}</ul>
            )}
            {setupLog.length > 0 && <div className="byodb-status-sub">{setupLog[setupLog.length - 1]}</div>}
          </div>
          <div className="byodb-actions">
            <button type="button" className="byodb-btn" disabled={inputsLocked} onClick={handleVerifyConnection}>
              {verifying ? "Testing…" : isVerified ? "Re-test" : "Test Connection"}
            </button>
            <button
              type="submit"
              className="byodb-btn byodb-btn-primary"
              disabled={busy || verifying || !isVerified}
              title={!isVerified ? "Test the connection first" : "Enter Developer Mode (Custom DB)"}
            >
              {busy ? "Entering…" : "Enter Developer Mode →"}
            </button>
          </div>
        </footer>
      </form>
      )}
    </aside>
  );
  return centered ? <div className={`byodb-backdrop${isDarkTheme ? "" : " is-light"}`} role="presentation" onMouseDown={onBackdrop}>{inspector}</div> : inspector;
}
