/** One line describing the account's Notion connection. */
export default function NotionConnectionStatus({ status, loading = false }) {
  if (loading) return <span className="notion-muted">Checking Notion connection…</span>;
  if (!status) return <span className="notion-muted">Notion status unavailable.</span>;
  if (!status.configured) return <span className="notion-badge">Not available on this server</span>;
  if (status.connected) {
    return (
      <span>
        <span className="notion-badge is-ok">Connected</span>{" "}
        {status.workspaceIcon && !String(status.workspaceIcon).startsWith("https://") ? `${status.workspaceIcon} ` : ""}
        <strong>{status.workspaceName || "Notion workspace"}</strong>
      </span>
    );
  }
  if (status.needsReconnect) return <span><span className="notion-badge is-warn">Reconnect needed</span> {status.workspaceName || ""}</span>;
  return <span className="notion-badge">Not connected</span>;
}
