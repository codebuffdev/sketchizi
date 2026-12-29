import { useCallback, useEffect, useRef, useState } from "react";
import { STUDIO_MODES } from "./yamlPreview.js";
import { BLUEPRINTS } from "./blueprints.js";
import { LOAD_STEPS, formatRps } from "./trafficSimulator.js";
import { useDismiss } from "./useDismiss.js";
import BlueprintPreview from "./BlueprintPreview.jsx";
import ExportStackModal from "./ExportStackModal.jsx";

const ICONS = {
  starters: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  play: <path d="m8 5 11 7-11 7V5Z" fill="currentColor" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
};

function BarIcon({ name }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}

const MODE_LABELS = { canvas: "What it does", k8s: "Kubernetes", compose: "Docker Compose" };

/** What the traffic test found, one sentence at a time, with the button that solves it. */
function TrafficAdvice({ diagnostic, canEdit, onFix }) {
  const [index, setIndex] = useState(0);
  const findings = diagnostic.findings;
  const headline = findings[0].message;
  useEffect(() => setIndex(0), [headline, findings.length]);
  const at = Math.min(index, findings.length - 1);
  const { tone, plain, fix } = findings[at];
  return (
    <div className={`sd-advice is-${tone}`} role="status" aria-live="polite">
      <span className="sd-advice-text">{plain}</span>
      {fix && canEdit && <button type="button" className="sd-advice-fix" onClick={() => onFix(fix.patches)}>{fix.label}</button>}
      {findings.length > 1 && (
        <button type="button" className="sd-advice-next" title="Show the next one" aria-label={`Finding ${at + 1} of ${findings.length}, show the next one`}
          onClick={() => setIndex((at + 1) % findings.length)}>{at + 1} of {findings.length}</button>
      )}
    </div>
  );
}

/** The bar at the top of the tab: Starters, Test traffic and Code. */
export default function TopWorkspaceBar({
  mode, onModeChange, simulate, onSimulateChange, loadRps, onLoadChange,
  onLoadBlueprint, canEdit = true, onClose, nodes = [], edges = [], diagnostic = null, onFix,
}) {
  const [menu, setMenu] = useState(null); // "starters" | "code" | null
  const [exportOpen, setExportOpen] = useState(false);
  const startersRef = useRef(null);
  const codeRef = useRef(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useDismiss(startersRef, menu === "starters", closeMenu);
  useDismiss(codeRef, menu === "code", closeMenu);
  const step = Math.max(0, LOAD_STEPS.indexOf(loadRps));

  return (
    <div className="sd-topbar" role="toolbar" aria-label="System design workspace">
      <div className={`sd-surface sd-bar${simulate ? " is-testing" : ""}`}>
        <div className="sd-bar-slot" ref={startersRef}>
          <button type="button" className={`sd-bar-btn${menu === "starters" ? " is-open" : ""}`} aria-label="Starters" aria-haspopup="menu" aria-expanded={menu === "starters"}
            onClick={() => setMenu((open) => (open === "starters" ? null : "starters"))}><BarIcon name="starters" /><span className="sd-bar-name">Starters</span></button>
          {menu === "starters" && (
            <div className="sd-popover sd-starter-menu" role="menu" aria-label="Starters">
              {BLUEPRINTS.map((blueprint) => (
                <button key={blueprint.id} type="button" role="menuitem" disabled={!canEdit}
                  onClick={() => { onLoadBlueprint?.(blueprint.id); closeMenu(); }}>
                  <BlueprintPreview blueprint={blueprint} />
                  <span><strong>{blueprint.label}</strong><small>{blueprint.description}</small></span>
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="sd-divider" aria-hidden="true" />
        <button type="button" className={`sd-bar-btn${simulate ? " is-on" : ""}`} aria-pressed={simulate} onClick={() => onSimulateChange(!simulate)}>
          <BarIcon name={simulate ? "stop" : "play"} />{simulate ? "Stop" : "Test traffic"}
        </button>
        {simulate && (
          <label className="sd-load" title="Requests per second">
            <input type="range" min={0} max={LOAD_STEPS.length - 1} step={1} value={step} aria-label="Traffic" aria-valuetext={`${formatRps(loadRps)} requests per second`}
              style={{ "--fill": `${(step / (LOAD_STEPS.length - 1)) * 100}%` }} onChange={(event) => onLoadChange(LOAD_STEPS[Number(event.target.value)])} />
            <b>{formatRps(loadRps)}/s</b>
          </label>
        )}
        <span className="sd-divider" aria-hidden="true" />
        <div className="sd-bar-slot" ref={codeRef}>
          <button type="button" className={`sd-bar-btn${menu === "code" ? " is-open" : ""}`} aria-label="Code" aria-haspopup="dialog" aria-expanded={menu === "code"}
            onClick={() => setMenu((open) => (open === "code" ? null : "code"))}><BarIcon name="code" /><span className="sd-bar-name">Code</span></button>
          {menu === "code" && (
            <div className="sd-popover sd-code-menu" role="dialog" aria-label="Code">
              <small id="sd-mode-label">Cards show</small>
              <div role="radiogroup" aria-labelledby="sd-mode-label">
                {STUDIO_MODES.map((item) => (
                  <button key={item.id} type="button" role="radio" aria-checked={mode === item.id} onClick={() => onModeChange(item.id)}>{MODE_LABELS[item.id]}</button>
                ))}
              </div>
              <hr />
              <button type="button" disabled={!nodes.length} onClick={() => { closeMenu(); setExportOpen(true); }}>Get the files…</button>
              <button type="button" onClick={() => { closeMenu(); onClose(); }}>Close System Design</button>
            </div>
          )}
        </div>
      </div>
      {diagnostic && <TrafficAdvice diagnostic={diagnostic} canEdit={canEdit} onFix={onFix} />}
      {exportOpen && <ExportStackModal nodes={nodes} edges={edges} onClose={() => setExportOpen(false)} />}
    </div>
  );
}
