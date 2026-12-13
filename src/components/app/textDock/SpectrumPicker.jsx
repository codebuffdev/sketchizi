import { useEffect, useRef, useState } from "react";
import { hexToHsv, hsvToHex } from "./colorMath.js";

// Saturation/value square + hue strip, driven by pointer events on non-focusable elements so that
// picking a color never moves focus out of the text editor (a native <input type="color"> would).
function useDrag(onMove, onEnd) {
  const ref = useRef(null);
  const handle = (event) => {
    const box = ref.current.getBoundingClientRect();
    onMove(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)));
  };
  return {
    ref,
    onPointerDown: (event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); handle(event); },
    onPointerMove: (event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) handle(event); },
    onPointerUp: (event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { handle(event); event.currentTarget.releasePointerCapture(event.pointerId); onEnd?.(); } },
  };
}

export default function SpectrumPicker({ value, onChange, onCommit, recent = [] }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const latest = useRef(hsv);
  // Follow outside changes (another swatch picked) without fighting an active drag.
  useEffect(() => { if (hsvToHex(latest.current) !== String(value).toLowerCase()) { const next = hexToHsv(value); latest.current = next; setHsv(next); } }, [value]);
  const set = (next) => { latest.current = next; setHsv(next); onChange(hsvToHex(next)); };
  const area = useDrag((x, y) => set({ ...latest.current, s: x, v: 1 - y }), () => onCommit?.(hsvToHex(latest.current)));
  const strip = useDrag((x) => set({ ...latest.current, h: Math.min(359.9, x * 360) }), () => onCommit?.(hsvToHex(latest.current)));
  const hex = hsvToHex(hsv);
  return (
    <div className="sk-td-spectrum">
      <div className="sk-td-sv" ref={area.ref} onPointerDown={area.onPointerDown} onPointerMove={area.onPointerMove} onPointerUp={area.onPointerUp}
        style={{ background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsv.h} 100% 50%))` }}>
        <span className="sk-td-sv-knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
      </div>
      <div className="sk-td-hue" ref={strip.ref} onPointerDown={strip.onPointerDown} onPointerMove={strip.onPointerMove} onPointerUp={strip.onPointerUp}>
        <span className="sk-td-hue-knob" style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div className="sk-td-spectrum-foot">
        <span className="sk-td-chip" style={{ background: hex }} />
        <code>{hex.toUpperCase()}</code>
      </div>
      {recent.length > 0 && <div className="sk-td-recent" aria-label="Recent colors">
        {recent.slice(0, 8).map((color) => (
          <button key={color} type="button" className="sk-td-recent-dot" style={{ background: color }} aria-label={`Use ${color}`}
            onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(color); onCommit?.(color); }} />
        ))}
      </div>}
    </div>
  );
}
