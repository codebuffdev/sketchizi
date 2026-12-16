import { useEffect, useState } from "react";
import NotionPublishingHistory from "./NotionPublishingHistory.jsx";
import { notionClient } from "./notionClient.js";
import { isUnconfirmed, pageRefOf, pageTitleOf, whenLabel } from "./notionTitles.js";

const STATUS = { SUCCESS: ["Up to date", "is-ok"], PARTIAL: ["Partial", "is-warn"], FAILED: ["Failed", "is-error"], PAUSED_AUTH: ["Paused", "is-warn"], RUNNING: ["Publishing…", ""], QUEUED: ["Queued", ""] };

function PageGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 2.75h6.25L15.5 6.5v10a.75.75 0 0 1-.75.75h-9.25a.75.75 0 0 1-.75-.75v-13a.75.75 0 0 1 .75-.75Z" />
      <path d="M11.5 2.75V6.5h4M7.5 10.25h5M7.5 13h3.5" />
    </svg>
  );
}

/**
 * Every Notion page this document is linked to, each with Open, Update, History and Remove link. Remove link only
 * forgets the mapping in Sketchizi — the Notion page itself is never deleted.
 */
export default function NotionPublishedDestinations({ targets, selectedTargetId, onUpdate, onRemoved, onShowJob }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [historyFor, setHistoryFor] = useState("");
  const [menuFor, setMenuFor] = useState("");

  useEffect(() => {
    if (!menuFor) return undefined;
    const close = (event) => { if (!event.target.closest?.(".notion-menu")) setMenuFor(""); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuFor]);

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
  const titleCounts = new Map();
  for (const target of targets) titleCounts.set(pageTitleOf(target), (titleCounts.get(pageTitleOf(target)) || 0) + 1);

  return (
    <div className="notion-section">
      {error && <div className="notion-alert is-error">{error}</div>}
      <ul className="notion-links">
        {targets.map((target) => {
          const [label, tone] = target.lastJobStatus === "FAILED" && isUnconfirmed(target.lastJobErrorCode)
            ? ["Check page", "is-warn"] : STATUS[target.lastJobStatus] || ["", ""];
          const unavailable = !target.available;
          const selected = selectedTargetId === target.id;
          const title = pageTitleOf(target);
          const ref = titleCounts.get(title) > 1 ? pageRefOf(target.notionPageUrl) : "";
          const when = whenLabel(target.lastPublishedAt);
          return (
            <li key={target.id}>
              <div
                className={`notion-link${selected ? " is-selected" : ""}${unavailable ? " is-unavailable" : ""}`}
                onClick={(event) => { if (!unavailable && !event.target.closest("button, a, input, .notion-menu")) onUpdate?.(target); }}
              >
                <span className="notion-link-icon"><PageGlyph /></span>
                <span className="notion-link-main">
                  <span className="notion-link-title">
                    <span className="notion-link-name">{title}</span>
                    {ref && <span className="notion-link-ref" title="Last characters of the Notion page id, to tell pages with the same name apart">…{ref}</span>}
                  </span>
                  {unavailable ? (
                    <span className="notion-link-meta">
                      <span>{target.availability === "needs_reconnect" ? "Reconnect Notion to update this page" : `In workspace “${target.workspaceName}”, which is not connected`}</span>
                    </span>
                  ) : (
                    <span className="notion-link-meta">
                      <span>{target.workspaceName || "Notion"}</span>
                      {target.lastPublishedVersion ? <span>version {target.lastPublishedVersion}</span> : null}
                      {when ? <span>{when}</span> : null}
                    </span>
                  )}
                </span>
                {label && (target.lastJobStatus === "FAILED" || target.lastJobStatus === "PAUSED_AUTH" || target.lastJobStatus === "PARTIAL")
                  ? <button type="button" className={`notion-badge ${tone}`} style={{ border: 0, cursor: "pointer" }} onClick={() => onShowJob?.(target.lastJobId)} title="Show details and recovery options">{label}</button>
                  : label && <span className={`notion-badge ${tone}`}>{label}</span>}
                <span className="notion-link-actions">
                  <button type="button" className={`notion-btn is-small${selected ? " is-active" : ""}`} aria-pressed={selected} onClick={() => onUpdate?.(target)} disabled={unavailable}>Update</button>
                  {target.notionPageUrl && <a className="notion-btn is-small is-ghost" href={target.notionPageUrl} target="_blank" rel="noreferrer noopener">Open</a>}
                  <span className="notion-menu">
                    <button type="button" className="notion-icon-btn" aria-label={`More actions for ${title}`} aria-haspopup="true" aria-expanded={menuFor === target.id} onClick={() => setMenuFor(menuFor === target.id ? "" : target.id)}>
                      <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="15.5" cy="10" r="1.5" /></svg>
                    </button>
                    <span className="notion-menu-pop" hidden={menuFor !== target.id}>
                      <button type="button" onClick={() => { setHistoryFor(historyFor === target.id ? "" : target.id); setMenuFor(""); }} aria-expanded={historyFor === target.id}>History</button>
                      <button type="button" className="is-danger" onClick={() => { setConfirm(target.id); setMenuFor(""); }} disabled={busy === target.id}>Remove link</button>
                    </span>
                  </span>
                </span>
              </div>
              {confirm === target.id && (
                <div className="notion-confirm">
                  <span>Remove the link to “{title}”? The Notion page stays exactly as it is; Sketchizi just stops updating it.</span>
                  <span className="notion-row-actions">
                    <button type="button" className="notion-btn is-small is-danger" onClick={() => remove(target)} disabled={busy === target.id}>Remove link</button>
                    <button type="button" className="notion-btn is-small" onClick={() => setConfirm("")}>Cancel</button>
                  </span>
                </div>
              )}
              {historyFor === target.id && <div className="notion-link-history"><NotionPublishingHistory targetId={target.id} /></div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
