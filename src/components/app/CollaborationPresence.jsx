import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

function initials(name) {
  const parts = String(name || "Guest").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "G";
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function ParticipantAvatar({ participant, compact = false }) {
  return (
    <span
      className={`collaboration-avatar ${compact ? "compact" : ""}`}
      style={{ "--presence-color": participant.color }}
      title={`${participant.displayName}${participant.status !== "connected" ? ` · ${participant.status}` : ""}`}
      aria-label={participant.displayName}
    >
      {initials(participant.displayName)}
    </span>
  );
}

const POPOVER_GAP = 8;
const VIEWPORT_MARGIN = 8;

export default function CollaborationPresence({ participants = [], selfId, activityLabel = "", role = null, onRevokeEditAccess }) {
  const [expanded, setExpanded] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState(null);
  const stackRef = useRef(null);
  const popoverRef = useRef(null);
  const joinedAt = (participant) => Number(participant.joinedAt || participant.connectedAt || participant.createdAt || 0);
  const ordered = [...participants].sort((a, b) => {
    const aHost = a.permission === "host" ? 1 : 0;
    const bHost = b.permission === "host" ? 1 : 0;
    if (aHost !== bHost) return bHost - aHost;
    const timeDifference = joinedAt(b) - joinedAt(a);
    if (timeDifference) return timeDifference;
    return a.participantId === selfId ? -1 : b.participantId === selfId ? 1 : String(a.displayName).localeCompare(String(b.displayName));
  });
  const connected = ordered.filter((participant) => participant.status === "connected");
  const disconnected = ordered.filter((participant) => participant.status !== "connected");
  const visible = connected.slice(0, 3);

  const positionPopover = useCallback(() => {
    const anchor = stackRef.current;
    const popup = popoverRef.current;
    if (!anchor || !popup || !document.documentElement.contains(anchor)) {
      setExpanded(false);
      return;
    }

    const anchorRect = anchor.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;

    let left = anchorRect.left;
    if (left + popupRect.width > viewportWidth - VIEWPORT_MARGIN) {
      left = anchorRect.right - popupRect.width;
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, viewportWidth - popupRect.width - VIEWPORT_MARGIN));

    let top = anchorRect.bottom + POPOVER_GAP;
    if (top + popupRect.height > viewportHeight - VIEWPORT_MARGIN) {
      top = anchorRect.top - popupRect.height - POPOVER_GAP;
    }
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, viewportHeight - popupRect.height - VIEWPORT_MARGIN));

    setPopoverStyle({ left, top });
  }, []);

  useLayoutEffect(() => {
    if (!expanded) {
      setPopoverStyle(null);
      return undefined;
    }
    positionPopover();
    return undefined;
  }, [expanded, positionPopover, ordered.length]);

  useEffect(() => {
    if (!expanded) return undefined;
    const reposition = () => positionPopover();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    const frame = requestAnimationFrame(reposition);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [expanded, positionPopover]);

  useEffect(() => {
    const closeOther = () => setExpanded(false);
    window.addEventListener("sketchizi:close-participant-popover", closeOther);
    return () => window.removeEventListener("sketchizi:close-participant-popover", closeOther);
  }, []);

  useEffect(() => {
    if (!expanded) return undefined;
    const onPointerDown = (event) => {
      if (stackRef.current?.contains(event.target) || popoverRef.current?.contains(event.target)) return;
      setExpanded(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [expanded]);

  const popover = expanded && typeof document !== "undefined"
    ? createPortal(
        <div
          ref={popoverRef}
          className="collaboration-participant-popover"
          role="list"
          aria-label="Participants"
          style={popoverStyle ? { left: popoverStyle.left, top: popoverStyle.top, visibility: "visible" } : { visibility: "hidden", left: 0, top: 0 }}
        >
          {connected.length > 0 && <div className="collaboration-participant-section-label">CONNECTED</div>}
          {connected.map((participant) => (
            <div className="collaboration-participant-row" role="listitem" key={participant.participantId}>
              <ParticipantAvatar participant={participant} />
              <div className="collaboration-participant-copy">
                <strong>{participant.displayName}{participant.participantId === selfId ? " (you)" : ""}</strong>
                <span>{participant.permission === "host" ? "Host" : participant.permission === "editor" ? "Editor" : "Viewer"}{participant.activity === "drawing" ? " · Drawing…" : participant.activity === "editing/moving" ? " · Editing / moving…" : participant.selectedElementIds?.length ? ` · Selected ${participant.selectedElementIds.length} object${participant.selectedElementIds.length === 1 ? "" : "s"}` : ""}</span>
              </div>
              {role === "host" && participant.participantId !== selfId && participant.permission === "editor" && <button type="button" className="collaboration-permission-action" onClick={() => onRevokeEditAccess?.(participant.participantId)}>Revoke</button>}
            </div>
          ))}
          {disconnected.length > 0 && <div className="collaboration-participant-section-label">DISCONNECTED</div>}
          {disconnected.map((participant) => (
            <div className="collaboration-participant-row is-disconnected" role="listitem" key={participant.participantId}>
              <ParticipantAvatar participant={participant} />
              <div className="collaboration-participant-copy"><strong>{participant.displayName}{participant.participantId === selfId ? " (you)" : ""}</strong><span>{participant.permission === "host" ? "Host" : participant.permission === "editor" ? "Editor" : "Viewer"} · {participant.status === "disconnected" ? "Disconnected" : "Reconnecting…"}</span></div>
            </div>
          ))}
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="collaboration-presence" aria-label="Collaboration participants">
      <button
        ref={stackRef}
        type="button"
        className="collaboration-avatar-stack"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-label={`${connected.length} connected ${connected.length === 1 ? "person" : "people"}`}
      >
        {visible.map((participant) => <ParticipantAvatar key={participant.participantId} participant={participant} compact />)}
        {connected.length > 3 ? <span className="collaboration-avatar-count">+{connected.length - 3}</span> : null}
      </button>
      {activityLabel && <span className="collaboration-activity" aria-live="polite">{activityLabel}</span>}
      {popover}
    </div>
  );
}
