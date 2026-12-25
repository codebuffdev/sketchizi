import { Choice, Fold, Section } from "../../../network-lab/NetworkFields.jsx";
import { diagnose } from "../../math/diagnose.js";
import { BATCH } from "../../math/training.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import LossChart from "../../parts/LossChart.jsx";
import { RATES } from "./content.js";
import { NetworkPlot, NetworkSettings } from "./NetworkSection.jsx";
import TrainingKeys from "../../parts/TrainingKeys.jsx";
import { percent, show } from "../../words.js";

const SAYS = {
  start: ["…", "Not trained yet", "The weights are random. Press Play."],
  learning: ["↘", "Learning", "The loss is falling. Let it go on."],
  waiting: ["→", "Flat for now", "The loss hardly moves yet. Hard shapes such as the spiral often stay flat for a while and then fall."],
  slow: ["→", "Too slow", "The loss hardly falls because each step is tiny. Try a larger learning rate."],
  stuck: ["→", "Stuck", "The loss no longer falls. This network cannot draw the shape, or it got caught in a bad place. Try another activation, more neurons or another seed."],
  unstable: ["⚡", "Unstable", "The loss jumps instead of falling: the steps are too large and overshoot. Try a smaller learning rate."],
  overfit: ["⇅", "Overfitting", "The training loss falls, but the held-out loss has risen again. The network learns the training dots by heart. Try more dots, a smaller network, or stop earlier."],
  good: ["✓", "It works", "At least 95% of both kinds of dots are right."],
};
const PRESETS = [
  ["Too slow", { network: { data: "circle", hidden: [4], activation: "tanh", count: 200, noise: 0.03 }, training: { rate: 0.003 } }],
  ["Unstable", { network: { data: "circle", hidden: [8, 8], activation: "tanh", count: 200, noise: 0.03 }, training: { rate: 10 } }],
  ["Overfits", { network: { data: "circle", hidden: [8, 8], activation: "tanh", count: 60, noise: 0.25 }, training: { rate: 0.3 } }],
];

export default function TrainingSection({ settings, set, apply, training, isDarkTheme, side, lit }) {
  const { network, training: { rate, speed } } = settings, { picture } = training, state = diagnose(picture, rate), [sign, title, text] = SAYS[state], { now } = picture;
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="Training">
          <label className="nl-field">Learning rate<select value={rate} onChange={(event) => set("training", { rate: Number(event.target.value) })}>{RATES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <p className="nl-hint">How large each step is. Changing it starts the training again.</p>
          <h3>Speed</h3>
          <Choice label="Speed" value={speed} options={[["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]]} onChange={(value) => set("training", { speed: value })} />
        </Section>
        <Section title="See what goes wrong"><div className="ai-presets">{PRESETS.map(([name, changes]) => <button key={name} type="button" className="nl-btn" onClick={() => apply(changes, true)}>{name}</button>)}</div></Section>
        <Fold title="Dots and network" note={network.hidden.join("-")}><NetworkSettings network={network} set={set} /></Fold>
      </>}
      stage={<>
        <TrainingKeys training={training} />
        <div className={`ai-verdict is-${state}`} role="status"><b aria-hidden="true">{sign}</b><div><strong>{title}</strong><p>{text}</p></div></div>
        <div className="ai-split">
          <LossChart history={picture.history} />
          <NetworkPlot network={network} trained={picture.network} isDarkTheme={isDarkTheme} />
        </div>
      </>}
      side={side({
        plain: <><p>Training repeats the update from the last section. Each <b>step</b> takes {BATCH} dots, works out their average gradients and moves all weights once. The <b>learning rate</b> is the size of that move.</p><p>Three of every ten dots are <b>held out</b>: the network is tested on them but never trained on them. If it only does well on the training dots, it has learned them by heart instead of the shape.</p></>,
        numbers: <Numbers lines={[`step              ${picture.step}`, `training loss     ${show(now.train)}`, `held-out loss     ${show(now.test)}`, `training right    ${percent(now.trainRight)}`, `held out right    ${percent(now.testRight)}`, `once through all  ${Math.floor((network.count * 0.7) / BATCH)} steps`, "guessing          loss 0.693"]} />,
        code: <Code>{`for (let step = 0; ; step++) {\n  const dots = next(${BATCH});\n  const slopes =\n    gradients(network, dots);\n  network = update(\n    network, slopes, ${rate});\n}`}</Code>,
      })}
    />
  );
}
