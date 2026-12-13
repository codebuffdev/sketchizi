import { useEffect, useRef, useState } from "react";
import { DEFAULT_PRIMARY_COLOR, DEFAULT_SECONDARY_COLOR, ICON_COLOR_SWATCHES, normalizeHexColor } from "../../features/icon-library/styling/iconStylePresets.js";
import { OPACITY_PRESETS, STROKE_WIDTH_MAX, STROKE_WIDTH_MIN, STROKE_WIDTH_PRESETS, activeOpacityPreset, activeStrokeWidthPreset, colorPatch, inspectorLayout, mixedSelectionBanner, modePatch, parseHexInput, quickTintPatch, shownStrokeWidth, strokeWidthPatch, swapPatch } from "../../features/icon-library/styling/iconInspectorModel.js";
import "../../styles/icon-appearance.css";

const MODES = [
  ["original", "Original", "Keep the original artwork"],
  ["monochrome", "Mono", "Monochrome: one color for the whole icon"],
  ["duotone", "Duotone", "Fill and stroke in two colors"],
];

const Glyph = ({ children, size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

function ModeGlyph({ mode }) {
  if (mode === "original") return <Glyph><circle cx="12" cy="12" r="8" /><path d="M8 12h8" /></Glyph>;
  if (mode === "monochrome") return <Glyph><circle cx="12" cy="12" r="8" fill="currentColor" /></Glyph>;
  return <Glyph><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" /></Glyph>;
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the legacy path */ }
  try {
    const area = document.createElement("textarea");
    area.value = text; area.setAttribute("readonly", ""); area.style.position = "fixed"; area.style.opacity = "0";
    document.body.appendChild(area); area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch { return false; }
}

function ColorControl({ label, value, fallback, disabled, onCommit }) {
  const shown = value || fallback;
  const [draft, setDraft] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  const [copied, setCopied] = useState(false);
  const pickerRef = useRef(null);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  useEffect(() => { setDraft(shown); setInvalid(false); }, [shown]);
  useEffect(() => {
    // React's onChange fires continuously while dragging in the picker; commit once, on the native change event.
    const input = pickerRef.current;
    if (!input) return undefined;
    const handler = () => { const hex = normalizeHexColor(input.value); if (hex) commitRef.current(hex); };
    input.addEventListener("change", handler);
    return () => input.removeEventListener("change", handler);
  }, []);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  const commitDraft = () => {
    const parsed = parseHexInput(draft);
    if (!parsed.ok) { setInvalid(true); return false; }
    setInvalid(false);
    if (parsed.hex !== value) onCommit(parsed.hex);
    else setDraft(parsed.hex);
    return true;
  };

  return (
    <section className="ia-section" aria-label={label}>
      <div className="ia-label">{label}</div>
      <div className="ia-color-row">
        <label className="ia-current" style={{ background: shown }} title={`${label} picker`}>
          <span className="ia-sr-only">{label} custom color picker</span>
          <input ref={pickerRef} type="color" disabled={disabled} aria-label={`${label} custom color picker`} value={normalizeHexColor(draft) || fallback} onChange={(event) => setDraft(event.target.value)} />
          <Glyph size={12}><path d="m2 22 1-1h3l9-9" /><path d="M3 21v-3l9-9" /><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" /></Glyph>
        </label>
        <input
          type="text" className={`ia-hex${invalid ? " is-invalid" : ""}`} disabled={disabled} aria-label={`${label} hex value`}
          aria-invalid={invalid} aria-describedby={invalid ? `${label.replace(/\W+/g, "-")}-hex-error` : undefined}
          spellCheck={false} maxLength={7} value={draft}
          onChange={(event) => { setDraft(event.target.value); setInvalid(false); }}
          onBlur={() => { if (!commitDraft()) { setDraft(shown); setInvalid(false); } }}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); commitDraft(); }
            else if (event.key === "Escape" && (invalid || draft !== shown)) { event.stopPropagation(); setDraft(shown); setInvalid(false); }
          }}
        />
        <button
          type="button" className="ia-icon-button" disabled={disabled} aria-label={`Copy ${label} hex`} title={copied ? "Copied" : "Copy color"}
          onClick={async () => { if (await copyText(shown)) setCopied(true); }}
        >
          {copied
            ? <Glyph><path d="m5 12 4.5 4.5L19 7" /></Glyph>
            : <Glyph><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></Glyph>}
        </button>
      </div>
      {invalid && <div id={`${label.replace(/\W+/g, "-")}-hex-error`} className="ia-error" role="alert">Enter a hex color like #10b981</div>}
      <div className="ia-swatches" role="group" aria-label={`${label} presets`}>
        {ICON_COLOR_SWATCHES.map((color) => (
          <button
            key={color} type="button" disabled={disabled} className={`ia-swatch${value === color ? " is-selected" : ""}`}
            style={{ background: color }} aria-label={`${label} ${color}`} aria-pressed={value === color} title={color} onClick={() => onCommit(color)}
          />
        ))}
      </div>
    </section>
  );
}

