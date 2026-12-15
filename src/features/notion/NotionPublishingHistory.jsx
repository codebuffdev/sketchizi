import { useEffect, useState } from "react";
import { notionClient } from "./notionClient.js";

const BADGE = { SUCCESS: "is-ok", PARTIAL: "is-warn", FAILED: "is-error" };

/** Lightweight publishing history: version, destination, time and status. */
export default function NotionPublishingHistory({ documentId, targetId = "", refreshKey = 0 }) {
  const [state, setState] = useState({ loading: true, items: [], error: "" });
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    notionClient.history({ documentId: targetId ? "" : documentId, targetId, limit: 20 })
      .then((items) => { if (!cancelled) setState({ loading: false, items: items || [], error: "" }); })
      .catch((error) => { if (!cancelled) setState({ loading: false, items: [], error: error.message }); });
    return () => { cancelled = true; };
  }, [documentId, targetId, refreshKey]);

  if (state.loading) return <div className="notion-muted">Loading history…</div>;
  if (state.error) return <div className="notion-alert is-error">{state.error}</div>;
  if (!state.items.length) return <div className="notion-muted">Not published yet.</div>;
  return (
    <ul className="notion-list">
      {state.items.map((item) => (
        <li key={item.id} className="notion-row">
          <span className={`notion-badge ${BADGE[item.status] || ""}`}>{item.status === "SUCCESS" ? "Published" : item.status === "PARTIAL" ? "Partial" : "Failed"}</span>
          <span className="notion-row-main">
            <span className="notion-row-title">Version {item.documentVersion} → {item.notionPageTitle || "Notion page"}</span>
            <span className="notion-row-sub">{item.publishedAt ? new Date(item.publishedAt).toLocaleString() : ""}{item.summary ? ` · ${item.summary}` : ""}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
