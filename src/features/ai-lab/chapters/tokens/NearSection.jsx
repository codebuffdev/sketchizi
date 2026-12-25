import { Fold, Section } from "../../../network-lab/NetworkFields.jsx";
import { idOf } from "../../math/corpus.js";
import { dot, lengthOf, similarity } from "../../math/vectors.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import TrainingKeys from "../../parts/TrainingKeys.jsx";
import { show } from "../../words.js";
import { WordSettings } from "./MeaningSection.jsx";
import WordSelect from "./WordSelect.jsx";
import { PUZZLES, nearestWords, vectorOf, wordSum } from "./reading.js";

/** Two arrows with the true angle between them. */
function Angle({ value, one, two }) {
  const angle = Math.acos(value), x = 130 + Math.cos(angle) * 96, y = 112 - Math.sin(angle) * 96;
  return (
    <svg className="ai-angle" viewBox="0 0 290 136" role="img" aria-label={`The angle between ${one} and ${two} is ${Math.round((angle * 180) / Math.PI)} degrees`}>
      <path className="ai-arrow" d="M130 112H226" /><path className="ai-arrow is-two" d={`M130 112L${x} ${y}`} />
      <text className="ai-word-name" x="232" y="116">{one}</text><text className="ai-word-name" x={x} y={Math.max(11, y - 6)} textAnchor="middle">{two}</text>
      <text className="ai-tick" x="130" y="130" textAnchor="middle">{Math.round((angle * 180) / Math.PI)}°</text>
    </svg>
  );
}
function Bars({ rows, caption }) {
  return <table className="ai-table ai-bars"><caption>{caption}</caption><tbody>{rows.map(({ word, value }) => <tr key={word}><th scope="row">{word}</th><td><i style={{ width: `${Math.max(0, value) * 100}%` }} /></td><td>{show(value, 2)}</td></tr>)}</tbody></table>;
}

export default function NearSection({ settings, set, training, side, lit, answered }) {
  const { near: { word, a, b, c }, words, training: { rate, speed } } = settings, { vectors, step } = training.picture, at = (name) => vectorOf(vectors, name);
  const close = nearestWords(vectors, at(word), [word]).slice(0, 6), best = close[0], sum = wordSum(vectors, a, b, c).slice(0, 4), told = answered("king"), bank = answered("bank");
  const alike = (one, two) => show(similarity(at(one), at(two)), 2);
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="Nearest words"><WordSelect label="Word" value={word} onChange={(value) => set("near", { word: value })} /></Section>
        <Section title="A sum with words"><WordSelect label="Start with" value={a} onChange={(value) => set("near", { a: value })} /><WordSelect label="Subtract" value={b} onChange={(value) => set("near", { b: value })} /><WordSelect label="Add" value={c} onChange={(value) => set("near", { c: value })} />
          <div className="ai-presets">{PUZZLES.map(([one, two, three]) => <button key={one} type="button" className="nl-btn" onClick={() => set("near", { a: one, b: two, c: three })}>{one}</button>)}</div></Section>
        <Fold title="Words and training" note={`${words.size} numbers`}><WordSettings words={words} rate={rate} speed={speed} set={set} /></Fold>
      </>}
      stage={<>
        <TrainingKeys training={training} />
        {!step && <p className="ai-verdict is-start" role="status"><b aria-hidden="true">…</b><span>The numbers are still random. Press Play and watch the lists change.</span></p>}
        <div className="ai-split">
          <Bars rows={close} caption={`Nearest to “${word}”`} />
          <Angle one={word} two={best.word} value={best.value} />
        </div>
        <div className="ai-step"><h3>{a} − {b} + {c}</h3></div>
        {told ? <><Bars rows={sum} caption="Closest to the result. The three words themselves do not count." />
          <p className="ai-count" role="status">{PUZZLES.map(([one, two, three, right]) => { const got = wordSum(vectors, one, two, three)[0].word; return <span key={one} className="ai-puzzle">{got === right ? "✓" : "✗"} {one} − {two} + {three} = <strong>{got}</strong></span>; })}</p></>
          : <div className="ai-wait is-low"><p>Answer “<b>Take the numbers of king…</b>” first. Then the result appears here.</p></div>}
        {bank && <div className="ai-scroll"><table className="ai-table"><caption>One word, two meanings</caption><tbody>{[["bank", "river"], ["bank", "money"], ["river", "money"]].map(([one, two]) => <tr key={one + two}><th scope="row">{one} and {two}</th><td>{alike(one, two)}</td></tr>)}</tbody></table></div>}
      </>}
      side={side({
        plain: <><p>Two words are close when their arrows point the same way. The measure is the <b>similarity</b>: 1 for the same direction, 0 for a right angle, −1 for opposite.</p><p>Directions can mean something too. The step from “man” to “woman” is about the same as from “king” to “queen”, so you can calculate with words.</p><p>With 2 to 4 numbers per word the three sums are rarely right at the same time. With 8 they mostly are. They can still flicker, because every step moves the numbers a little.</p></>,
        numbers: <><p>{word} and {best.word}:</p><Numbers lines={[`multiplied   ${show(dot(at(word), at(best.word)))}`, `length 1     ${show(lengthOf(at(word)))}`, `length 2     ${show(lengthOf(at(best.word)))}`, `similarity   ${show(best.value)}`, `= ${show(dot(at(word), at(best.word)), 2)} / (${show(lengthOf(at(word)), 2)} · ${show(lengthOf(at(best.word)), 2)})`]} /></>,
        code: <Code>{`const v = table[${idOf(a)}].map((x, i) =>\n  x - table[${idOf(b)}][i]\n    + table[${idOf(c)}][i]);\n// ${a} − ${b} + ${c}\n\nconst closest = words\n  .filter(notOneOfTheThree)\n  .sort((p, q) =>\n    similarity(table[q], v) -\n    similarity(table[p], v))[0];`}</Code>,
      })}
    />
  );
}
