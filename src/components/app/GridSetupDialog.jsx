import { useEffect, useRef, useState } from "react";
import { CANVAS_PATTERN_OPTIONS, PatternThumb, canvasPatternLabel } from "../../features/canvas/canvasPatterns.jsx";

// Sketchizi's own patterns, plus "Blank" (the pattern switched off).
const GRID_SETUP_OPTIONS = [
  ...CANVAS_PATTERN_OPTIONS.map(([value, label, description]) => ({ value, label, description })),
  { value: "blank", label: "Blank", description: "No pattern" },
];

/**
 * Shown once when a new Infinity tab opens. Each choice is previewed live on the
 * canvas behind the card; "Start Drawing" and "Browse templates" keep it, while the secondary button
 * and Escape restore the pattern the tab opened with.
 */
export default function GridSetupDialog({ initialStyle, initialEnabled, initialSnap, onPreview, onConfirm, onOpenTemplates }) {
  const initialChoice = initialEnabled ? initialStyle : "blank";
  const [choice, setChoice] = useState(initialChoice);
  const [snap, setSnap] = useState(Boolean(initialSnap));
  const cardRef = useRef(null);
  const optionRefs = useRef([]);

  const toGrid = (value) => (value === "blank"
    ? { style: initialStyle, enabled: false }
    : { style: value, enabled: true });

  const pick = (value) => {
    setChoice(value);
    onPreview?.(toGrid(value));
  };
  const confirm = () => onConfirm?.({ ...toGrid(choice), snap });
  const keepInitial = () => onConfirm?.({ ...toGrid(initialChoice), snap: Boolean(initialSnap) });
  const keepLabel = initialChoice === "blank" ? "Blank" : canvasPatternLabel(initialChoice);

  useEffect(() => {
    const index = Math.max(0, GRID_SETUP_OPTIONS.findIndex((option) => option.value === initialChoice));
    optionRefs.current[index]?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape is caught at the window in the capture phase: the canvas listens for it
  // too and would otherwise swallow it before it reaches the card.
  const keepInitialRef = useRef(keepInitial);
  keepInitialRef.current = keepInitial;
  useEffect(() => {
    const onEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      keepInitialRef.current();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, []);

  const onKeyDown = (event) => {
    if (event.key === "Tab") {
      // Keep focus inside the card while it is open.
      const focusable = Array.from(cardRef.current?.querySelectorAll("button:not([disabled])") || []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      return;
    }
    const index = optionRefs.current.indexOf(document.activeElement);
    if (index === -1) return;
    let next = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % GRID_SETUP_OPTIONS.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + GRID_SETUP_OPTIONS.length) % GRID_SETUP_OPTIONS.length;
    if (next === null) return;
    event.preventDefault();
    optionRefs.current[next]?.focus();
    pick(GRID_SETUP_OPTIONS[next].value);
  };

  return (
    <div className="grid-setup-layer" role="presentation">
      <section
        ref={cardRef}
        className="grid-setup-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="grid-setup-title"
        aria-describedby="grid-setup-subtitle"
        onKeyDown={onKeyDown}
      >
        <div className="grid-setup-eyebrow"><span aria-hidden="true">✦</span> New Canvas · Grid Setup</div>
        <h2 id="grid-setup-title" className="grid-setup-title">Choose a grid style</h2>
        <p id="grid-setup-subtitle" className="grid-setup-subtitle">Select your background pattern to get started.</p>

        <div className="grid-setup-options" role="radiogroup" aria-label="Background pattern">
          {GRID_SETUP_OPTIONS.map((option, index) => {
            const active = choice === option.value;
            return (
              <button
                key={option.value}
                ref={(node) => { optionRefs.current[index] = node; }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                title={option.description}
                className={`grid-setup-option${active ? " is-active" : ""}`}
                onClick={() => pick(option.value)}
              >
                {active && (
                  <span className="grid-setup-check" aria-hidden="true">
                    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.6 6.4 2.2 2.2 4.6-5" /></svg>
                  </span>
                )}
                <PatternThumb kind={option.value} size={44} />
                <strong>{option.label}</strong>
              </button>
            );
          })}
        </div>

        <button type="button" className="grid-setup-templates" onClick={() => { confirm(); onOpenTemplates?.(); }}>
          Browse templates
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>

        <div className="grid-setup-footer">
          <button
            type="button"
            role="checkbox"
            aria-checked={snap}
            className={`grid-setup-snap${snap ? " is-on" : ""}`}
            onClick={() => setSnap((value) => !value)}
            title="Snap objects to the grid while drawing"
          >
            <span className="grid-setup-snap-box" aria-hidden="true">
              {snap && <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.6 6.4 2.2 2.2 4.6-5" /></svg>}
            </span>
            Snap to grid
          </button>
          <div className="grid-setup-actions">
            <button type="button" className="grid-setup-secondary" onClick={keepInitial}>Use {keepLabel}</button>
            <button type="button" className="grid-setup-primary" onClick={confirm}>Start Drawing</button>
          </div>
        </div>
      </section>
    </div>
  );
}
