// Icon-only edit trigger at the top-right corner of a locked, directly-clicked Essential icon.
// Centered on the corner (28px circle, 14px outside each edge = -top-3.5 / -right-3.5), so it sits over the
// resize handle while visible. No text, no badge. It swallows its own pointer events so pressing it never
// reaches the canvas deselect handler.
const SIZE = 28;

export default function IconEditTrigger({ rect, onEdit }) {
  if (!rect) return null;
  const stop = (event) => event.stopPropagation();
  return (
    <button
      type="button"
      data-icon-appearance-ui="edit-trigger"
      className="ia-edit-trigger"
      aria-label="Edit icon appearance"
      style={{ position: "fixed", left: rect.left + rect.width - SIZE / 2, top: rect.top - SIZE / 2, width: SIZE, height: SIZE }}
      onPointerDown={stop}
      onPointerUp={stop}
      onMouseDown={stop}
      onClick={(event) => { event.stopPropagation(); onEdit?.(); }}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    </button>
  );
}
