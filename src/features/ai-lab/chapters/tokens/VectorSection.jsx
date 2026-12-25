import { Section } from "../../../network-lab/NetworkFields.jsx";
import { WORDS, idOf } from "../../math/corpus.js";
import { similarity } from "../../math/vectors.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import { inSum, show } from "../../words.js";
import WordSelect from "./WordSelect.jsx";

const oneHot = (at) => WORDS.map((_, index) => (index === at ? 1 : 0));
export default function VectorSection({ settings: { vector: { word, other }, words: { size } }, set, training, side, lit, answered }) {
  const { vectors, step } = training.picture, at = idOf(word), row = vectors[at], from = Math.min(Math.max(0, at - 2), WORDS.length - 5), rows = [0, 1, 2, 3, 4].map((index) => from + index);
  const told = answered("one-hot"), looked = answered("look-up");
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The word"><WordSelect label="Word" value={word} onChange={(value) => set("vector", { word: value })} /><WordSelect label="Compare it with" value={other} onChange={(value) => set("vector", { other: value })} /></Section>
        <Section title="The table"><p className="nl-hint">{WORDS.length} words with {size} numbers each: {WORDS.length * size} numbers to learn. {step ? `They are from the training, after ${step} steps.` : "They are still random; the next section trains them."}</p></Section>
      </>}
      stage={<>
        <div className="ai-step"><h3>1. The word becomes a number</h3><p>“{word}” is number <b>{at}</b> in the list of {WORDS.length} words. The number itself says nothing about cats, kings or rivers.</p></div>
        <div className="ai-step"><h3>2. The number becomes a row with a single 1</h3><div className="ai-hot" role="img" aria-label={`${WORDS.length} places, all 0 except place ${at}, which is 1`}>{oneHot(at).map((value, index) => <i key={index} className={value ? "is-on" : ""}>{value}</i>)}</div></div>
        <div className="ai-step"><h3>3. The row times the table</h3><p>The table has one row of {size} numbers for each word.</p></div>
        <div className="ai-scroll"><table className="ai-table ai-rows"><caption>5 of the {WORDS.length} rows</caption><thead><tr><th scope="col">Word</th>{row.map((_, index) => <th key={index} scope="col">{index + 1}</th>)}</tr></thead><tbody>
          {rows.map((index) => <tr key={index} className={index === at && looked ? "is-lit" : ""}><th scope="row">{index === at && looked ? "→ " : ""}{WORDS[index]} <small>× {index === at ? 1 : 0}</small></th>{vectors[index].map((value, column) => <td key={column}>{show(value, 2)}</td>)}</tr>)}
        </tbody></table></div>
        {looked ? <div className="ai-sum nl-mono" role="status"><p className="ai-says">What comes out is the row of “{word}”:</p><p>[{row.map((value) => show(value, 2)).join(", ")}]</p></div> : <div className="ai-wait is-low"><p>Answer “<b>You multiply that row by the table…</b>” first. Then the result appears here.</p></div>}
        {told && <div className="ai-scroll"><table className="ai-table"><caption>How alike are “{word}” and “{other}”? 1 is the same, 0 is nothing in common.</caption><tbody><tr><th scope="row">As rows with a single 1</th><td>{show(similarity(oneHot(at), oneHot(idOf(other))), 2)}</td></tr><tr><th scope="row">As rows of the table{step ? `, after ${step} steps` : ", not trained yet"}</th><td>{show(similarity(row, vectors[idOf(other)]), 2)}</td></tr></tbody></table></div>}
      </>}
      side={side({
        plain: <><p>A token number is only a name. So each token gets a whole row of numbers instead: its <b>embedding</b>, also called its <b>vector</b> (a list of numbers).</p><p>With several numbers, words can be alike in one way and different in another. At the start the rows are random. The next section trains them, just as the weights in Chapter 1.</p></>,
        numbers: looked ? <><p>The first number that comes out, place by place:</p><Numbers lines={[...rows.map((index) => `${index === at ? 1 : 0} · ${inSum(vectors[index][0], 2)}   ${WORDS[index]}`), `+ 0 · … (${WORDS.length - 5} more)`, `= ${show(row[0], 2)}`]} /></> : <p>Answer the second question first; the numbers would give it away.</p>,
        code: <Code>{`// looking up …\nconst vector = table[${at}];\n\n// … is the same as multiplying\nconst same = columns.map((column) =>\n  sum(oneHot.map((value, i) =>\n    value * table[i][column])));`}</Code>,
      })}
    />
  );
}
