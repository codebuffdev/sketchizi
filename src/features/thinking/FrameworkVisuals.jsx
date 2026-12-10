import { CLUSTER_COLORS, SEMANTIC_TYPES } from "./thinkingModel.js";
import { layoutFramework } from "./frameworksData.js";
import { buildConnectors, layoutMindMap } from "./mindmap/mindMapLayout.ts";
import { createMindMap } from "./mindmap/mindMapModel.ts";

const GLYPHS = {
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  chain: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  shield: <><path d="M12 3 5 6v5.5c0 4.2 2.8 7.4 7 9.5 4.2-2.1 7-5.3 7-9.5V6l-7-3Z" /><path d="M12 8.5v4M12 15.5v.01" /></>,
  grid: <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></>,
  scale: <><path d="M12 4v16M7 20h10M5 8h14" /><path d="m5 8-2.5 6a3 3 0 0 0 5 0L5 8ZM19 8l-2.5 6a3 3 0 0 0 5 0L19 8Z" /></>,
  quadrant: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M12 4v16M4 12h16" /></>,
  tree: <><circle cx="12" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="19" r="2" /><path d="M12 7v4M12 11H6v6M12 11h6v6" /></>,
  arrows: <><rect x="3" y="8" width="5" height="8" rx="1.5" /><rect x="16" y="8" width="5" height="8" rx="1.5" /><path d="M10 12h4m-1.5-2 2 2-2 2" /></>,
  mindmap: <><circle cx="12" cy="12" r="2.6" /><circle cx="4.8" cy="6" r="1.6" /><circle cx="19.2" cy="6" r="1.6" /><circle cx="19.2" cy="18" r="1.6" /><circle cx="4.8" cy="18" r="1.6" /><path d="M10 10.6 6.2 7M14 10.6 17.8 7M14 13.4l3.8 3.6M10 13.4 6.2 17" /></>,
  compass: <><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>,
};

export function FrameworkIcon({ name, size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {GLYPHS[name] || GLYPHS.layers}
    </svg>
  );
}

/** Tinted square behind the glyph, coloured by the framework's dominant card type. */
export function FrameworkTile({ framework, size = 36 }) {
  const color = SEMANTIC_TYPES[framework.accent]?.color || "#64748B";
  return (
    <span className="tb-fw-tile" style={{ "--chip": color, width: size, height: size }} aria-hidden="true">
      <FrameworkIcon name={framework.icon} size={Math.round(size * 0.5)} />
    </span>
  );
}

/** Miniature of what the framework adds: its zones, starter cards and links, drawn from the same layout the board uses. */
function MindMapDiagram({ framework }) {
  const probe = createMindMap({ id: "thumb", branches: ["A", "B", "C", "D", "E"] });
  const placed = layoutMindMap(probe.nodes);
  const pad = 18;
  const { bounds } = placed;
  return (
    <svg className="tb-fw-diagram" viewBox={`${bounds.x - pad} ${bounds.y - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${framework.title} layout: a central topic with colour-coded branches`}>
      {buildConnectors(placed.nodes).map((c) => <path key={c.id} d={c.ribbon} fill={c.color} fillOpacity="0.9" />)}
      {placed.nodes.map((n) => (
        n.depth === 0
          ? <rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.h} rx="14" fill="var(--tb-surface)" stroke="var(--tb-border-strong)" strokeWidth="4" />
          : <rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.h} rx="10" fill={n.color} fillOpacity="0.22" stroke={n.color} strokeWidth="3" />
      ))}
    </svg>
  );
}

export function FrameworkDiagram({ framework }) {
  if (framework.kind === "mindmap") return <MindMapDiagram framework={framework} />;
  const layout = layoutFramework(framework);
  const pad = 24;
  const byKey = new Map(layout.cards.map((c) => [c.key, c]));
  const center = (c) => ({ x: c.x + 130, y: c.y + 56 });
  return (
    <svg className="tb-fw-diagram" viewBox={`${-pad} ${-pad} ${layout.width + pad * 2} ${layout.height + pad * 2}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${framework.title} layout: ${layout.zones.map((z) => z.title).join(", ")}`}>
      {layout.zones.map((zone) => (
        <rect key={zone.key} x={zone.x} y={zone.y} width={zone.width} height={zone.height} rx="28" fill={CLUSTER_COLORS[zone.color]} fillOpacity="0.1" stroke={CLUSTER_COLORS[zone.color]} strokeOpacity="0.7" strokeWidth="9" strokeDasharray="30 22" />
      ))}
      {layout.edges.map(([from, to]) => {
        const a = byKey.get(from); const b = byKey.get(to);
        if (!a || !b) return null;
        const p = center(a); const q = center(b);
        return <line key={`${from}-${to}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="currentColor" strokeOpacity="0.4" strokeWidth="8" strokeLinecap="round" />;
      })}
      {layout.cards.map((c) => (
        <g key={c.key}>
          <rect x={c.x} y={c.y} width="260" height="112" rx="16" fill="var(--tb-surface)" stroke="var(--tb-border-strong)" strokeWidth="5" />
          <rect x={c.x} y={c.y + 10} width="14" height="92" rx="7" fill={SEMANTIC_TYPES[c.type].color} />
          <rect x={c.x + 38} y={c.y + 30} width="150" height="14" rx="7" fill="currentColor" fillOpacity="0.35" />
          <rect x={c.x + 38} y={c.y + 62} width="110" height="12" rx="6" fill="currentColor" fillOpacity="0.18" />
        </g>
      ))}
    </svg>
  );
}
