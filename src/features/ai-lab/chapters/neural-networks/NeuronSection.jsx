import { useCallback, useMemo } from "react";
import { Section } from "../../../network-lab/NetworkFields.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import DotPlot from "../../parts/DotPlot.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import { NEURON_DOTS, chanceOf, rightOf, sumOf } from "./neuron.js";
import { inSum, show } from "../../words.js";

export default function NeuronSection({ settings, set, isDarkTheme, side, lit, work }) {
  const neuron = settings.neuron, { w1, w2, b, x1, x2 } = neuron, change = (key) => (value) => set("neuron", { [key]: value });
  const valueAt = useCallback((x) => chanceOf({ w1, w2, b }, x), [w1, w2, b]);
  const z = sumOf(neuron, [x1, x2]), p = chanceOf(neuron, [x1, x2]), right = useMemo(() => rightOf({ w1, w2, b }), [w1, w2, b]);
  // Only after the prediction about the bias: before it, this line would give the answer away.
  const told = work.answers.some(({ id }) => id === "bias"), long = 3 / Math.hypot(w1, w2);
  const unbiased = told && b !== 0 && (w1 !== 0 || w2 !== 0) ? [[-w2 * long, w1 * long], [w2 * long, -w1 * long]] : null;
  const n = (value) => inSum(value, 2);
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The neuron">
          <NumberSlider label="Weight w₁" value={w1} min={-3} max={3} onChange={change("w1")} />
          <NumberSlider label="Weight w₂" value={w2} min={-3} max={3} onChange={change("w2")} />
          <NumberSlider label="Bias b" value={b} min={-3} max={3} onChange={change("b")} />
        </Section>
        <Section title="The chosen dot">
          <NumberSlider label="Input x₁" value={x1} min={-1} max={1} onChange={change("x1")} />
          <NumberSlider label="Input x₂" value={x2} min={-1} max={1} hint="Or click in the picture." onChange={change("x2")} />
        </Section>
        <button type="button" className="nl-btn" onClick={() => set("neuron", null)}>Back to the start</button>
      </>}
      stage={<>
        <div className="ai-sum nl-mono" role="status" aria-label="The sum with the present numbers">
          <p>z = w₁·x₁ + w₂·x₂ + b</p>
          <p>z = {n(w1)}·{n(x1)} + {n(w2)}·{n(x2)} + {n(b)}</p>
          <p>z = {n(w1 * x1)} + {n(w2 * x2)} + {n(b)} = <strong>{show(z, 2)}</strong></p>
          <p className="ai-says">{Math.abs(z) < 1e-9 ? "Exactly 0: on the line." : `${z > 0 ? "Above" : "Below"} 0, so it says ${z > 0 ? "1 ▲" : "0 ●"}`} <small>(chance of 1: {show(p, 2)})</small></p>
        </div>
        <DotPlot dots={NEURON_DOTS} valueAt={valueAt} before={unbiased} beforeName="the line with bias 0" chosen={[x1, x2]} onChoose={([a, c]) => set("neuron", { x1: a, x2: c })} isDarkTheme={isDarkTheme} label={`Two groups of dots and the line of this neuron. ${right} of ${NEURON_DOTS.length} dots are on the right side.`} />
        <p className="ai-count" role="status"><strong>{right} of {NEURON_DOTS.length}</strong> dots are on the right side</p>
      </>}
      side={side({
        plain: <><p>A <b>neuron</b> is a small sum. It multiplies each input by a <b>weight</b> (how much this input counts), adds the results, and adds a <b>bias</b> (a head start that does not depend on the input).</p><p>Is the sum above 0, it says 1; below 0, it says 0. The line in the picture is where the sum is exactly 0.</p></>,
        numbers: <><p>For the chosen dot:</p><Numbers lines={[`w₁·x₁ = ${n(w1)}·${n(x1)} = ${show(w1 * x1)}`, `w₂·x₂ = ${n(w2)}·${n(x2)} = ${show(w2 * x2)}`, `z = ${show(z)}`, `p = 1/(1 + e^(−z)) = ${show(p)}`]} /><p>The line: {w1 === 0 && w2 === 0 ? "both weights are 0, so there is none." : w2 === 0 ? `x₁ = ${show(-b / w1)}` : `x₂ = ${show(-w1 / w2)}·x₁ + ${inSum(-b / w2)}`}</p><p>p is the <b>sigmoid</b> of z: it turns any number into a chance between 0 and 1. Darker colour means more sure.</p></>,
        code: <Code>{`function neuron(x, w, b) {\n  return w[0] * x[0]\n       + w[1] * x[1] + b;\n}\n\nconst z = neuron(\n  [${x1}, ${x2}],\n  [${w1}, ${w2}], ${b});\n// ${show(z)}\nconst says = z > 0 ? 1 : 0;`}</Code>,
      })}
    />
  );
}
