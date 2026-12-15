import { useCallback, useEffect, useState } from "react";
import NotionDialogShell from "./NotionDialogShell.jsx";
import NotionConnectionStatus from "./NotionConnectionStatus.jsx";
import { NOTION_ERROR_MESSAGES, notionClient } from "./notionClient.js";

/**
 * Settings → Integrations → Notion. Account-wide: one Notion workspace per Sketchizi account.
 * Disconnecting removes the stored tokens (and revokes them where Notion supports it). It never deletes Notion pages,
 * publishing links or history.
 */
export default function NotionIntegrationSettings({ onClose, isDarkTheme = true, initialMessage = null }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialMessage);
  const [confirmRunning, setConfirmRunning] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setStatus(await notionClient.status()); }
    catch (error) { setMessage({ kind: "error", text: error.message }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const connect = () => {
    setBusy(true);
    const url = new URL(window.location.href);
    url.searchParams.set("notionSettings", "1");
    url.searchParams.delete("notionConnected");
    url.searchParams.delete("notionError");
    notionClient.connect(url.pathname + url.search + url.hash).catch((error) => { setBusy(false); setMessage({ kind: "error", text: error.message }); });
  };

  const disconnect = async (force = false) => {
    setBusy(true);
    setMessage(null);
    try {
      await notionClient.disconnect({ force });
      setConfirmRunning(null);
      setMessage({ kind: "ok", text: "Notion disconnected. Your Notion pages, publishing links and history were kept." });
      await load();
    } catch (error) {
      if (error.code === "notion_publish_in_progress") setConfirmRunning(error.details?.activeJobs || 1);
      else setMessage({ kind: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const connected = Boolean(status?.connected);
  const footer = (
    <>
      <span className="notion-spacer" />
      {status?.configured && !connected && <button type="button" className="notion-btn is-primary" onClick={connect} disabled={busy}>{status?.needsReconnect ? "Reconnect Notion" : "Connect Notion"}</button>}
      {connected && <button type="button" className="notion-btn" onClick={connect} disabled={busy} title="Choose which pages Sketchizi can access, or switch workspace">Manage access</button>}
      {(connected || status?.needsReconnect) && <button type="button" className="notion-btn is-danger" onClick={() => disconnect(false)} disabled={busy}>Disconnect</button>}
      <button type="button" className="notion-btn" onClick={onClose}>Done</button>
    </>
  );

  return (
    <NotionDialogShell title="Integrations › Notion" subtitle="Publish Markdown documents and diagrams to Notion pages." onClose={onClose} isDarkTheme={isDarkTheme} narrow footer={footer} labelId="notion-settings-title">
      <div className="notion-section">
        <h3>Status</h3>
        <NotionConnectionStatus status={status} loading={loading} />
      </div>
      {message && <div className={`notion-alert is-${message.kind === "ok" ? "ok" : message.kind === "warn" ? "warn" : "error"}`} role="status">{message.text}</div>}
      {confirmRunning && (
        <div className="notion-alert is-warn" role="alert">
          <strong>A publish is still running</strong>
          Disconnecting pauses {confirmRunning === 1 ? "it" : `${confirmRunning} publishes`}. {confirmRunning === 1 ? "It continues" : "They continue"} after you reconnect the same workspace.
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <button type="button" className="notion-btn is-small is-danger" onClick={() => disconnect(true)} disabled={busy}>Disconnect anyway</button>
            <button type="button" className="notion-btn is-small" onClick={() => setConfirmRunning(null)}>Keep connected</button>
          </div>
        </div>
      )}
      <div className="notion-note">
        One Notion workspace per Sketchizi account. Sketchizi can only see the pages you share with it in Notion's authorization screen.
        Your Notion access token is stored encrypted on the Sketchizi server and is never sent to this browser.
        Disconnecting never deletes Notion pages.
      </div>
      {!loading && status && !status.configured && <p className="notion-muted">An administrator needs to configure the Notion integration on the Sketchizi server.</p>}
    </NotionDialogShell>
  );
}

/** Reads (and removes) the ?notionConnected / ?notionError result of an OAuth round trip. */
export function takeNotionOAuthResult(flag) {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  if (flag && url.searchParams.get(flag) !== "1") return null;
  const connected = url.searchParams.get("notionConnected");
  const error = url.searchParams.get("notionError");
  if (!connected && !error && !flag) return null;
  for (const key of ["notionConnected", "notionError", flag].filter(Boolean)) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  if (connected === "1") return { kind: "ok", text: "Notion connected." };
  if (error) return { kind: "error", text: NOTION_ERROR_MESSAGES[error] || "Notion could not be connected." };
  return null;
}
