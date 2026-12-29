/** Leaves a studio, at the left of its bar. Nothing is lost: the text is still there when it is opened again. */
export default function StudioBack({ studio, onClick, disabled = false }) {
  return (
    <button type="button" className="devops-back" onClick={onClick} disabled={disabled} aria-label={`Close ${studio}`} title="Back to the canvas">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
      <span>Canvas</span>
    </button>
  );
}
