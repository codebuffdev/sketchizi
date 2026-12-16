import { useEffect, useState } from "react";
import NotionDialogShell from "./NotionDialogShell.jsx";
import NotionDestinationPicker from "./NotionDestinationPicker.jsx";
import { notionClient } from "./notionClient.js";
import { createNotionLive } from "./notionLive.js";

const NOTION_URL = /^(https?:\/\/)?([a-z0-9-]+\.)?(notion\.so|notion\.site)\/|^[0-9a-f]{32}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Open from Notion": pick a shared page (or paste its link) and open it as a Markdown tab that stays in sync with
 * Notion. `onOpened({ title, markdown, notionLive })` creates the tab; a page that is already open is switched to.
 */
export default function NotionOpenDialog({ onClose, onOpened, isDarkTheme = true }) {
  const [connection, setConnection] = useState({ loading: true });
  const [link, setLink] = useState("");
  const [opening, setOpening] = useState(null); // page id being opened
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    notionClient.status(controller.signal)
      .then((status) => setConnection({ loading: false, ...status }))
      .catch((e) => { if (e?.name !== "AbortError") setConnection({ loading: false, error: e.message }); });
    return () => controller.abort();
  }, []);

  const open = async (pageId) => {
    if (!pageId || opening) return;
    setOpening(pageId);
    setError("");
    try {
      const opened = await notionClient.livePage(pageId);
      onOpened?.({ title: opened.title || "Untitled", markdown: opened.markdown || "", notionLive: createNotionLive(opened) });
      onClose?.();
    } catch (e) {
      setError(e?.message || "Could not open this page.");
    } finally {
      setOpening(null);
    }
  };

  const connected = connection.connected && !connection.needsReconnect;
  return (
    <NotionDialogShell
      title="Open from Notion"
      subtitle="Edit a Notion page in Sketchizi. Your edits are saved back to Notion, and changes made in Notion show up here."
      onClose={onClose}
      isDarkTheme={isDarkTheme}
      labelId="notion-open-title"
    >
      {connection.loading && <div className="notion-empty">Checking your Notion connection…</div>}
      {!connection.loading && connection.error && <div className="notion-alert is-error" role="alert">{connection.error}</div>}
      {!connection.loading && !connection.error && connection.configured === false && (
        <div className="notion-alert">The Notion integration is not set up on this Sketchizi server yet.</div>
      )}
      {!connection.loading && !connection.error && connection.configured !== false && !connected && (
        <div className="notion-section">
          <p className="notion-muted">{connection.needsReconnect ? "Notion authorization expired." : "Connect a Notion workspace to open its pages here."}</p>
          <button type="button" className="notion-btn is-primary" onClick={() => notionClient.connect()}>
            {connection.needsReconnect ? "Reconnect Notion" : "Connect Notion"}
          </button>
        </div>
      )}
      {connected && (
        <>
          <form className="notion-section nlive-open-link" onSubmit={(e) => { e.preventDefault(); if (NOTION_URL.test(link.trim())) open(link.trim()); else setError("Paste a link to a Notion page (notion.so/…)."); }}>
            <input className="notion-search" type="url" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setError(""); }}
              placeholder="Paste a Notion page link…" aria-label="Notion page link" />
            <button type="submit" className="notion-btn" disabled={!link.trim() || Boolean(opening)}>{opening === link.trim() ? "Opening…" : "Open"}</button>
          </form>
          {error && <div className="notion-alert is-error" role="alert">{error}</div>}
          <NotionDestinationPicker purpose="page" selectedId={opening || ""} onSelect={(page) => open(page.id)} />
          {opening && opening !== link.trim() && <div className="notion-muted" aria-live="polite">Opening the page…</div>}
          <p className="notion-muted nlive-open-note">
            Text, headings, lists, to-dos, quotes, callouts, code and tables can be edited here. Sub-pages, databases,
            toggles and columns are shown as “edit in Notion” placeholders and are never changed from Sketchizi.
          </p>
        </>
      )}
    </NotionDialogShell>
  );
}
