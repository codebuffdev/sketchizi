import { useCallback, useMemo } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import { ACTIVATIONS, createNetwork, forward, foldLayers, predict, sigmoid } from "../../math/network.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import DotPlot from "../../parts/DotPlot.jsx";
import { ACTIVATION_NAMES } from "./content.js";
import { show } from "../../words.js";

const TRY = [[-0.8, 0.6], [0.2, -0.4], [0.9, 0.7]];
const X = (z) => 100 + z * 25, Y = (value) => 60 - value * 18;
function Curve({ kind }) {
  const line = Array.from({ length: 81 }, (_, index) => -4 + index / 10).map((z, index) => `${index ? "L" : "M"}${X(z)} ${Y(ACTIVATIONS[kind].apply(z)).toFixed(1)}`).join("");
  return <svg className="ai-curve" viewBox="0 0 200 120" role="img" aria-label={`The curve of ${ACTIVATION_NAMES[kind]}: what comes out for each sum from −4 to 4`}><path className="ai-axis" d="M0 60H200M100 0V120" /><path className="ai-curve-line" d={line} /><text className="ai-tick" x="196" y="72" textAnchor="end">sum</text><text className="ai-tick" x="104" y="10">out</text></svg>;
}

export default function ActivationSection({ settings, set, isDarkTheme, side, lit, answered }) {
  const { kind, seed } = settings.activation;
  // Weights three times as large as at the start of a training, so that the bends can be seen.
  const network = useMemo(() => { const made = createNetwork({ hidden: [4], activation: kind, seed }); return { ...made, weights: made.weights.map((rows) => rows.map((row) => row.map((value) => value * 3))), biases: [made.biases[0].map((_, index) => [0.8, -0.8, 0.5, -0.5][index]), [0.2]] }; }, [kind, seed]);
  const folded = useMemo(() => foldLayers(network), [network]), one = (x) => folded.weights[0] * x[0] + folded.weights[1] * x[1] + folded.bias;
  const valueAt = useCallback((x) => predict(network, x), [network]), foldedAt = useCallback((x) => sigmoid(folded.weights[0] * x[0] + folded.weights[1] * x[1] + folded.bias), [folded]);
  const rows = TRY.map((x) => ({ x, two: forward(network, x).z, one: one(x) })), same = rows.every((row) => Math.abs(row.two - row.one) < 1e-9), open = answered("stack");
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="Activation"><Choice label="Activation" value={kind} options={Object.entries(ACTIVATION_NAMES)} onChange={(value) => set("activation", { kind: value })} /><Curve kind={kind} /><p className="nl-hint">{{ none: "What goes in comes out.", relu: "Negative sums become 0, others stay.", tanh: "Large sums are squeezed towards −1 or 1." }[kind]}</p></Section>
        <Section title="The network"><p className="nl-hint">Two layers with fixed random weights: 4 hidden neurons and an output. Nothing is trained here.</p><button type="button" className="nl-btn" onClick={() => set("activation", { seed: (seed % 9999) + 1 })}>Other weights</button></Section>
      </>}
      stage={<>
        {open ? <>
          <div className="ai-pair">
            <div><h3>Two layers, activation: {ACTIVATION_NAMES[kind]}</h3><DotPlot valueAt={valueAt} isDarkTheme={isDarkTheme} label={`What two layers with ${ACTIVATION_NAMES[kind]} say for every place`} /></div>
            <div><h3>One neuron with the folded weights</h3><DotPlot valueAt={foldedAt} isDarkTheme={isDarkTheme} label="What a single neuron with the folded weights says for every place" /></div>
          </div>
          <table className="ai-table"><caption>The output sum for three dots</caption><thead><tr><th scope="col">Dot</th><th scope="col">Two layers</th><th scope="col">One neuron</th><th scope="col">Difference</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.x.join()}><th scope="row" className="nl-mono">({row.x.map((value) => show(value, 1)).join(", ")})</th><td>{show(row.two)}</td><td>{show(row.one)}</td><td>{Math.abs(row.two - row.one) < 1e-9 ? "0" : show(row.two - row.one)}</td></tr>)}</tbody></table>
          <p className="ai-count" role="status">{same ? "✓ The same everywhere: the two layers are one neuron." : "✗ Not the same: the bend in between cannot be folded away."}</p>
        </> : <div className="ai-wait"><p>Two layers without an activation, next to a single neuron.</p><p>Answer “<b>Two layers, no activation…</b>” first. Then the comparison appears here.</p></div>}
      </>}
      side={side({
        plain: <><p>The <b>activation</b> is what a neuron does with its sum before it passes it on. ReLU cuts off everything below 0. tanh is a soft S-shape.</p><p>Neurons are set in <b>layers</b>: the results of one layer are the inputs of the next. Switch between the three activations and compare the two pictures.</p></>,
        numbers: open ? <><p>Without activations the layers can be multiplied into one another:</p><Numbers lines={[`w₁ = ${network.weights[1][0].map((v, i) => `${show(v, 1)}·${show(network.weights[0][i][0], 1)}`).join(" + ")}`, `   = ${show(folded.weights[0])}`, `w₂ = ${show(folded.weights[1])}`, `b  = ${show(folded.bias)}`]} /><p>These are the weights of the single neuron in the second picture.</p></> : <p>Answer the second question first; the numbers would give it away.</p>,
        code: <Code>{`const none = (z) => z;\nconst relu = (z) => Math.max(0, z);\nconst tanh = (z) => Math.tanh(z);\n\n// one hidden neuron\nconst h = ${kind}(\n  w[0] * x[0] + w[1] * x[1] + b);`}</Code>,
      })}
    />
  );
}
