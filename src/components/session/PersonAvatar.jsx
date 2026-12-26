function initials(name) {
  const parts = String(name || "Guest").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => [...part][0].toUpperCase()).join("") || "G";
}

/** `letter`: only the first one, for avatars that overlap. */
export default function PersonAvatar({ name, color, letter = false, away = false }) {
  const text = initials(name);
  return <span className={`session-avatar${away ? " is-away" : ""}`} style={{ "--person": color }} aria-hidden="true">{letter ? [...text][0] : text}</span>;
}
