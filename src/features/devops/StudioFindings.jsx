import { useMemo, useState } from "react";
import { groupFindings } from "../studio-validation/findingGroups.js";

const SECTIONS = [["error", "Errors"], ["warning", "Warnings"], ["info", "Tips"]];
const SHOWN = 8;

function Finding({ group, fixFor, nameOf, onOpen }) {
  const [all, setAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const fix = fixFor?.(group.message) || (group.remediation ? { text: group.remediation, yaml: "" } : null);
  const places = all ? group.places : group.places.slice(0, SHOWN);
  const copy = async () => {
    try { await navigator.clipboard.writeText(fix.yaml); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* The text can still be selected. */ }
  };
  return (
    <li className={`devops-finding is-${group.severity}`}>
      <p>{group.message}</p>
      {places.length > 0 && <div className="devops-chips">
        {places.map((place) => (
          <button type="button" key={place.resource} onClick={() => onOpen(place.resource)} title={[place.resource, ...place.details].join(" · ")} aria-label={`Show ${place.resource} in the YAML`}>
            {nameOf(place.resource)}
          </button>
        ))}
        {group.places.length > places.length && <button type="button" className="is-more" onClick={() => setAll(true)}>+{group.places.length - places.length} more</button>}
      </div>}
      {fix && <details>
        <summary>How to fix</summary>
        <p>{fix.text}</p>
        {fix.yaml && <div className="devops-fix"><pre>{fix.yaml}</pre><button type="button" onClick={copy}>{copied ? "Copied" : "Copy"}</button></div>}
      </details>}
    </li>
  );
}

/**
 * The findings of a studio, each problem once with the places it is in. A click on a place shows it in the YAML; nothing
 * here changes the YAML. `fixFor(message)` gives `{ text, yaml }`; `nameOf(resource)` the short name on a button.
 */
export default function StudioFindings({ findings, fixFor, nameOf, onOpen, children }) {
  const groups = useMemo(() => groupFindings(findings), [findings]);
  const problems = groups.some((group) => group.severity !== "info");
  return (
    <section className="devops-findings" aria-label="Validation">
      {children}
      {!problems && <p className="devops-all-good" role="status">No problems found.</p>}
      {SECTIONS.map(([severity, title]) => {
        const mine = groups.filter((group) => group.severity === severity);
        if (!mine.length) return null;
        const list = <ul>{mine.map((group) => <Finding key={group.id} group={group} fixFor={fixFor} nameOf={nameOf} onOpen={onOpen} />)}</ul>;
        const heading = <>{title} <span>{mine.length}</span></>;
        return severity === "info"
          ? <details key={severity} className="devops-findings-tips"><summary><h3>{heading}</h3></summary>{list}</details>
          : <div key={severity}><h3>{heading}</h3>{list}</div>;
      })}
    </section>
  );
}
