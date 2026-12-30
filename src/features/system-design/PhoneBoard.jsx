import { useState } from "react";
import { PhoneSegment, PhoneSheet } from "../../components/app/phone/phoneParts.jsx";
import { useOfferPhoneBoard } from "../../components/app/phone/phoneBoard.js";
import { BLUEPRINTS } from "./blueprints.js";
import { PALETTE_PRIMITIVES, getPrimitive } from "./primitives.js";
import { PrimitiveIcon } from "./PrimitiveIcon.jsx";
import { COMMON_PARTS } from "./PartsBar.jsx";
import { formatRps, nodeCapacity } from "./trafficSimulator.js";
import BlueprintPreview from "./BlueprintPreview.jsx";
import ExportStackModal from "./ExportStackModal.jsx";

const NAMES = { "api-gateway": "Gateway", microservice: "Service", "load-balancer": "Balancer" };
const partTile = (kind) => { const part = getPrimitive(kind); return { id: kind, label: NAMES[kind] || part.shortLabel || part.label, name: part.label, icon: <PrimitiveIcon kind={kind} size={28} /> }; };
const REST = PALETTE_PRIMITIVES.map(({ kind }) => kind).filter((kind) => !COMMON_PARTS.includes(kind));

/** On a phone: the parts, the test and the code go into the row at the bottom edge (PhoneDock.jsx), and the design can be read as a list. */
export default function PhoneBoard({ canEdit, partsOnly, nodes, edges, simulate, simulation, showTelemetry, onSimulateChange, onAddPart, onMoreParts, onLoadBlueprint, onPick }) {
  const [view, setView] = useState("diagram");
  const [sheet, setSheet] = useState(null);
  const has = nodes.length > 0;
  useOfferPhoneBoard({
    parts: [...COMMON_PARTS, ...REST].map(partTile), onAdd: (kind) => { setView("diagram"); onAddPart(kind); },
    more: [
      { icon: "templates", label: "Ready designs", hint: "To change", run: () => setSheet("starters") },
      { icon: "library", label: "All parts and icons", run: onMoreParts },
      { icon: "code", label: "Code", hint: "Compose, Kubernetes", disabled: !has, run: () => setSheet("code") },
    ],
    test: { on: simulate, ready: has && !partsOnly, run: () => onSimulateChange(!simulate) },
  }, `${simulate}|${has}|${partsOnly}`);
  return <>
    {!partsOnly && has && <PhoneSegment className="ph-float" label="Show as" value={view} options={[["diagram", "Diagram"], ["list", "List"]]} onChange={setView} />}
    {!partsOnly && has && view === "list" && (
      <ul className="ph ph-parts" aria-label="Parts of this design">
        {nodes.map((node) => {
          const live = showTelemetry ? simulation?.nodes[node.id] : null, capacity = nodeCapacity(node);
          const bad = ["overloaded", "down", "lagging"].includes(live?.status);
          return (
            <li key={node.id}><button type="button" className={bad ? "is-bad" : ""} disabled={!canEdit} onClick={() => { setView("diagram"); onPick(node); }}>
              {node.customIcon?.src ? <img src={node.customIcon.src} alt="" width="26" height="26" /> : <PrimitiveIcon kind={node.kind} accent={node.accent} size={26} />}
              <strong>{node.label}</strong>
              {node.kind !== "client" && node.replicas !== 1 && <small>×{node.replicas}</small>}
              <em>{live ? (capacity && node.kind !== "client" ? `${formatRps(live.incomingRps)} of ${formatRps(capacity)}/s` : `${formatRps(live.incomingRps)}/s`) : capacity && node.kind !== "client" ? `Fits ${formatRps(capacity)}/s` : ""}</em>
            </button></li>
          );
        })}
      </ul>
    )}
    {sheet === "starters" && (
      <PhoneSheet title="Ready designs" onClose={() => setSheet(null)}>
        <div className="ph-kinds">{BLUEPRINTS.map((blueprint) => <button key={blueprint.id} type="button" className="ph-kind-card" onClick={() => { setSheet(null); onLoadBlueprint(blueprint.id); }}><span className="sd-start-art"><BlueprintPreview blueprint={blueprint} /></span><span><strong>{blueprint.label}</strong><small>{blueprint.description}</small></span></button>)}</div>
      </PhoneSheet>
    )}
    {sheet === "code" && <ExportStackModal nodes={nodes} edges={edges} onClose={() => setSheet(null)} />}
  </>;
}
