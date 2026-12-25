import { useEffect, useMemo, useState } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import NetworkDrawing from "../../parts/NetworkDrawing.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import { lessonSteps } from "./lesson.js";

export default function LearnSection({ settings, set, side, lit }) {
  const { learn } = settings, lesson = useMemo(() => lessonSteps(learn), [learn.x1, learn.x2, learn.y, learn.rate, learn.seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0), step = lesson.steps[at], last = lesson.steps.length - 1;
  useEffect(() => setAt(0), [learn.seed]);
  // Each neuron shows its result once it has been worked out.
  const known = step.id === "again" ? 4 : at, outputs = step.id === "again" ? lesson.next.outputs : lesson.outputs, sums = lesson.sums;
  const values = [lesson.x, known >= 2 ? outputs[0] : known === 1 ? sums[0] : [], known >= 3 ? outputs[1] : []];
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The example">
          <NumberSlider label="Input x₁" value={learn.x1} min={-1} max={1} onChange={(x1) => set("learn", { x1 })} />
          <NumberSlider label="Input x₂" value={learn.x2} min={-1} max={1} onChange={(x2) => set("learn", { x2 })} />
          <h3>Right answer y</h3>
          <Choice label="Right answer" value={learn.y} options={[[0, "0"], [1, "1"]]} onChange={(y) => set("learn", { y })} />
        </Section>
        <Section title="Learning rate"><Choice label="Learning rate" value={learn.rate} options={[[0.1, "0.1"], [0.5, "0.5"], [1, "1"], [5, "5"]]} onChange={(rate) => set("learn", { rate })} /><p className="nl-hint">How large a step the update takes.</p></Section>
        <button type="button" className="nl-btn" onClick={() => set("learn", { seed: (learn.seed % 9999) + 1 })}>Other weights</button>
      </>}
      stage={<>
        <div className="ai-keys"><button type="button" className="nl-btn" disabled={!at} onClick={() => setAt(at - 1)}>Back</button><button type="button" className="nl-btn is-main" onClick={() => setAt(at === last ? 0 : at + 1)}>{at === last ? "From the start" : "Next step"}</button><span className="ai-steps">{at + 1} of {last + 1}</span></div>
        <div className="ai-step" role="status"><h3>{step.title}</h3><p>{step.plain}</p></div>
        <NetworkDrawing network={step.after ? lesson.after : lesson.network} lit={step.lit} numbers values={values} />
        <Numbers lines={step.lines} />
        <ol className="ai-stepper" aria-label="All steps">{lesson.steps.map((item, index) => <li key={item.id}><button type="button" aria-current={index === at ? "step" : undefined} className={index === at ? "is-on" : ""} onClick={() => setAt(index)}>{index + 1}<span className="ai-only-read">: {item.title}</span></button></li>)}</ol>
      </>}
      side={side({
        plain: <><p>Learning has four parts: make a guess (<b>forward pass</b>), measure the mistake (<b>loss</b>), find out how each weight changed that mistake (<b>gradients</b>), and move every weight a little the better way (<b>update</b>).</p><p>Going backwards from the loss to every weight is called <b>backpropagation</b>.</p></>,
        numbers: <><p>The <b>chain rule</b>: if a changes b, and b changes c, then the effect of a on c is the two effects multiplied.</p><Numbers lines={["dL/dw₁₁ = dL/dz · dz/dh₁ · dh₁/dz₁ · dz₁/dw₁₁", "        = (p − y) · v₁ · (1 − h₁²) · x₁"]} /><p>“dL/dw” is read as: how much L changes when w grows a little.</p></>,
        code: <><p>This step in code:</p><Code>{step.code}</Code></>,
      })}
    />
  );
}
