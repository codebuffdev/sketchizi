import { useMemo } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import { MAP_WORDS, SENTENCES, WORDS } from "../../math/corpus.js";
import { BATCH, BEST_LOSS, BLIND_LOSS, PAIRS, REACH } from "../../math/wordTraining.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import LossChart from "../../parts/LossChart.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import TrainingKeys from "../../parts/TrainingKeys.jsx";
import WordMap from "../../parts/WordMap.jsx";
import { show } from "../../words.js";
import { RATES } from "./content.js";
import { atHome, vectorOf } from "./reading.js";

const LINES = [["train", "now", ""]], FLOOR = { value: BEST_LOSS, name: "best possible" };
export function WordSettings({ words, rate, speed, set }) {
  return (
    <>
      <Section title="The words"><NumberSlider label="Numbers per word" value={words.size} min={2} max={8} step={1} hint={`${WORDS.length} words × ${words.size} numbers. Changing this starts again.`} onChange={(size) => set("words", { size })} /><NumberSlider label="Seed" value={words.seed} min={1} max={9999} step={1} hint="The same seed gives the same result." onChange={(seed) => set("words", { seed })} /></Section>
      <Section title="Training"><label className="nl-field">Learning rate<select value={rate} onChange={(event) => set("training", { rate: Number(event.target.value) })}>{RATES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><h3>Speed</h3><Choice label="Speed" value={speed} options={[["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]]} onChange={(value) => set("training", { speed: value })} /></Section>
    </>
  );
}

export default function MeaningSection({ settings: { words, training: { rate, speed } }, set, training, side, lit }) {
  const { picture } = training, { vectors, step, now, broken } = picture;
  const rows = useMemo(() => MAP_WORDS.map((word) => vectorOf(vectors, word)), [vectors]), home = useMemo(() => atHome(vectors), [vectors]), away = MAP_WORDS.filter((word) => !home.includes(word)), all = !away.length && step > 0;
  const [state, sign, title, text] = broken ? ["unstable", "⚡", "Unstable", "The numbers grew without limit. Try a smaller learning rate."]
    : !step ? ["start", "…", "Not trained yet", "All numbers are random, so the map means nothing. Press Play."]
      : all ? ["good", "✓", `All ${MAP_WORDS.length} words are next to their own kind`, "The lab was never told these kinds. It only guessed neighbours."]
        : ["learning", "↘", `${home.length} of ${MAP_WORDS.length} words are next to their own kind`, `Not yet: ${away.slice(0, 6).join(", ")}${away.length > 6 ? " …" : ""}`];
  return (
    <Columns lit={lit}
      settings={<><WordSettings words={words} rate={rate} speed={speed} set={set} /><Section title="The sentences"><p className="nl-hint">{SENTENCES.length} made-up sentences, for example:</p><ul className="ai-examples">{SENTENCES.slice(0, 7).map((sentence, index) => <li key={index}>{sentence}</li>)}</ul></Section></>}
      stage={<>
        <TrainingKeys training={training} />
        <div className={`ai-verdict is-${state}`} role="status"><b aria-hidden="true">{sign}</b><div><strong>{title}</strong><p>{text}</p></div></div>
        <div className="ai-split is-map"><WordMap words={MAP_WORDS} vectors={rows} away={away} /><LossChart history={picture.history} lines={LINES} note={() => ""} floor={FLOOR} /></div>
      </>}
      side={side({
        plain: <><p>The task: here is one word, <b>guess the words next to it</b> (up to {REACH} on each side). That is all. This method is called <b>skip-gram</b>.</p><p>Words that have the same neighbours need the same guesses, so training gives them similar numbers. That is how meaning gets in: a word is known by the words around it.</p><p>The map lays {words.size} numbers per word flat into 2, so some distances are only roughly right. A real model learns from billions of words, not from {SENTENCES.length} sentences.</p></>,
        numbers: <><Numbers lines={[`step            ${step}`, `loss            ${show(now.train)}`, `blind guessing  ${show(BLIND_LOSS)}`, `best possible   ${show(BEST_LOSS)}`, `pairs           ${PAIRS.length}`, `pairs per step  ${BATCH}`]} /><p>Blind guessing gives each of the {WORDS.length} words the same chance: ln({WORDS.length}) = {show(BLIND_LOSS)}.</p></>,
        code: <Code>{`for (const [word, next] of pairs) {\n  const v = table[word];\n  const chances = softmax(\n    out.map((o) => dot(o, v)));\n  // guess minus right answer\n  const blame = chances.map(\n    (p, i) => p - (i === next));\n  // then back to out and to v\n}`}</Code>,
      })}
    />
  );
}
