import { forwardRef } from "react";
import CollaborationShare from "../app/CollaborationShare";
import { useOneBar } from "../../features/hud/useOneBar.js";
import PersonAvatar from "./PersonAvatar.jsx";
import { inJoinOrder } from "./SessionPeople.jsx";

const SHOWN = 4;
const countText = (count) => (count > 99 ? "99+" : count);

/** The shared session in the top bar: who is there, the chat, and the invite. */
const SessionControls = forwardRef(function SessionControls({
  status, participants, role, permission, requestState, requestCount, unreadCount, panel, onToggle, onAskToEdit, link, sessionName, showToast,
}, ref) {
  const people = inJoinOrder(participants).filter((person) => person.status === "connected");
  const shown = people.length > SHOWN ? people.slice(0, SHOWN - 1) : people;
  const oneBar = useOneBar(); // there the link is under Share
  const isPending = requestState === "pending";
  return (
    <>
      {permission === "viewer" && (
        <button type="button" className="session-ask" disabled={isPending || status !== "connected"} onClick={onAskToEdit} title={isPending ? "Waiting for the host" : "You can only view. Ask the host to let you edit"}>{isPending ? "Asked to edit" : "Ask to edit"}</button>
      )}
      <div className={`session-group is-${status}`} ref={ref} role="group" aria-label="Collaboration controls">
        <button
          type="button"
          className="session-faces"
          onClick={() => onToggle("people")}
          aria-expanded={panel === "people"}
          aria-label={`${people.length} ${people.length === 1 ? "person" : "people"} in this session${requestCount ? `, ${requestCount} asking to edit` : ""}`}
          title={status === "connected" ? sessionName || "People" : "Reconnecting…"}
        >
          {shown.map((person) => <PersonAvatar key={person.participantId} name={person.displayName} color={person.color} letter />)}
          {people.length > shown.length && <span className="session-more">+{people.length - shown.length}</span>}
          {requestCount > 0 && <b className="session-badge">{countText(requestCount)}</b>}
        </button>
        <button type="button" onClick={() => onToggle("chat")} aria-expanded={panel === "chat"} aria-label={`Chat${unreadCount ? `, ${unreadCount} unread` : ""}`} title="Chat">
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.5 7.2L4 20l.9-4.2A8 8 0 1 1 20 12z" /></svg>
          {unreadCount > 0 && <b className="session-badge">{countText(unreadCount)}</b>}
        </button>
        {role === "host" && !oneBar && <CollaborationShare link={link} sessionName={sessionName} showToast={showToast} onOpen={() => onToggle("")} />}
      </div>
    </>
  );
});

export default SessionControls;