function OpacityControl({ opacity, busy, onCommit }) {
  const [draft, setDraft] = useState(opacity);
  useEffect(() => { setDraft(opacity); }, [opacity]);
  const commit = (value = draft) => { if (value !== opacity) onCommit(value); };
  const preset = activeOpacityPreset(draft);
  return (
    <section className="ia-section" aria-label="Opacity">
      <div className="ia-label-row"><span className="ia-label">Opacity</span><output className="ia-value" aria-live="polite">{draft}%</output></div>
      <input
        type="range" className="ia-range" style={{ "--ia-fill": `${draft}%` }} aria-label="Icon opacity" min="0" max="100" step="1" value={draft} disabled={busy}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()}
      />
      <div className="ia-presets" role="group" aria-label="Opacity presets">
        {OPACITY_PRESETS.map((value) => (
          <button key={value} type="button" disabled={busy} className={`ia-chip${preset === value ? " is-selected" : ""}`} aria-pressed={preset === value}
            onClick={() => { setDraft(value); commit(value); }}>{value}%</button>
        ))}
      </div>
    </section>
  );
}

function StrokeWidthControl({ width, busy, onCommit }) {
  const [draft, setDraft] = useState(width);
  useEffect(() => { setDraft(width); }, [width]);
  const commit = (value = draft) => { if (value !== width) onCommit(value); };
  const preset = activeStrokeWidthPreset(draft);
  return (
    <section className="ia-section" aria-label="Stroke width">
      <div className="ia-label-row"><span className="ia-label">Stroke width</span><output className="ia-value" aria-live="polite">{draft}</output></div>
      <input
        type="range" className="ia-range" style={{ "--ia-fill": `${((draft - STROKE_WIDTH_MIN) / (STROKE_WIDTH_MAX - STROKE_WIDTH_MIN)) * 100}%` }}
        aria-label="Icon stroke width" min={STROKE_WIDTH_MIN} max={STROKE_WIDTH_MAX} step="0.25" value={draft} disabled={busy}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()}
      />
      <div className="ia-presets" role="group" aria-label="Stroke width presets">
        {STROKE_WIDTH_PRESETS.map((value) => (
          <button key={value} type="button" disabled={busy} className={`ia-chip${preset === value ? " is-selected" : ""}`} aria-pressed={preset === value}
            onClick={() => { setDraft(value); commit(value); }}>{value}</button>
        ))}
      </div>
    </section>
  );
}

/**
 * Icon Appearance inspector body: header, three styling modes, mode-specific controls, eligibility footer.
 * It renders only for Essential and Sketch icons (the dock offers it only when the selection has such targets),
 * and only draws the controls the active mode needs. The dock supplies the floating shell and position.
 */
