import useOnePanel from "../navigation/onePanel.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { BLUEPRINTS } from "./blueprints.js";
import { LOAD_STEPS, formatRps } from "./trafficSimulator.js";
import { useDismiss } from "./useDismiss.js";
import BlueprintPreview from "./BlueprintPreview.jsx";
import ExportStackModal from "./ExportStackModal.jsx";
import PartsBar from "./PartsBar.jsx";
import { useOneBar } from "../hud/useOneBar.js";

const ICONS = {
  starters: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  play: <path d="m8 5 11 7-11 7V5Z" fill="currentColor" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="2.8" />,
  parts: <path d="M12 5v14M5 12h14" />,
};

function BarIcon({ name }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICONS[name]}
    </svg>
  );
}

/** What the traffic test found, one sentence at a time, with the button that solves it. */
function TrafficAdvice({ diagnostic, canEdit, onFix }) {
  const [index, setIndex] = useState(0);
  const findings = diagnostic.findings;
  const headline = findings[0].message;
  useEffect(() => setIndex(0), [headline, findings.length]);
  const at = Math.min(index, findings.length - 1);
  const { tone, plain, fix } = findings[at];
  return (
    <div className="sd-advice" data-tone={tone} role="status" aria-live="polite">
      <span className="sd-advice-text">{plain}</span>
      {fix && canEdit && <button type="button" className="sd-advice-fix" onClick={() => onFix(fix.patches)}>{fix.label}</button>}
      {findings.length > 1 && (
        <button type="button" className="sd-advice-next" title="Show the next one" aria-label={`Finding ${at + 1} of ${findings.length}, show the next one`}
          onClick={() => setIndex((at + 1) % findings.length)}>{at + 1} of {findings.length}</button>
      )}
    </div>
  );
}

/** The one bar of the tab: Starters, the parts, Test traffic and Code. While traffic runs, a strip above it has the slider and the advice. */
export default function BottomBar({
  simulate, onSimulateChange, loadRps, onLoadChange,
  onLoadBlueprint, canEdit = true, nodes = [], edges = [], diagnostic = null, onFix, onAddPart, onMoreParts, partsOnly = false, barRef = null, phone = false,
}) {
  const oneBar = useOneBar();
  const [menu, setMenu] = useState(null); // "starters" | "more" | null
  const [exportOpen, setExportOpen] = useState(false);
  const startersRef = useRef(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useDismiss(startersRef, menu !== null, closeMenu);
  useOnePanel("parts", menu !== null, closeMenu);
  const step = Math.max(0, LOAD_STEPS.indexOf(loadRps));

  const startersMenu = (
    <div className="sd-popover sd-starter-menu" role="menu" aria-label="Starters">
      {BLUEPRINTS.map((blueprint) => (
        <button key={blueprint.id} type="button" role="menuitem" onClick={() => { onLoadBlueprint?.(blueprint.id); closeMenu(); }}>
          <BlueprintPreview blueprint={blueprint} />
          <span><strong>{blueprint.label}</strong><small>{blueprint.description}</small></span>
        </button>
      ))}
    </div>
  );
  const testButton = (
    <button type="button" className={oneBar ? `ob-test${simulate ? " is-on" : ""}` : simulate ? "is-on" : ""} aria-pressed={simulate} onClick={() => onSimulateChange(!simulate)}>
      <BarIcon name={simulate ? "stop" : "play"} />{simulate ? "Stop" : "Test traffic"}
    </button>
  );
  const moreItem = (icon, label, note, run, disabled = false) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={run}><BarIcon name={icon} /><span><strong>{label}</strong><small>{note}</small></span></button>
  );
  // From 768px up: the parts in the middle, the test in gold; the starters, all other parts and the code are under More.
  const oneBarDock = (
    <div className="sd-parts is-parts" role="toolbar" aria-label="System design workspace">
      {canEdit && (
        <PartsBar onAdd={onAddPart}>
          <div className="sd-bar-slot" ref={startersRef}>
            <button type="button" className={`ob-part${menu ? " is-open" : ""}`} aria-label="More parts" aria-haspopup="menu" aria-expanded={menu !== null} onClick={() => setMenu(menu ? null : "more")}><BarIcon name="more" />More</button>
            {menu === "starters" && startersMenu}
            {menu === "more" && (
              <div className="sd-popover sd-parts-menu" role="menu" aria-label="More">
                {moreItem("parts", "All parts", "Every part, and the icons of the clouds", () => { closeMenu(); onMoreParts(); })}
                {!partsOnly && moreItem("starters", "Starters", "A ready design to change", () => setMenu("starters"))}
                {!partsOnly && moreItem("code", "Code", "Docker Compose or Kubernetes", () => { closeMenu(); setExportOpen(true); }, !nodes.length)}
              </div>
            )}
          </div>
        </PartsBar>
      )}
      {!partsOnly && <>
        {canEdit ? <hr /> : <button type="button" className="ob-part" aria-haspopup="dialog" disabled={!nodes.length} onClick={() => setExportOpen(true)}><BarIcon name="code" />Code</button>}
        {testButton}
      </>}
    </div>
  );

  return (
    <div className="sd-bottom" ref={barRef}>
      {!partsOnly && (simulate || diagnostic) && (
        <div className="sd-surface sd-test">
          {simulate && (
            <label className="sd-load" title="Requests per second">
              <input type="range" min={0} max={LOAD_STEPS.length - 1} step={1} value={step} aria-label="Traffic" aria-valuetext={`${formatRps(loadRps)} requests per second`}
                style={{ "--fill": `${(step / (LOAD_STEPS.length - 1)) * 100}%` }} onChange={(event) => onLoadChange(LOAD_STEPS[Number(event.target.value)])} />
              <b>{formatRps(loadRps)}/s</b>
            </label>
          )}
          {diagnostic && <TrafficAdvice diagnostic={diagnostic} canEdit={canEdit} onFix={onFix} />}
        </div>
      )}
      {oneBar ? oneBarDock : phone ? null : <div className="sd-surface sd-parts" role="toolbar" aria-label="System design workspace">
        {!partsOnly && canEdit && <>
          <div className="sd-bar-slot" ref={startersRef}>
            <button type="button" className={menu === "starters" ? "is-open" : ""} aria-haspopup="menu" aria-expanded={menu === "starters"}
              onClick={() => setMenu((open) => (open === "starters" ? null : "starters"))}><BarIcon name="starters" />Starters</button>
            {menu === "starters" && startersMenu}
          </div>
          <span className="sd-divider" aria-hidden="true" />
        </>}
        {canEdit && <PartsBar onAdd={onAddPart} onMore={onMoreParts} />}
        {!partsOnly && <>
          {canEdit && <span className="sd-divider" aria-hidden="true" />}
          {testButton}
          <button type="button" aria-haspopup="dialog" disabled={!nodes.length} onClick={() => setExportOpen(true)}><BarIcon name="code" />Code</button>
        </>}
      </div>}
      {exportOpen && <ExportStackModal nodes={nodes} edges={edges} onClose={() => setExportOpen(false)} />}
    </div>
  );
}
