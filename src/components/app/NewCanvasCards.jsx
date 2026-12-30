import { useEffect, useRef, useState } from "react";
import "../../styles/new-canvas-cards.css";

const Picture = ({ tone, d }) => (
  <svg className="ncc-picture" viewBox="0 0 240 130" fill="none" stroke={tone} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
);
const CARDS = [
  { name: "Blank canvas", about: "Just start drawing", tone: "currentColor", d: "M120 48v34M103 65h34" },
  { template: "flowchart", name: "Process flow", about: "Steps and decisions", tone: "var(--ncc-violet)", d: "M18 50h46v30H18zM98 65l26-22 26 22-26 22zM182 28h40v28h-40zM182 78h40v28h-40zM64 65h34M150 65h16V42h16M166 65v27h16" },
  { template: "database", name: "Database / ERD", about: "Tables and their links", tone: "var(--ncc-amber)", d: "M24 26h62v78H24zM24 46h62M154 16h62v44h-62zM154 32h62M154 74h62v42h-62zM154 90h62M86 60h34V44h34M120 60v36h34" },
  { template: "aws-web-app", name: "System architecture", about: "Services and data", tone: "var(--ncc-green)", d: "M16 50h44v30H16zM98 18h44v28H98zM98 52h44v28H98zM98 86h44v28H98zM180 50h44v30h-44zM60 65h38M78 32v68M78 32h20M78 100h20M142 65h38M160 32v68M142 32h18M142 100h18" },
];
/** Two more patterns are in View. */
const BACKGROUNDS = [["dots", "Dots"], ["normal", "Grid"], ["blank", "Plain"]];

/**
 * Lies on a new, empty canvas until something is chosen or drawn. It takes no focus and covers no control, so every
 * tool and shortcut works at once. The background is tried out live and kept.
 * `away`: the templates are open on top. The cards wait, with what was chosen on them, and are there again after Back.
 */
export default function NewCanvasCards({ api, initialStyle, initialEnabled, initialSnap, onPreview, onDone, onTemplate, onBrowse, away = false }) {
  const [background, setBackground] = useState(initialEnabled ? initialStyle : "blank");
  const [snap, setSnap] = useState(Boolean(initialSnap));
  const [busy, setBusy] = useState(null);
  const toGrid = (value) => (value === "blank" ? { style: initialStyle, enabled: false } : { style: value, enabled: true });
  const leave = () => onDone?.({ ...toGrid(background), snap });
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const awayRef = useRef(away);
  awayRef.current = away;

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || awayRef.current) return;
      if (document.querySelector('.app.native-menu-open, [aria-modal="true"], [role="menu"]')) return; // that closes first
      event.preventDefault();
      event.stopPropagation();
      leaveRef.current();
    };
    const onPress = (event) => { if (event.target?.closest?.(".excalidraw canvas")) leaveRef.current(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    // A tool that draws, or something on the canvas (pasted, dropped, from a colleague).
    const off = api?.onChange?.((elements, appState) => {
      if (elements.some((element) => !element.isDeleted) || !["selection", "hand", "lasso"].includes(appState.activeTool?.type)) leaveRef.current();
    });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
      if (typeof off === "function") off();
    };
  }, [api]);

  const pick = async (card) => {
    if (busy) return;
    if (!card.template) { leave(); return; }
    setBusy(card.name);
    if (await onTemplate(card)) leaveRef.current();
    else setBusy(null);
  };

  return (
    <div className="ncc-layer" hidden={away}>
      <section className="ncc" aria-labelledby="ncc-title">
        <h2 id="ncc-title">What are you drawing?</h2>
        <div className="ncc-cards">
          {CARDS.map((card) => (
            <button key={card.name} type="button" className="ncc-card" disabled={Boolean(busy)} aria-busy={busy === card.name} onClick={() => pick(card)}>
              <Picture tone={card.tone} d={card.d} />
              <span><strong>{card.name}</strong><small>{busy === card.name ? "Opening…" : card.about}</small></span>
            </button>
          ))}
        </div>
        <div className="ncc-row">
          <span className="ncc-soft" id="ncc-background">Background</span>
          <div className="ncc-choices" role="group" aria-labelledby="ncc-background">
            {BACKGROUNDS.map(([value, label]) => <button key={value} type="button" aria-pressed={background === value} onClick={() => { setBackground(value); onPreview?.(toGrid(value)); }}>{label}</button>)}
          </div>
          <label className="ncc-snap"><input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} />Snap to grid</label>
          <button type="button" className="ncc-link" onClick={onBrowse}>Browse all templates</button>
        </div>
        <p className="ncc-soft">Or pick a tool and draw. These cards leave as soon as you do.</p>
      </section>
    </div>
  );
}
