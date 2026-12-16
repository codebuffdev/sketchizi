import { useState } from "react";
import NotionPublishingHistory from "./NotionPublishingHistory.jsx";
import { notionClient } from "./notionClient.js";
import { isUnconfirmed, pageTitleOf } from "./notionTitles.js";

const STATUS = { SUCCESS: ["Up to date", "is-ok"], PARTIAL: ["Partial", "is-warn"], FAILED: ["Failed", "is-error"], PAUSED_AUTH: ["Paused", "is-warn"], RUNNING: ["Publishing…", ""], QUEUED: ["Queued", ""] };

/**
 * Every Notion page this document is linked to, each with Open, Update and Remove link. Remove link only forgets the
 * mapping in Sketchizi — the Notion page itself is never deleted.
 */
export default function NotionPublishedDestinations({ targets, selectedTargetId, onUpdate, onRemoved, onShowJob }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [historyFor, setHistoryFor] = useState("");

  const remove = async (target) => {
    setBusy(target.id);
    setError("");
    try {
      await notionClient.removeLink(target.id);
      setConfirm("");
      onRemoved?.(target);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  if (!targets.length) return null;
  return (
    <div className="notion-section">
      <h3>Linked Notion pages</h3>
      {error && <div className="notion-alert is-error">{error}</div>}
      <ul className="notion-list">
        {targets.map((target) => {
          const [label, tone] = target.lastJobStatus === "FAILED" && isUnconfirmed(target.lastJobErrorCode)
            ? ["Check page", "is-warn"] : STATUS[target.lastJobStatus] || ["", ""];
          const unavailable = !target.available;
          return (
            <li key={target.id}>
              <div className={`notion-row${selectedTargetId === target.id ? " is-selected" : ""}`}>
                <span className="notion-icon" aria-hidden="true">📄</span>
                <span className="notion-row-main">
                  <span className="notion-row-title">{pageTitleOf(target)}</span>
                  <span className="notion-row-sub">
                    {unavailable ? (target.availability === "needs_reconnect" ? "Reconnect Notion to update this page" : `In workspace “${target.workspaceName}”, which is not connected`)
                      : `${target.workspaceName || "Notion"}${target.lastPublishedVersion ? ` · version ${target.lastPublishedVersion}` : ""}${target.lastPublishedAt ? ` · ${new Date(target.lastPublishedAt).toLocaleString()}` : ""}`}
                  </span>
                </span>
                {label && (target.lastJobStatus === "FAILED" || target.lastJobStatus === "PAUSED_AUTH" || target.lastJobStatus === "PARTIAL")
                  ? <button type="button" className={`notion-badge ${tone}`} style={{ border: 0, cursor: "pointer" }} onClick={() => onShowJob?.(target.lastJobId)} title="Show details and recovery options">{label}</button>
                  : label && <span className={`notion-badge ${tone}`}>{label}</span>}
                <span className="notion-row-actions">
                  {target.notionPageUrl && <a className="notion-btn is-small" href={target.notionPageUrl} target="_blank" rel="noreferrer noopener">Open</a>}
                  <button type="button" className="notion-btn is-small" onClick={() => onUpdate?.(target)} disabled={unavailable}>Update</button>
                  <button type="button" className="notion-btn is-small" onClick={() => setHistoryFor(historyFor === target.id ? "" : target.id)} aria-expanded={historyFor === target.id}>History</button>
                  <button type="button" className="notion-btn is-small is-danger" onClick={() => setConfirm(target.id)} disabled={busy === target.id}>Remove link</button>
                </span>
              </div>
              {confirm === target.id && (
                <div className="notion-row" style={{ paddingTop: 0 }}>
                  <span className="notion-row-main notion-muted">Remove the link to “{pageTitleOf(target)}”? The Notion page stays exactly as it is; Sketchizi just stops updating it.</span>
                  <button type="button" className="notion-btn is-small is-danger" onClick={() => remove(target)} disabled={busy === target.id}>Remove link</button>
                  <button type="button" className="notion-btn is-small" onClick={() => setConfirm("")}>Cancel</button>
                </div>
              )}
              {historyFor === target.id && <div style={{ padding: "0 12px 10px" }}><NotionPublishingHistory targetId={target.id} /></div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
