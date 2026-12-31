import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getOfflineLayer } from "./runtime.js";
import { useOfflineStatus } from "./useOfflineStatus.js";
import { deriveSyncSurface, shouldShowSaved, SAVED_QUIET_MS, SAVED_VISIBLE_MS } from "./syncNotices.js";
import { applyServiceWorkerUpdate } from "../../pwa/registerServiceWorker.js";
import "../../styles/offline-sync.css";

const INSTALL_DISMISSED_KEY = "sketchizi.pwa.installDismissed";
const isStandalone = () => typeof window !== "undefined"
  && (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

/** Why a manual retry did not finish, in words the person can act on. Never mentions deleting anything. */
export function describeRetryOutcome(result, { online = true } = {}) {
  if (!online) return "You're offline. Your changes are safe on this device and will sync when you're back online.";
  if (!result || result.ok === false) return result?.reason || "Retry could not start. Your changes are still saved on this device.";
  if (result.summary?.skipped === "busy-in-other-tab") return "Another Sketchizi tab is syncing right now. This will update in a moment.";
  if (result.summary?.skipped === "no-scope") return "Sign in to sync your changes.";
  if (result.summary?.retry) return "Still can't reach the server. Your changes are safe and will be retried automatically.";
  return "";
}

/**
 * Presentational notice stack. Kept free of effects so it can be rendered and tested on its own.
 * `notices` are attention items from deriveSyncSurface().visible.
 */
export function SyncNotices({ notices, hiddenCount, retryState = {}, detailsOpen = {}, onRetry, onToggleDetails, onDismiss, onReopen }) {
  const first = notices[0];
  return (
    <>
      {first && (
        <section className="sk-sync-notice" role="alert" data-phase={first.phase} data-testid="sync-notice" aria-label={`${first.title}: ${first.name}`}>
          <header className="sk-sync-notice-head">
            <strong className="sk-sync-notice-title">{first.title}</strong>
            <button type="button" className="sk-sync-x" aria-label="Dismiss. Your changes stay saved on this device" onClick={() => onDismiss(first)}>×</button>
          </header>
          <p className="sk-sync-doc" title={first.name}>{first.name}</p>
          <p className="sk-sync-msg">{retryState[first.entryKey]?.message || first.message}</p>
          {notices.length > 1 && <p className="sk-sync-more">+{notices.length - 1} more waiting</p>}
          {detailsOpen[first.entryKey] && (
            <dl className="sk-sync-details">
              <dt>Status</dt><dd>{first.detail.status}</dd>
              <dt>Attempts</dt><dd>{first.detail.attempts}</dd>
              {first.detail.lastError && (<><dt>Last error</dt><dd>{first.detail.lastError}</dd></>)}
              <dt>Your work</dt><dd>Kept on this device until it is saved.</dd>
            </dl>
          )}
          <div className="sk-sync-actions">
            <button type="button" className="sk-sync-primary" onClick={() => onRetry(first)} disabled={Boolean(retryState[first.entryKey]?.busy)}>
              {retryState[first.entryKey]?.busy ? "Retrying…" : "Retry"}
            </button>
            <button type="button" onClick={() => onToggleDetails(first)} aria-expanded={Boolean(detailsOpen[first.entryKey])}>Details</button>
          </div>
        </section>
      )}
      {!first && hiddenCount > 0 && (
        <button type="button" className="sk-sync-chip" data-testid="sync-chip" onClick={onReopen}
          aria-label={`${hiddenCount} change${hiddenCount === 1 ? "" : "s"} not saved yet. Show details`} title="Some changes are not saved yet. Click for details">
          <span className="sk-sync-chip-dot" aria-hidden="true" />
          <span className="sk-sync-chip-count">{hiddenCount}</span>
        </button>
      )}
    </>
  );
}

/**
 * Global notification layer for everything offline-related. It is a separate root, outside the workspace dock, and:
 *  - stays invisible while sync works (queued / syncing / retrying / offline are background states),
 *  - confirms "All changes saved" briefly and rarely,
 *  - interrupts only for problems that need a decision: failed, sign-in needed, wrong storage, or stalled.
 * Dismissing a notice only hides it: the queue, its entries and the background retries are untouched.
 */
export default function OfflineStatusLayer() {
  const status = useOfflineStatus();
  const [toldFor, setToldFor] = useState("");
  useEffect(() => {
    const onTold = (event) => setToldFor(event.detail || "");
    window.addEventListener("sketchizi:save-failure-shown", onTold);
    return () => window.removeEventListener("sketchizi:save-failure-shown", onTold);
  }, []);
  const [toast, setToast] = useState(null);
  const [saved, setSaved] = useState(false);
  const [installEvent, setInstallEvent] = useState(null);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [retryState, setRetryState] = useState({});
  const [detailsOpen, setDetailsOpen] = useState({});
  const lastSavedAt = useRef(0);
  const hadAttention = useRef(false);
  const savedTimer = useRef(null);
  const savedHide = useRef(null);

  const surface = useMemo(
    () => deriveSyncSurface({ entries: status.entries, online: status.online, runningKey: status.runningKey, dismissed, toldFor }),
    [status.entries, status.online, status.runningKey, dismissed, toldFor],
  );
  if (surface.attention.length) hadAttention.current = true;

  useEffect(() => {
    const onPwa = (event) => {
      const type = event.detail?.type;
      if (type === "offline-ready") setToast({ id: type, text: "Sketchizi is ready to work offline.", autoHide: true });
      if (type === "update-ready" || type === "update-activated") setToast({ id: type, text: "A new version of Sketchizi is available.", action: "Reload" });
    };
    const onInstall = (event) => {
      event.preventDefault();
      let dismissedInstall = false;
      try { dismissedInstall = window.localStorage.getItem(INSTALL_DISMISSED_KEY) === "1"; } catch { /* ignore */ }
      if (!dismissedInstall && !isStandalone()) setInstallEvent(event);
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

  /** A server-confirmed save: debounce the burst, then confirm once, and only if nothing is still queued. */
  const confirmSaved = useCallback(({ force = false } = {}) => {
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(async () => {
      let queued = 0;
      try {
        const layer = getOfflineLayer();
        const scope = await layer.getScope();
        queued = scope ? (await layer.outbox.list({ scope })).length : 0;
      } catch { return; }
      const recovered = force || hadAttention.current;
      if (!shouldShowSaved({ queued, now: Date.now(), lastShownAt: lastSavedAt.current, recovered })) return;
      hadAttention.current = false;
      lastSavedAt.current = Date.now();
      setSaved(true);
      window.clearTimeout(savedHide.current);
      savedHide.current = window.setTimeout(() => setSaved(false), SAVED_VISIBLE_MS);
    }, force ? 0 : SAVED_QUIET_MS);
  }, []);

  useEffect(() => {
    const onSaved = () => confirmSaved();
    const onSync = (event) => { if (event.detail?.type === "synced") confirmSaved(); };
    window.addEventListener("sketchizi:sync-saved", onSaved);
    window.addEventListener("sketchizi:offline-sync", onSync);
    return () => {
      window.removeEventListener("sketchizi:sync-saved", onSaved);
      window.removeEventListener("sketchizi:offline-sync", onSync);
      window.clearTimeout(savedTimer.current);
      window.clearTimeout(savedHide.current);
    };
  }, [confirmSaved]);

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

  /** UI only. Never touches the outbox, the engine or the entry's status. */
  const dismiss = useCallback((item) => setDismissed((current) => new Set(current).add(item.dismissId)), []);
  const reopen = useCallback(() => setDismissed(new Set()), []);
  const toggleDetails = useCallback((item) => setDetailsOpen((current) => ({ ...current, [item.entryKey]: !current[item.entryKey] })), []);

  const retry = useCallback(async (item) => {
    setRetryState((current) => ({ ...current, [item.entryKey]: { busy: true, message: "" } }));
    // A new attempt starts fresh: if it fails again the person is told again.
    setDismissed((current) => new Set([...current].filter((id) => !id.startsWith(`${item.entryKey}|`))));
    const result = await getOfflineLayer().retryNow();
    await status.refresh();
    const outcome = describeRetryOutcome(result, { online: status.online });
    const stillThere = result?.entries?.find((entry) => entry.key === item.entryKey);
    // Success: the entry is gone. The notice disappears by itself and the saved confirmation is shown right away.
    if (!stillThere && result?.ok) confirmSaved({ force: true });
    setRetryState((current) => ({
      ...current,
      [item.entryKey]: { busy: false, message: stillThere ? (outcome || stillThere.lastError || "") : "" },
    }));
  }, [status, confirmSaved]);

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
      <SyncNotices
        notices={surface.visible}
        hiddenCount={surface.hidden.length}
        retryState={retryState}
        detailsOpen={detailsOpen}
        onRetry={retry}
        onToggleDetails={toggleDetails}
        onDismiss={dismiss}
        onReopen={reopen}
      />
      {saved && !surface.visible.length && (
        <div className="sk-sync-saved" role="status" data-testid="sync-saved">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          All changes saved
        </div>
      )}
    </div>
  );
}
