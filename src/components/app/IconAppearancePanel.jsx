import { useEffect, useRef, useState } from "react";
import { DEFAULT_PRIMARY_COLOR, DEFAULT_SECONDARY_COLOR, ICON_COLOR_SWATCHES, normalizeHexColor } from "../../features/icon-library/styling/iconStylePresets.js";
import "../../styles/icon-appearance.css";

const MODES = [["original", "Original"], ["monochrome", "Monochrome"], ["duotone", "Duotone"]];

function ColorField({ label, value, fallback, disabled, onCommit }) {
  const [draft, setDraft] = useState(value || fallback);
  const inputRef = useRef(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  useEffect(() => { setDraft(value || fallback); }, [value, fallback]);
  useEffect(() => {
    // React's onChange fires continuously while dragging in the picker; commit once, on the native change event.
    const input = inputRef.current;
    if (!input) return undefined;
    const handler = () => { const hex = normalizeHexColor(input.value); if (hex) commitRef.current(hex); };
    input.addEventListener("change", handler);
    return () => input.removeEventListener("change", handler);
  }, []);
  return (
    <div className="icon-appearance-section">
      <div className="format-option-label">{label}</div>
      <div className="format-option-row icon-appearance-swatches">
        {ICON_COLOR_SWATCHES.map((color) => (
          <button key={color} type="button" disabled={disabled} className={`icon-appearance-swatch${value === color ? " is-selected" : ""}`} style={{ background: color }} aria-label={`${label} ${color}`} title={color} onClick={() => onCommit(color)} />
        ))}
      </div>
      <div className="icon-appearance-color-row">
        <input ref={inputRef} type="color" disabled={disabled} aria-label={`${label} picker`} value={normalizeHexColor(draft) || fallback} onChange={(event) => setDraft(event.target.value)} />
        <input
          type="text" className="icon-appearance-hex" disabled={disabled} aria-label={`${label} hex value`} spellCheck={false} maxLength={7}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => { const hex = normalizeHexColor(draft); if (hex && hex !== value) onCommit(hex); else setDraft(value || fallback); }}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        />
      </div>
    </div>
  );
}

/** Icon Appearance group: colour mode, primary / secondary colour, opacity, reset. */
export default function IconAppearancePanel({ appearance }) {
  const { style, capabilities, message, busy, apply, reset, targetCount } = appearance;
  const [draftOpacity, setDraftOpacity] = useState(style.opacity);
  useEffect(() => { setDraftOpacity(style.opacity); }, [style.opacity]);
  const supports = (mode) => mode === "original" || (mode === "monochrome" ? capabilities.monochrome : capabilities.duotone);
  const commitOpacity = () => { if (draftOpacity !== style.opacity) apply({ opacity: draftOpacity }); };
  const chooseMode = (mode) => apply({
    mode,
    primaryColor: mode === "original" ? style.primaryColor : (style.primaryColor || DEFAULT_PRIMARY_COLOR),
    secondaryColor: mode === "duotone" ? (style.secondaryColor || DEFAULT_SECONDARY_COLOR) : style.secondaryColor,
  });
  return (
    <div className="icon-appearance" aria-busy={busy}>
      <div className="format-option-section">
        <div className="format-option-label">Color mode{targetCount > 1 ? ` (${targetCount} icons)` : ""}</div>
        <div className="format-option-row" role="group" aria-label="Icon color mode">
          {MODES.map(([mode, label]) => (
            <button
              key={mode} type="button" disabled={busy || !supports(mode)}
              className={`format-option-button${style.mode === mode ? " is-selected" : ""}`}
              aria-pressed={style.mode === mode}
              title={supports(mode) ? label : (capabilities.reason || "Not available for this artwork")}
              onClick={() => chooseMode(mode)}
            >{label}</button>
          ))}
        </div>
      </div>
      <ColorField label="Primary color (fill)" value={style.primaryColor} fallback={DEFAULT_PRIMARY_COLOR} disabled={busy || !capabilities.monochrome}
        onCommit={(color) => apply({ mode: style.mode === "original" ? "monochrome" : style.mode, primaryColor: color })} />
      <ColorField label="Secondary color (stroke)" value={style.secondaryColor} fallback={DEFAULT_SECONDARY_COLOR} disabled={busy || !capabilities.duotone}
        onCommit={(color) => apply({ mode: "duotone", primaryColor: style.primaryColor || DEFAULT_PRIMARY_COLOR, secondaryColor: color })} />
      <div className="format-option-section">
        <div className="format-option-label">Opacity ({draftOpacity}%)</div>
        <div className="format-opacity-control">
          <input
            type="range" aria-label="Icon opacity" min="0" max="100" step="1" value={draftOpacity} disabled={busy}
            onChange={(event) => setDraftOpacity(Number(event.target.value))}
            onPointerUp={commitOpacity} onKeyUp={commitOpacity} onBlur={commitOpacity}
          />
          <span>{draftOpacity}%</span>
        </div>
      </div>
      {(!capabilities.monochrome || capabilities.partial || message) && (
        <p className="icon-appearance-note" role="status">
          {message || (capabilities.partial ? "Some selected icons can't be recoloured and keep their original artwork." : capabilities.reason)}
        </p>
      )}
      <button type="button" className="format-option-button icon-appearance-reset" disabled={busy} onClick={reset}>Reset to original</button>
    </div>
  );
}
