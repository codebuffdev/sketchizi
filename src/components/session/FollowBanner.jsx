import { createPortal } from "react-dom";

/** While following: a frame in that person's colour, and the way out. */
export default function FollowBanner({ person, onStop }) {
  return createPortal(
    <div className="session-follow" style={{ "--person": person.color }}>
      <div className="session-follow-pill" role="status"><span>Following {person.displayName}</span><button type="button" onClick={onStop}>Stop</button></div>
    </div>,
    document.querySelector(".app") || document.body,
  );
}
