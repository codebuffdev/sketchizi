import { memo } from "react";
import { PALETTE_PRIMITIVES, getPrimitive } from "./primitives.js";
import { PrimitiveIcon } from "./PrimitiveIcon.jsx";

/** The parts most designs are made of. Everything else is one click further, in the icon library. */
export const COMMON_PARTS = ["client", "api-gateway", "load-balancer", "microservice", "worker", "sql", "redis", "queue"];
const NAMES = { "api-gateway": "Gateway" };

/** The parts in the bottom bar: one click adds a part, connected to the selected one. `children` stands in for the plain "More" button. */
export default memo(function PartsBar({ onAdd, onMore, children = null }) {
  return (
    <div className="sd-parts-row" role="group" aria-label="Add a part">
      {COMMON_PARTS.map((kind) => {
        const { label, shortLabel } = getPrimitive(kind);
        const key = PALETTE_PRIMITIVES.findIndex((primitive) => primitive.kind === kind) + 1;
        const name = NAMES[kind] || shortLabel;
        return (
          <button key={kind} type="button" className="ob-part" aria-label={`Add ${name}`} title={key <= 9 ? `${label} (${key})` : label} onClick={() => onAdd(kind)}>
            <PrimitiveIcon kind={kind} size={20} />{name}
          </button>
        );
      })}
      {children || <>
        <span className="sd-divider" aria-hidden="true" />
        <button type="button" aria-label="More parts" onClick={() => onMore()}>
          <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>More
        </button>
      </>}
    </div>
  );
});
