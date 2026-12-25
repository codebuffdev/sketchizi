import { useMemo } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import CheckField from "../../parts/CheckField.jsx";
import { BATCH, NAMES, TESTS, TEST_ROWS, THINGS, guess, habits } from "../../math/attentionTraining.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import LossChart from "../../parts/LossChart.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import TrainingKeys from "../../parts/TrainingKeys.jsx";
import { percent, show } from "../../words.js";
import { ASK_NAMES, GOOD, RATES } from "./content.js";
import { whole } from "./parts.jsx";

const LINES = [["train", "now", ""]], FLOOR = { value: Math.log(5), name: "guessing" }, ORDER = ["first", "second", "third", "fourth", "fifth"];
const right = (point) => `right: ${percent(point.right)}`;

/** "Where to look" and "More heads": the same model and the same run. */
export default function LearnSection({ section, settings: { model: chosen, training: { rate, speed }, row: { number } }, set, training, side, lit, answered }) {
  const { task, places, heads, size, seed } = chosen, { picture } = training, { model, step, now, broken } = picture, many = section === "heads";
  const row = TEST_ROWS[number - 1], { looks, answers } = guess(model, row, chosen), usual = useMemo(() => (many ? habits(model, chosen) : null), [many, model, chosen]);
  const ask = [task !== "place" && `What does ${NAMES[row.names[row.byName]]} have?`, task !== "name" && `What is on the ${ORDER[row.byPlace]} card?`].filter(Boolean), good = now.right >= GOOD;
  const [state, sign, title, text] = broken ? ["unstable", "⚡", "Unstable", "The numbers grew without limit. Try a smaller learning rate."]
    : !step ? ["start", "…", "Not trained yet", "It looks at the cards at random. Press Play."]
      : good ? ["good", "✓", `${percent(now.right)} right`, `Tested on ${TESTS} rows of cards that it never trains with.`]
        : ["learning", "↘", `${percent(now.right)} right`, "A blind guess among the five things on the table is right 20% of the time."];
  const top = looks[0], best = top.shares.indexOf(Math.max(...top.shares));
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The question"><Choice label="The question" value={task} options={Object.entries(ASK_NAMES)} onChange={(value) => set("model", { task: value })} /><CheckField label="The cards know their place" checked={places} onChange={(value) => set("model", { places: value })} /></Section>
        <Section title="The model">
          {many && <NumberSlider label="Heads" value={heads} min={1} max={3} step={1} onChange={(value) => set("model", { heads: value })} />}
          <NumberSlider label="Numbers per head" value={size} min={2} max={8} step={1} hint="For each query, key and value. Changing this starts again." onChange={(value) => set("model", { size: value })} />
          <NumberSlider label="Seed" value={seed} min={1} max={9999} step={1} onChange={(value) => set("model", { seed: value })} />
        </Section>
        <Section title="Training"><label className="nl-field">Learning rate<select value={rate} onChange={(event) => set("training", { rate: Number(event.target.value) })}>{RATES.map((value) => <option key={value} value={value}>{value}</option>)}</select></label><h3>Speed</h3><Choice label="Speed" value={speed} options={[["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]]} onChange={(value) => set("training", { speed: value })} /></Section>
      </>}
      stage={<>
        <TrainingKeys training={training} />
        <div className={`ai-verdict is-${state}`} role="status"><b aria-hidden="true">{sign}</b><div><strong>{title}</strong><p>{text}</p></div></div>
        {many && task !== "both" && <div className="ai-keys"><p>More heads help when there is more than one question.</p><button type="button" className="nl-btn" onClick={() => set("model", { task: "both" })}>Ask both at once</button></div>}
        <div className="ai-keys"><strong>{ask.join(" ")}</strong><button type="button" className="nl-btn ai-next" onClick={() => set("row", { number: (number % TESTS) + 1 })}>Other cards</button></div>
        <ol className="ai-cards" aria-label="The cards">
          {row.names.map((name, card) => { const meant = [task !== "place" && card === row.byName && "by name", task !== "name" && card === row.byPlace && "by place"].filter(Boolean).join(", "); return (
            <li key={card} className={meant ? "is-meant" : ""}><b>{NAMES[name]}</b><span>{THINGS[row.things[card]]}</span>
              {looks.map(({ shares }, head) => <div key={head} className={`ai-headbar is-${head}`}>{heads > 1 && <small>{head + 1}</small>}<i><u style={{ width: `${shares[card] * 100}%` }} /></i><small>{whole(shares[card])}</small></div>)}
              {meant && <em>{meant}</em>}
            </li>); })}
        </ol>
        <p className="ai-count" role="status">{answers.map(({ part, chances, right: thing }) => { const said = chances.indexOf(Math.max(...chances)); return <span key={part} className="ai-puzzle">{said === thing ? "✓" : "✗"} It says <strong>{THINGS[said]}</strong> ({whole(chances[said])} sure){said === thing ? "" : `, right is ${THINGS[thing]}`}</span>; })}</p>
        {many && answered("divide") && <div className="ai-scroll"><table className="ai-table"><caption>Where each head looks, as a mean over {TESTS} rows</caption><thead><tr><th scope="col">Head</th><th scope="col">Card meant by name</th><th scope="col">Card meant by place</th></tr></thead><tbody>{usual.map(({ byName, byPlace }, head) => <tr key={head}><th scope="row">{head + 1}</th><td>{task === "place" ? "–" : whole(byName)}</td><td>{task === "name" ? "–" : whole(byPlace)}</td></tr>)}</tbody></table></div>}
        <LossChart history={picture.history} lines={LINES} note={right} floor={FLOOR} />
      </>}
      side={side({
        plain: many ? <><p>A <b>head</b> is one complete look: its own queries, keys and values. With several heads the model looks at several places at once, and puts what they bring side by side.</p><p>Large language models have dozens of heads in each layer, and dozens of layers. After each look comes a network as in Chapter 1. Together that is a <b>transformer</b>, the next chapter.</p></>
          : <><p>Five cards lie in a row. Each has a name and a thing. The model gets a question and must say the thing.</p><p>The bars show where it <b>looks</b>. At first it looks everywhere. Then it learns which query fits which key, only from right and wrong answers.</p><p>It has one key for each name, plus one for each <b>place</b> in the row if you allow it. Without that, order does not exist for it.</p></>,
        numbers: <><p>{heads > 1 ? "Head 1, the" : "The"} card with the largest share ({NAMES[row.names[best]]}):</p><Numbers lines={[`query  ${top.query.map((value) => show(value, 1)).join(" ")}`, `key    ${top.keys[best].map((value) => show(value, 1)).join(" ")}`, `score  ${show(top.scores[best], 2)}`, `share  ${show(top.shares[best], 3)}`, "", `step ${step}, loss ${show(now.train)}`, `${BATCH} new rows of cards per step`]} /></>,
        code: many ? <Code>{"const seen = heads.flatMap(\n  ({ ask, key, value }) =>\n    attend(ask(question),\n      cards.map(key),\n      cards.map(value)));\nconst scores = out.map((row) =>\n  dot(row, seen));"}</Code> : <Code>{"// how the score of a card\n// changes the loss\nconst pull = values.map((v) =>\n  dot(v, slopeOfOut));\nconst mean = dot(shares, pull);\nconst blame = shares.map((s, i) =>\n  s * (pull[i] - mean));\n// then on to query and key"}</Code>,
      })}
    />
  );
}
