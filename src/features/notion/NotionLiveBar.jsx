import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notionClient } from "./notionClient.js";
import {
  AUTO_SAVE_DELAY_MS, POLL_INTERVAL_MS, buildSyncBody, describeConflicts, hasUnsavedChanges, isNotionLiveTab, relativeTime, textAfterSync,
} from "./notionLive.js";
import "./notion-live.css";

const RETRY_DELAYS_MS = [10000, 30000, 60000];
const STOPPING_CODES = new Set(["notion_page_not_accessible", "notion_not_connected", "notion_authorization_required", "notion_not_configured", "page_too_large", "document_too_large", "invalid_base", "unauthorized"]);

/**
 * Keeps the active Markdown tab in sync with its Notion page while it is on screen:
 *  - saves local edits to Notion a moment after typing stops (auto-sync), or on "Sync now";
 *  - checks Notion for changes every few seconds and pulls them in while there is nothing unsaved;
 *  - merges both ways on the server, and asks the user only when the same block changed on both sides.
 * Returns the banner to show above the editor and the update to hand to MarkdownTab (`externalUpdate`).
 */
export function useNotionLiveSync({ tab, active = true, onUpdateLive }) {
  const live = isNotionLiveTab(tab) ? tab.notionLive : null;
  const tabId = tab?.id || "";
  const text = tab?.markdownDoc?.text ?? "";
  const title = tab?.name || "";
  const dirty = hasUnsavedChanges(live, text, title);

  const [status, setStatus] = useState({ state: "idle" }); // idle | saving | pulling | conflict | error
  const [externalUpdate, setExternalUpdate] = useState(null);
  const [, setTick] = useState(0);
  const latest = useRef({});
  latest.current = { live, tabId, text, title, dirty, onUpdateLive };
  const busyRef = useRef(false);
  const retryRef = useRef(0);
  const nonceRef = useRef(0);

  // A different tab (or none) on screen: forget the previous tab's transient status.
  useEffect(() => { setStatus({ state: "idle" }); retryRef.current = 0; }, [tabId]);

  const run = useCallback(async ({ write, onConflict = "fail" }) => {
    const current = latest.current;
    if (!current.live || busyRef.current) return;
    busyRef.current = true;
    const sentText = current.text;
    const sentTitle = current.title;
    const forTab = current.tabId;
    const wasDirty = current.dirty;
    setStatus({ state: write ? "saving" : "pulling" });
    try {
      const result = await notionClient.liveSync(buildSyncBody(current.live, { text: sentText, title: sentTitle, write, onConflict }));
      retryRef.current = 0;
      const update = current.onUpdateLive;
      const now = new Date().toISOString();
      const remoteTitle = result.title && result.title !== sentTitle && sentTitle.trim() === (current.live.base?.title || "").trim() ? result.title : undefined;
      if (result.status === "partial") {
        // Part of the change reached Notion: the new base is the page as it is now; the rest is sent next time.
        update(forTab, (l) => (l ? { ...l, base: result.base, url: result.url || l.url } : l));
        setStatus({ state: "error", message: result.error || "Some changes were not saved. Sync again to finish." });
        return;
      }
      if (result.localUpToDate) {
        // The editor already shows the page: only the base moves. Text typed during the sync stays unsaved.
        update(forTab, (l) => (l ? { ...l, base: result.base, url: result.url || l.url, syncedText: write || !wasDirty ? sentText : l.syncedText, lastSyncedAt: now } : l), { name: remoteTitle });
      } else {
        // Notion's version differs from the editor (changes made in Notion, or its own formatting): show it,
        // keeping anything typed while the sync was running.
        const keepsLocalEdits = !write && wasDirty;
        update(forTab, (l) => (l ? { ...l, base: result.base, url: result.url || l.url, syncedText: keepsLocalEdits ? null : result.markdown, lastSyncedAt: now } : l), { name: remoteTitle });
        nonceRef.current += 1;
        let pure = false;
        let rebased = true;
        setExternalUpdate({
          tabId: forTab,
          nonce: `${forTab}:${nonceRef.current}`,
          apply: (editorText) => {
            const next = textAfterSync({ sentText, editorText, resultText: result.markdown });
            pure = next.exact;
            rebased = next.text !== null;
            return next.text ?? editorText;
          },
          onApplied: (stored) => {
            setExternalUpdate(null);
            // A plain replace means the editor now shows exactly Notion's page (in the editor's own formatting).
            // Typing kept on top of it stays unsaved and is sent by the next auto-save.
            if (pure && !keepsLocalEdits) update(forTab, (l) => (l ? { ...l, syncedText: stored } : l));
            if (!rebased) setStatus({ state: "error", message: "Notion changed while you were typing. Check the page, then choose Sync now." });
          },
        });
      }
      setStatus({ state: "idle", warnings: result.warnings || [], applied: result.applied, conflictsResolved: (result.conflicts || []).length });
    } catch (error) {
      if (error?.name === "AbortError") return;
      if (error?.code === "notion_live_conflict") {
        setStatus({ state: "conflict", conflicts: error.details?.conflicts || [], message: describeConflicts(error.details?.conflicts) });
        return;
      }
      const stop = STOPPING_CODES.has(error?.code);
      const attempt = retryRef.current;
      retryRef.current += 1;
      setStatus({
        state: "error", code: error?.code || "", message: error?.message || "Could not reach Notion.",
        retryAt: stop ? null : Date.now() + RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)],
        reconnect: error?.code === "notion_authorization_required" || error?.code === "notion_not_connected",
      });
    } finally {
      busyRef.current = false;
    }
  }, []);

  // Auto-save: a moment after the last edit. Paused during a conflict and after errors that need the user.
  useEffect(() => {
    if (!live || !active || !live.autoSync || !dirty) return undefined;
    if (status.state === "conflict" || status.state === "saving" || status.state === "pulling") return undefined;
    if (status.state === "error" && !status.retryAt) return undefined;
    const wait = status.state === "error" ? Math.max(AUTO_SAVE_DELAY_MS, status.retryAt - Date.now()) : AUTO_SAVE_DELAY_MS;
    const timer = window.setTimeout(() => run({ write: true }), wait);
    return () => window.clearTimeout(timer);
  }, [live, active, dirty, text, title, status, run]);

  // Pull: when the tab opens and then every few seconds while it is visible and has nothing unsaved.
  useEffect(() => {
    if (!live || !active) return undefined;
    const controller = new AbortController();
    const check = async () => {
      const current = latest.current;
      if (!current.live || current.dirty || busyRef.current || document.visibilityState === "hidden") return;
      try {
        const { revision } = await notionClient.liveRevision(current.live.pageId, controller.signal);
        if (revision && revision !== latest.current.live?.base?.revision && !latest.current.dirty) await run({ write: false });
      } catch { /* offline or signed out: the next check tries again, and a save reports the error */ }
    };
    check();
    const timer = window.setInterval(check, POLL_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [live?.pageId, active, run]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-render the "synced 2 min ago" text now and then.
  useEffect(() => {
    if (!live) return undefined;
    const timer = window.setInterval(() => setTick((n) => n + 1), 30000);
    return () => window.clearInterval(timer);
  }, [live]);

  const actions = useMemo(() => ({
    syncNow: () => run({ write: true }),
    keepMine: () => run({ write: true, onConflict: "mine" }),
    keepNotion: () => run({ write: true, onConflict: "theirs" }),
    setAutoSync: (value) => latest.current.onUpdateLive(latest.current.tabId, (l) => (l ? { ...l, autoSync: Boolean(value) } : l)),
    unlink: () => latest.current.onUpdateLive(latest.current.tabId, null),
    reconnect: () => notionClient.connect(),
  }), [run]);

  const banner = live ? <NotionLiveBanner live={live} dirty={dirty} status={status} actions={actions} /> : null;
  return { banner, externalUpdate: externalUpdate && externalUpdate.tabId === tabId ? externalUpdate : null };
}

function NotionMark() {
  return (
    <svg className="nlive-mark" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <rect x="1.5" y="1.5" width="13" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M5.2 11.3V4.7l5.6 6.6V4.7" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function NotionLiveBanner({ live, dirty, status, actions }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);
  const warnings = status.warnings || [];
  let tone = "is-synced";
  let label;
  if (status.state === "saving") { tone = "is-busy"; label = "Saving to Notion…"; }
  else if (status.state === "pulling") { tone = "is-busy"; label = "Getting changes from Notion…"; }
  else if (status.state === "conflict") { tone = "is-conflict"; label = status.message; }
  else if (status.state === "error") { tone = "is-error"; label = status.message; }
  else if (dirty) { tone = "is-dirty"; label = live.autoSync ? "Unsaved changes · saving soon" : "Unsaved changes"; }
  else label = `Synced with Notion${live.lastSyncedAt ? ` · ${relativeTime(live.lastSyncedAt)}` : ""}`;

  return (
    <div className={`nlive-bar ${tone}`} role="status" aria-live="polite">
      <NotionMark />
      <span className="nlive-label">{label}</span>
      {warnings.length > 0 && status.state === "idle" && (
        <button type="button" className="nlive-link" onClick={() => setShowWarnings((v) => !v)} aria-expanded={showWarnings}>
          {warnings.length === 1 ? "1 note" : `${warnings.length} notes`}
        </button>
      )}
      <span className="nlive-spacer" />
      {status.state === "conflict" ? (
        <>
          <button type="button" className="nlive-btn" onClick={actions.keepNotion}>Keep Notion's</button>
          <button type="button" className="nlive-btn is-primary" onClick={actions.keepMine}>Keep mine</button>
        </>
      ) : status.reconnect ? (
        <button type="button" className="nlive-btn is-primary" onClick={actions.reconnect}>Reconnect Notion</button>
      ) : (
        <button type="button" className="nlive-btn" onClick={actions.syncNow} disabled={status.state === "saving" || status.state === "pulling"}>Sync now</button>
      )}
      {live.url && <a className="nlive-btn" href={live.url} target="_blank" rel="noreferrer noopener">Open in Notion</a>}
      <div className="nlive-menu-wrap">
        <button type="button" className="nlive-btn is-icon" aria-label="Notion sync options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>⋯</button>
        {menuOpen && (
          <div className="nlive-menu" role="menu" onMouseLeave={() => setMenuOpen(false)}>
            <label className="nlive-menu-item">
              <input type="checkbox" checked={live.autoSync !== false} onChange={(e) => actions.setAutoSync(e.target.checked)} />
              <span>Save to Notion automatically</span>
            </label>
            <button type="button" role="menuitem" className="nlive-menu-item" onClick={() => { setMenuOpen(false); actions.unlink(); }}>
              Stop syncing (keep this text here)
            </button>
          </div>
        )}
      </div>
      {showWarnings && warnings.length > 0 && (
        <ul className="nlive-warnings">
          {warnings.map((w) => <li key={w.code}>{w.message}{w.count > 1 ? ` (${w.count}×)` : ""}</li>)}
        </ul>
      )}
    </div>
  );
}
