import { getPrimitive } from "./primitives.js";

const COLUMN = 41;
const ROW = 27;
const BOX = { width: 26, height: 20 };

/** A starter as a tiny drawing: one box per part, in the color of its kind. */
export default function BlueprintPreview({ blueprint }) {
  const spot = (node) => ({ x: node.at[0] * COLUMN, y: node.at[1] * ROW });
  const places = new Map(blueprint.nodes.map((node) => [node.key, spot(node)]));
  const width = Math.max(...blueprint.nodes.map((node) => node.at[0])) * COLUMN + BOX.width;
  const height = Math.max(...blueprint.nodes.map((node) => node.at[1])) * ROW + BOX.height;
  return (
    <svg className="sd-preview" width={width + 2} height={height + 2} viewBox={`-1 -1 ${width + 2} ${height + 2}`} fill="none" strokeWidth="1.6" aria-hidden="true">
      {blueprint.edges.map(({ from, to }) => {
        const a = places.get(from); const b = places.get(to);
        const [ay, by] = [a.y + BOX.height / 2, b.y + BOX.height / 2];
        const middle = (a.x + BOX.width + b.x) / 2;
        const d = a.x === b.x ? `M${a.x + BOX.width / 2} ${ay}V${by}` : `M${a.x + BOX.width} ${ay}H${middle}V${by}H${b.x}`;
        return <path key={`${from}-${to}`} className="sd-preview-line" d={d} />;
      })}
      {blueprint.nodes.map((node) => (
        <rect key={node.key} className={`sd-preview-part is-${getPrimitive(node.kind)?.accent || "slate"}`} {...places.get(node.key)} {...BOX} rx="6" />
      ))}
    </svg>
  );
}
