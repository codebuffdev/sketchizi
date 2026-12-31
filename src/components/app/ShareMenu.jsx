import { useState } from "react";
import { NOTION_PUBLISH_EVENT } from "../../features/notion/NotionTabButton.jsx";
import { inviteLinks } from "./inviteLinks.js";
import { BarIcon, BarPopover, PanelHead, PanelRow } from "./barParts.jsx";

export const END_SESSION_EVENT = "sketchizi:end-session";

/** The session that runs: its link, who may do what, and the way out. */
function Live({ session, close }) {
  const [copied, setCopied] = useState("");
  const { link, name, isHost } = session;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied("Copied"); } catch { setCopied("Copy it by hand"); }
  };
  return (
    <div className="ob-group ob-live">
      <strong className="ob-title">You are live</strong>
      {isHost ? <>
        <p>Anyone with this link can join.</p>
        <div className="ob-field"><input readOnly value={link} aria-label="Link to this session" onFocus={(event) => event.currentTarget.select()} /><button type="button" className="ob-gold" onClick={copy}><span role="status">{copied || "Copy"}</span></button></div>
        <div className="ob-three">{inviteLinks(link, name).map(([label, open]) => <button key={label} type="button" className="ob-plain" aria-label={`Share through ${label}`} onClick={open}>{label}</button>)}</div>
        <p>People who join can look. They ask you when they want to edit.</p>
      </> : <p>You joined someone else’s session.</p>}
      <button type="button" className="ob-plain is-danger ob-end" onClick={() => { close(); window.dispatchEvent(new CustomEvent(END_SESSION_EVENT)); }}>{isHost ? "End the session" : "Leave the session"}</button>
    </div>
  );
}

/** The one gold button: draw together, or get the open tab out of Sketchizi. `session` is there while one runs. */
export default function ShareMenu({ onOpen, session, starting, signedOut, tasksOnly = false, onStart, canPublish, onExport, exportShortcut, onDownload, download }) {
  return (
    <BarPopover name="share" label="Share" panelLabel="Share" panelClassName="ob-share-panel" onOpen={onOpen} button={<><BarIcon name="people" /><span>{session ? "Live" : "Share"}</span></>}>
      {(close) => <>
        {session ? <Live session={session} close={close} /> : tasksOnly ? (
          <div className="ob-group ob-live"><strong className="ob-title">Your tasks are only yours</strong><p>Open a canvas, notebook, board or network to share it live.</p></div>
        ) : (
          <div className="ob-group ob-live">
            <strong className="ob-title">Work together, live</strong>
            <p>{signedOut ? "Sign in first, then send a link. People see each change as it happens." : "Send a link to this tab. People see each change as it happens, and nothing is changed without you."}</p>
            <button type="button" className="ob-gold ob-wide" disabled={starting} aria-label={starting ? "Creating collaboration" : "Collab"} onClick={() => { close(); onStart?.(); }}>{starting ? "Starting…" : "Start a live session"}</button>
          </div>
        )}
        {(onExport || canPublish || onDownload) && <div className="ob-group">
          <PanelHead>Send a copy</PanelHead>
          {onExport && <PanelRow icon="picture" label="Export as image or Markdown" hint={exportShortcut} aria-label="Export studio" onClick={() => { close(); onExport(); }} />}
          {canPublish && <PanelRow icon="notion" label="Save to Notion" aria-label="Save to Notion" data-testid="topbar-save-to-notion" onClick={() => { close(); window.dispatchEvent(new CustomEvent(NOTION_PUBLISH_EVENT)); }} />}
          {download}
        </div>}
      </>}
    </BarPopover>
  );
}
