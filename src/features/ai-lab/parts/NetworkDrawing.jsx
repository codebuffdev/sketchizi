import { show } from "../chapters/neural-networks/words.js";

const LOW = "₀₁₂₃₄₅₆₇₈";
/**
 * A network as neurons and lines. Thickness is the size of a weight; a dashed line is a negative one. `onChoose("layer-index")`
 * makes the neurons buttons. `lit` names what a step talks about; `numbers` writes the weights on the lines.
 */
export default function NetworkDrawing({ network, chosen, onChoose, lit = null, numbers = false, values = null, width = 560, height = 250 }) {
  const { sizes, weights, biases } = network, last = sizes.length - 1;
  const place = (layer, index) => [44 + (layer / last) * (width - 88), height / 2 + (index - (sizes[layer] - 1) / 2) * Math.min(numbers ? 118 : 48, (height - 34) / sizes[layer])];
  const largest = Math.max(1, ...weights.flat(2).map(Math.abs).filter(Number.isFinite)), dim = (name) => (lit && !lit.includes(name) ? " is-dim" : "");
  const nameOf = (layer, index) => (layer === 0 ? `Input x${index + 1}` : layer === last ? "Output" : `Hidden layer ${layer}, neuron ${index + 1}`);
  const lines = weights.flatMap((rows, layer) => rows.flatMap((row, to) => row.map((weight, from) => ({ key: `w-${layer}-${to}-${from}`, weight, a: place(layer, from), b: place(layer + 1, to), from, to, layer }))));
  return (
    <div className="ai-net">
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Network: ${sizes[0]} inputs, hidden layers with ${sizes.slice(1, -1).join(", ")} neurons, one output`}>
        {lines.map(({ key, weight, a, b, layer, from, to }) => (
          <g key={key} className={`ai-line${weight < 0 ? " is-minus" : ""}${dim(key)}`}>
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={(0.6 + (Math.abs(weight) / largest) * 6).toFixed(2)}><title>{`${nameOf(layer, from)} to ${nameOf(layer + 1, to)}: weight ${show(weight)}`}</title></line>
          </g>
        ))}
        {numbers && lines.map(({ key, weight, a, b, from, to }) => { const part = from === to ? 0.5 : 0.27, x = a[0] + (b[0] - a[0]) * part, y = a[1] + (b[1] - a[1]) * part; return <g key={key} className={`ai-weight${dim(key)}`}><rect x={x - 23} y={y - 9} width="46" height="18" rx="5" /><text x={x} y={y + 4}>{show(weight, 2)}</text></g>; })}
        {sizes.flatMap((size, layer) => Array.from({ length: size }, (_, index) => {
          const [x, y] = place(layer, index), id = `${layer}-${index}`, name = nameOf(layer, index), on = chosen === id, value = values?.[layer]?.[index];
          const act = onChoose && layer > 0 ? { role: "button", tabIndex: 0, "aria-pressed": on, "aria-label": `${name}, bias ${show(biases[layer - 1][index], 2)}. Show what it reacts to.`, onClick: () => onChoose(id), onKeyDown: (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onChoose(id); } } } : {};
          return (
            <g key={id} className={`ai-node${on ? " is-on" : ""}${act.role ? " is-button" : ""}${dim(`n-${id}`)}`} {...act}>
              <circle cx={x} cy={y} r={numbers ? 24 : 15} />
              <text x={x} y={y + 4}>{value !== undefined ? show(value, 2) : layer === 0 ? `x${LOW[index + 1]}` : layer === last ? "p" : `${index + 1}`}</text>
              <title>{layer ? `${name}: bias ${show(biases[layer - 1][index])}` : name}</title>
            </g>
          );
        }))}
      </svg>
      <p className="ai-legend"><span><i className="is-thick" />large weight</span><span><i />small weight</span><span><i className="is-minus" />negative (dashed)</span></p>
    </div>
  );
}
