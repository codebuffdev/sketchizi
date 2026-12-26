import { useEffect, useRef } from "react";
import PersonAvatar from "./PersonAvatar.jsx";
import SessionPanel from "./SessionPanel.jsx";

const ROLES = { host: "host", editor: "can edit", viewer: "can view" };

/** The host first, then in the order people came. */
export const inJoinOrder = (participants) => [...participants].sort((a, b) => (b.permission === "host") - (a.permission === "host") || a.joinedAt - b.joinedAt);

function describe(person) {
  if (person.status !== "connected") return "lost connection";
  if (person.typing) return "typing";
  if (person.activity === "drawing") return "drawing";
  if (person.activity === "editing/moving") return "editing";
  return "";
}

export default function SessionPeople({
  anchorRef, onClose, sessionName, participants, selfId, role, permission, requestState, requests, followedId,
  onDecide, onAskToEdit, onStopEditing, onGoTo, onFollow, onStopFollowing, onCopyLink, onLeave, endedCount = 0, onOpenEnded,
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onPointerDown = (event) => { if (!event.target.closest?.(".session-panel, .session-group")) closeRef.current(); };
    const onKeyDown = (event) => { if (event.key === "Escape") { event.stopPropagation(); closeRef.current(); } };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const asking = new Set(requests.map((request) => request.participantId));
  const people = inJoinOrder(participants);
  const connected = people.filter((person) => person.status === "connected").length;
  return (
    <SessionPanel anchorRef={anchorRef} className="session-people" label="People in this session">
      <header className="session-panel-head">
        <strong title={sessionName}>{sessionName || "Shared session"}</strong>
        <small>{connected} {connected === 1 ? "person" : "people"}</small>
        <button type="button" className="session-close" onClick={onClose} aria-label="Close people">×</button>
      </header>
      <ul className="session-list">
        {requests.map((request) => {
          const person = participants.find((item) => item.participantId === request.participantId);
          return (
            <li key={request.participantId} className="session-person is-asking">
              <PersonAvatar name={request.displayName} color={person?.color} />
              <span className="session-person-name"><b>{request.displayName}</b><small>wants to edit</small></span>
              <button type="button" className="session-button" onClick={() => onDecide(request.participantId, "deny")} aria-label={`Do not let ${request.displayName} edit`}>No</button>
              <button type="button" className="session-button is-primary" onClick={() => onDecide(request.participantId, "approve")} aria-label={`Allow ${request.displayName} to edit`}>Allow</button>
            </li>
          );
        })}
        {people.filter((person) => !asking.has(person.participantId)).map((person) => {
          const isSelf = person.participantId === selfId;
          const isHere = person.status === "connected";
          const doing = isSelf ? "" : describe(person);
          const isFollowed = person.participantId === followedId;
          return (
            <li key={person.participantId} className={`session-person${isHere ? "" : " is-away"}${isFollowed ? " is-followed" : ""}`}>
              <PersonAvatar name={person.displayName} color={person.color} away={!isHere} />
              <span className="session-person-name"><b>{person.displayName}{isSelf && <i>you</i>}</b>{doing && <small>{doing}</small>}</span>
              <small className="session-person-role">{ROLES[person.permission]}</small>
              {!isSelf && isHere && (
                <span className="session-person-actions">
                  {role === "host" && person.permission === "editor" && (
                    <button type="button" className="session-button is-icon" onClick={() => onStopEditing(person.participantId)} aria-label={`Make ${person.displayName} view-only`} title="Make view-only">
                      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m4 20 1-4 9.5-9.5 3 3L8 19l-4 1ZM16 5l1.5-1.5 3 3L19 8M4 4l16 16" /></svg>
                    </button>
                  )}
                  <button type="button" className="session-button" onClick={() => onGoTo(person.participantId)} aria-label={`Go to ${person.displayName}`}>Go to</button>
                  <button type="button" className="session-button" onClick={() => (isFollowed ? onStopFollowing() : onFollow(person.participantId))} aria-label={isFollowed ? `Stop following ${person.displayName}` : `Follow ${person.displayName}`}>{isFollowed ? "Stop" : "Follow"}</button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {permission === "viewer" && requestState === "denied" && (
        <p className="session-note">The host said no to editing. <button type="button" onClick={onAskToEdit}>Ask again</button></p>
      )}
      {endedCount > 0 && <p className="session-note"><button type="button" onClick={onOpenEnded}>Unsent messages from ended sessions ({endedCount})</button></p>}
      <footer className="session-panel-foot">
        <button type="button" className="session-button" onClick={onCopyLink}>Copy link</button>
        <button type="button" className="session-button is-danger" onClick={onLeave}>{role === "host" ? "End session" : "Leave"}</button>
      </footer>
    </SessionPanel>
  );
}
