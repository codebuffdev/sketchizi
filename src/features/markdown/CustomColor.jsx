import { useState } from "react";
import SpectrumPicker from "../../components/app/textDock/SpectrumPicker.jsx";

/*
 * "Custom colour" row for the Markdown colour menus. The spectrum picker is built from pointer events on
 * non-focusable elements, so choosing a colour never pulls focus (and the text selection) out of the editor.
 * Drag to preview, then Apply; recently used custom colours are one click away.
 */
const RECENT_KEY = "sketchizi.markdown.recentColors";
const HEX = /^#[0-9a-f]{6}$/;

const readRecent = () => {
  try {
    const list = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list.filter((c) => typeof c === "string" && HEX.test(c)).slice(0, 8) : [];
  } catch { return []; }
};
const writeRecent = (list) => { try { window.localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* private mode: keep going */ } };

export default function CustomColor({ kind, onApply }) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(kind === "bg" ? "#fde68a" : "#2563eb");
  const [recent, setRecent] = useState(readRecent);
  const keep = (event) => event.preventDefault();
  const label = kind === "bg" ? "background" : "text";

  const apply = (value) => {
    const color = String(value).toLowerCase();
    if (!HEX.test(color)) return;
    const next = [color, ...recent.filter((c) => c !== color)].slice(0, 8);
    setRecent(next);
    writeRecent(next);
    onApply(color);
  };

  return (
    <div className="mdt-custom-color" onMouseDown={keep}>
      <button type="button" className={`mdt-custom-btn${open ? " is-open" : ""}`} aria-expanded={open} onMouseDown={keep} onClick={() => setOpen((v) => !v)} title={`Pick any ${label} color`}>
        <span className="mdt-custom-chip" aria-hidden="true" />
        <span>Custom {label} color</span>
      </button>
      {open && (
        <div className="mdt-custom-pop">
          <SpectrumPicker value={hex} onChange={setHex} />
          <button type="button" className="mdt-custom-apply" onMouseDown={keep} onClick={() => apply(hex)}>Apply {hex.toUpperCase()}</button>
        </div>
      )}
      {recent.length > 0 && (
        <div className="mdt-custom-recent" aria-label={`Recent ${label} colors`}>
          {recent.map((color) => (
            <button key={color} type="button" style={{ background: color }} title={color.toUpperCase()} aria-label={`Use ${color}`} onMouseDown={keep} onClick={() => apply(color)} />
          ))}
        </div>
      )}
    </div>
  );
}