export default function IconAppearancePanel({ appearance, onDone }) {
  const { style, capabilities, message, busy, apply, reset, targetCount } = appearance;
  const layout = inspectorLayout(style.mode, style.opacity);
  const supports = (mode) => mode === "original" || (mode === "monochrome" ? capabilities.monochrome : capabilities.duotone);
  const activeModeRef = useRef(null);
  useEffect(() => { activeModeRef.current?.focus({ preventScroll: true }); }, []);
  const many = targetCount > 1;
  const banner = mixedSelectionBanner(targetCount, appearance.ignoredCount);
  const note = message || (capabilities.partial ? "Some selected icons can't be recolored and keep their original artwork." : (!capabilities.monochrome ? capabilities.reason : ""));

  return (
    <div className="icon-appearance" aria-busy={busy}>
      <header className="ia-header">
        <div className="ia-heading">
          <h2 className="ia-title">Icon Appearance</h2>
          <p className="ia-subtitle">{many ? `Style ${targetCount} selected icons` : "Style your selected icon"}</p>
        </div>
        <div className="ia-header-actions">
          <button type="button" className="ia-icon-button" disabled={busy} aria-label="Reset to original" title="Reset to original" onClick={reset}>
            <Glyph><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></Glyph>
          </button>
          {onDone && (
            <button type="button" className="ia-done" aria-label="Done" title="Done (Esc)" onClick={onDone}>
              <Glyph size={12}><path d="m5 12.5 4.5 4.5L19 7.5" /></Glyph>
              <span>Done</span>
            </button>
          )}
        </div>
      </header>

      <div className="ia-modes" role="tablist" aria-label="Icon styling mode">
        {MODES.map(([mode, label, hint]) => (
          <button
            key={mode} type="button" role="tab" ref={style.mode === mode ? activeModeRef : undefined} disabled={busy || !supports(mode)}
            className={`ia-mode${style.mode === mode ? " is-selected" : ""}`} aria-selected={style.mode === mode}
            title={supports(mode) ? hint : (capabilities.reason || "Not available for this artwork")}
            onClick={() => { if (style.mode !== mode) apply(modePatch(style, mode)); }}
          ><ModeGlyph mode={mode} /><span>{label}</span></button>
        ))}
      </div>

      {banner && <p className="ia-banner" role="status">{banner}</p>}

      {layout.quickTint && (
        <section className="ia-section" aria-label="Quick tint">
          <div className="ia-label">Quick tint (1-click apply)</div>
          <div className="ia-quick" role="group" aria-label="Quick tint colors">
            {ICON_COLOR_SWATCHES.map((color) => (
              <button
                key={color} type="button" disabled={busy || !capabilities.monochrome} className="ia-swatch" style={{ background: color }}
                aria-label={`Tint ${color}`} title={color} onClick={() => apply(quickTintPatch(color))}
              />
            ))}
          </div>
        </section>
      )}

      {layout.primary && (
        <ColorControl label={layout.secondary ? "Primary Color" : "Color"} value={style.primaryColor} fallback={DEFAULT_PRIMARY_COLOR} disabled={busy || !capabilities.monochrome}
          onCommit={(color) => apply(colorPatch(style, "primary", color))} />
      )}
      {layout.swap && (
        <div className="ia-divider">
          <button type="button" className="ia-swap" disabled={busy} aria-label="Swap primary and secondary colors" title="Swap primary and secondary colors" onClick={() => apply(swapPatch(style))}>
            <Glyph size={12}><path d="M7 4 3 8l4 4" /><path d="M3 8h14" /><path d="m17 20 4-4-4-4" /><path d="M21 16H7" /></Glyph>
            <span>Swap</span>
          </button>
        </div>
      )}
      {layout.secondary && (
        <ColorControl label="Secondary Color" value={style.secondaryColor} fallback={DEFAULT_SECONDARY_COLOR} disabled={busy || !capabilities.duotone}
          onCommit={(color) => apply(colorPatch(style, "secondary", color))} />
      )}
      {appearance.supportsStrokeWidth && (
        <StrokeWidthControl width={shownStrokeWidth(style)} busy={busy || !capabilities.monochrome}
          onCommit={(value) => { const patch = strokeWidthPatch(style, value); if (patch) apply(patch); }} />
      )}
      {layout.opacity && <OpacityControl opacity={style.opacity} busy={busy} onCommit={(value) => apply({ opacity: value })} />}

      {note && <p className="ia-note" role="status">{note}</p>}

      <footer className="ia-footer">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>
        <span>{many ? "These icons support color customization" : "This icon supports color customization"}</span>
        <span className="ia-badge">{appearance.librarySource || "Essential"}</span>
      </footer>
    </div>
  );
}
