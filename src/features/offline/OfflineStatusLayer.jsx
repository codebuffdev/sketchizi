import React, { useCallback, useEffect, useState } from "react";
import { getOfflineLayer } from "./runtime.js";
import { describeEntry, useOfflineStatus } from "./useOfflineStatus.js";
import { applyServiceWorkerUpdate } from "../../pwa/registerServiceWorker.js";
import "../../styles/offline-sync.css";

const INSTALL_DISMISSED_KEY = "sketchizi.pwa.installDismissed";
const isStandalone = () => typeof window !== "undefined"
  && (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

function statusOf({ online, running, counts, degraded }) {
  if (counts.failed) return { tone: "error", text: `${counts.failed} change${counts.failed === 1 ? "" : "s"} couldn't sync` };
  if (counts.paused) return { tone: "warn", text: `Sign in to sync ${counts.paused} change${counts.paused === 1 ? "" : "s"}` };
  if (!online) {
    return counts.total
      ? { tone: "offline", text: `Offline · ${counts.total} change${counts.total === 1 ? "" : "s"} saved on this device` }
      : { tone: "offline", text: "Offline · working locally" };
  }
  if (counts.pending || running) return { tone: "busy", text: counts.pending ? `Syncing ${counts.pending} change${counts.pending === 1 ? "" : "s"}…` : "Syncing…" };
  return degraded ? { tone: "warn", text: "Offline storage unavailable" } : null;
}

/**
 * Global, unobtrusive status for everything offline-related: sync queue, "ready to work offline",
 * "new version available" and the install prompt. Renders nothing when there is nothing to say.
 */
export default function OfflineStatusLayer() {
  const status = useOfflineStatus();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [installEvent, setInstallEvent] = useState(null);

  useEffect(() => {
    const onPwa = (event) => {
      const type = event.detail?.type;
      if (type === "offline-ready") setToast({ id: type, text: "Sketchizi is ready to work offline." , autoHide: true });
      if (type === "update-ready" || type === "update-activated") setToast({ id: type, text: "A new version of Sketchizi is available.", action: "Reload" });
    };
    const onInstall = (event) => {
      event.preventDefault();
      let dismissed = false;
      try { dismissed = window.localStorage.getItem(INSTALL_DISMISSED_KEY) === "1"; } catch { /* ignore */ }
      if (!dismissed && !isStandalone()) setInstallEvent(event);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("sketchizi:pwa", onPwa);
    window.addEventListener("beforeinstallprompt", onInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("sketchizi:pwa", onPwa);
      window.removeEventListener("beforeinstallprompt", onInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!toast?.autoHide) return undefined;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const install = useCallback(async () => {
    if (!installEvent) return;
    installEvent.prompt();
    try { await installEvent.userChoice; } catch { /* ignore */ }
    setInstallEvent(null);
  }, [installEvent]);

  const dismissInstall = useCallback(() => {
    try { window.localStorage.setItem(INSTALL_DISMISSED_KEY, "1"); } catch { /* ignore */ }
    setInstallEvent(null);
  }, []);

  const retryAll = useCallback(async () => {
    const layer = getOfflineLayer();
    if (status.scope) await layer.outbox.retryAll(status.scope);
    window.dispatchEvent(new CustomEvent("sketchizi:offline-retry"));
  }, [status.scope]);

  const discard = useCallback(async (entry) => {
    const ok = window.confirm(`Discard the unsynced changes to "${describeEntry(entry)}"? They exist only on this device and cannot be recovered.`);
    if (ok) await getOfflineLayer().outbox.discard(entry.key);
  }, []);

  const summary = statusOf(status);

  return (
    <div className="sk-offline-layer" data-testid="offline-status-layer">
      {toast && (
        <div className="sk-offline-toast" role="status">
          <span>{toast.text}</span>
          {toast.action && <button type="button" onClick={() => applyServiceWorkerUpdate()}>{toast.action}</button>}
          <button type="button" className="sk-offline-x" aria-label="Dismiss" onClick={() => setToast(null)}>×</button>
        </div>
      )}
      {installEvent && !toast && (
        <div className="sk-offline-toast" role="status">
          <span>Install Sketchizi to use it offline in its own window.</span>
          <button type="button" onClick={install}>Install</button>
          <button type="button" className="sk-offline-x" aria-label="Not now" onClick={dismissInstall}>×</button>
        </div>
      )}
      {summary && (
        <div className="sk-offline-badge-wrap">
          {open && (
            <div className="sk-offline-panel" role="dialog" aria-label="Sync status">
              {status.degraded && <p className="sk-offline-warn">This browser blocks offline storage, so waiting changes would be lost if you close the tab.</p>}
              {status.entries.length === 0 && <p className="sk-offline-empty">Everything is saved.</p>}
              <ul>
                {status.entries.map((entry) => (
                  <li key={entry.key} data-status={entry.status}>
                    <span className="sk-offline-name">{describeEntry(entry)}</span>
                    <span className="sk-offline-state">{entry.status === "failed" ? (entry.lastError || "Could not sync") : entry.status === "paused" ? "Waiting for sign-in" : status.online ? "Waiting to sync" : "Saved on this device"}</span>
                    {entry.status === "failed" && <button type="button" onClick={() => discard(entry)}>Discard</button>}
                  </li>
                ))}
              </ul>
              <div className="sk-offline-actions">
                <button type="button" onClick={retryAll} disabled={!status.online}>Retry now</button>
                <button type="button" onClick={() => setOpen(false)}>Close</button>
              </div>
            </div>
          )}
          <button type="button" className={`sk-offline-badge is-${summary.tone}`} onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-live="polite">
            <span className="sk-offline-dot" aria-hidden="true" />
            {summary.text}
          </button>
        </div>
      )}
    </div>
  );
}
