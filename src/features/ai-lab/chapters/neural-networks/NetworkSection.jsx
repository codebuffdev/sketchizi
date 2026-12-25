import { useCallback, useMemo, useState } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import { makeData } from "../../math/data.js";
import { countNumbers, forward, predict, sigmoid } from "../../math/network.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import DotPlot from "../../parts/DotPlot.jsx";
import NetworkDrawing from "../../parts/NetworkDrawing.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import { ACTIVATION_NAMES, DATA_NAMES } from "./content.js";
import TrainingKeys from "../../parts/TrainingKeys.jsx";
import { percent, show } from "../../words.js";

/** The settings of the network; also used by the Training section. */
export function NetworkSettings({ network, set }) {
  const { hidden } = network, change = (patch) => set("network", patch);
  return (
    <>
      <Section title="The dots">
        <Choice label="Kind of dots" value={network.data} options={Object.entries(DATA_NAMES)} onChange={(data) => change({ data })} />
        <NumberSlider label="Number of dots" value={network.count} min={40} max={200} step={20} onChange={(count) => change({ count })} />
        <NumberSlider label="Mess" hint="How far the dots stray from their place." value={network.noise} min={0} max={0.3} step={0.01} onChange={(noise) => change({ noise })} />
      </Section>
      <Section title="The network">
        {hidden.map((size, layer) => (
          <div key={layer} className="ai-layer"><span>Hidden layer {layer + 1}</span>
            <button type="button" className="nl-icon-btn" aria-label={`One neuron fewer in layer ${layer + 1}`} disabled={size === 1} onClick={() => change({ hidden: hidden.map((value, index) => (index === layer ? value - 1 : value)) })}>−</button>
            <output aria-label={`Neurons in layer ${layer + 1}`}>{size}</output>
            <button type="button" className="nl-icon-btn" aria-label={`One neuron more in layer ${layer + 1}`} disabled={size === 8} onClick={() => change({ hidden: hidden.map((value, index) => (index === layer ? value + 1 : value)) })}>+</button>
          </div>
        ))}
        <div className="nl-row"><button type="button" className="nl-btn" disabled={hidden.length === 3} onClick={() => change({ hidden: [...hidden, hidden.at(-1)] })}>Add a layer</button><button type="button" className="nl-btn" disabled={hidden.length === 1} onClick={() => change({ hidden: hidden.slice(0, -1) })}>Remove one</button></div>
        <Choice label="Activation" value={network.activation} options={Object.entries(ACTIVATION_NAMES)} onChange={(activation) => change({ activation })} />
        <p className="nl-hint">{countNumbers(hidden)} numbers to learn (weights and biases).</p>
        <NumberSlider label="Seed" hint="The same seed gives the same dots, the same first weights and the same result." value={network.seed} min={1} max={9999} step={1} onChange={(seed) => change({ seed: Math.round(seed) })} />
      </Section>
    </>
  );
}

/** The dots over what the whole network, or one chosen neuron, says. */
export function NetworkPlot({ network, trained, chosen = null, isDarkTheme }) {
  const { data, count, noise, seed } = network, dots = useMemo(() => makeData(data, { count, noise, seed }), [data, count, noise, seed]);
  const valueAt = useCallback((x) => {
    if (!chosen) return predict(trained, x);
    const [layer, index] = chosen.split("-").map(Number), { sums, outputs } = forward(trained, x);
    return layer === trained.weights.length ? outputs.at(-1)[0] : sigmoid(sums[layer - 1][index] * 2);
  }, [trained, chosen]);
  return <DotPlot dots={dots.train} held={dots.test} valueAt={valueAt} judge={!chosen} isDarkTheme={isDarkTheme} words={chosen ? ["below 0", "above 0"] : undefined} label={chosen ? "The dots, and where the chosen neuron has a sum above 0" : `${DATA_NAMES[data]}: the dots, and where the network says 0 or 1`} />;
}

export default function NetworkSection({ settings, set, training, isDarkTheme, side, lit }) {
  const { network } = settings, { picture } = training, trained = picture.network, [picked, setChosen] = useState(null);
  const output = `${trained.weights.length}-0`, [layer, index] = (picked || "0-0").split("-").map(Number), chosen = picked && picked !== output && index < trained.sizes[layer] && layer < trained.weights.length ? picked : null;
  return (
    <Columns lit={lit}
      settings={<NetworkSettings network={network} set={set} />}
      stage={<>
        <TrainingKeys training={training} />
        <div className="ai-split">
          <NetworkDrawing network={trained} chosen={chosen || output} onChoose={(id) => setChosen(id)} width={440} height={Math.max(150, Math.max(...trained.sizes) * 42 + 30)} />
          <NetworkPlot network={network} trained={trained} chosen={chosen} isDarkTheme={isDarkTheme} />
        </div>
        <p className="ai-count" role="status">{chosen ? <>Only hidden layer {layer}, neuron {index + 1}. <button type="button" className="nl-link" onClick={() => setChosen(null)}>Show the whole network</button></> : <>Right: <strong>{percent(picture.now.trainRight)}</strong> of the training dots, <strong>{percent(picture.now.testRight)}</strong> of the held-out dots</>}</p>
      </>}
      side={side({
        plain: <><p>In a <b>network</b> each neuron passes its result on to every neuron of the next layer. Layers between the inputs and the output are called <b>hidden</b>.</p><p>At first all weights are random, so the picture means nothing. Press Play: training changes the weights until the colours fit the dots. The line is the border of the decision.</p><p>Choose a neuron in the drawing to see the one line or bend that it adds.</p></>,
        numbers: <><Numbers lines={[...trained.sizes.slice(1).map((size, i) => `${size} × (${trained.sizes[i]} weights + 1 bias) = ${size * (trained.sizes[i] + 1)}`), `together: ${countNumbers(network.hidden)}`]} /><p>{chosen ? "The chosen neuron:" : "The output neuron:"}</p><Numbers lines={(() => { const [l, i] = (chosen || output).split("-").map(Number); return [...trained.weights[l - 1][i].map((weight, from) => `weight from ${l === 1 ? `x${from + 1}` : `neuron ${from + 1}`}: ${show(weight)}`), `bias: ${show(trained.biases[l - 1][i])}`]; })()} /></>,
        code: <Code>{`let from = x;\nfor (const layer of layers) {\n  from = layer.neurons.map(\n    ({ w, b }) => ${network.activation}(sum(w, from) + b)\n  );\n}\n// the last neuron uses the\n// sigmoid instead\nconst p = sigmoid(\n  sum(out.w, from) + out.b);`}</Code>,
      })}
    />
  );
}
