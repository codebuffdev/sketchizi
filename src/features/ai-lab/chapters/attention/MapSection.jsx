import { Section } from "../../../network-lab/NetworkFields.jsx";
import CheckField from "../../parts/CheckField.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import { show } from "../../words.js";
import { SentenceChoice, whole } from "./parts.jsx";
import { VECTORS, lookAround, wordsOf } from "./sentence.js";

export default function MapSection({ settings: { text: { sentence }, map: { back, reversed, word } }, set, side, lit, answered }) {
  const words = reversed ? wordsOf(sentence).reverse() : wordsOf(sentence), looks = lookAround(words, back), at = Math.min(word, words.length - 1), chosen = looks[at];
  const banks = words.flatMap((name, index) => (name === "bank" ? [index] : [])), told = !reversed || answered("order");
  return (
    <Columns lit={lit}
      settings={<>
        <SentenceChoice value={sentence} set={set} />
        <Section title="Looking"><CheckField label="Only look back" checked={back} onChange={(value) => set("map", { back: value })} /><CheckField label="Reverse the sentence" checked={reversed} onChange={(value) => set("map", { reversed: value })} /></Section>
        <Section title="Look closer at"><div className="ai-presets">{words.map((name, index) => <button key={index} type="button" className="nl-btn" aria-pressed={index === at} onClick={() => set("map", { word: index })}>{index === at ? "• " : ""}{name}</button>)}</div></Section>
      </>}
      stage={<>
        <div className="ai-scroll"><table className="ai-table ai-heat"><caption>Each row is one word that looks. The row adds up to 100%.</caption><thead><tr><th scope="col"><span className="ai-only-read">Looks at</span></th>{words.map((name, index) => <th key={index} scope="col">{name}</th>)}</tr></thead><tbody>
          {looks.map(({ shares }, row) => <tr key={row} className={row === at ? "is-lit" : ""}><th scope="row">{row === at ? "→ " : ""}{words[row]}</th>{shares.map((share, index) => <td key={index} style={{ "--ai-part": `${Math.round(share * 70)}%` }}>{back && index > row ? <span aria-label="may not look">–</span> : whole(share)}</td>)}</tr>)}
        </tbody></table></div>
        <div className="ai-scroll"><table className="ai-table"><caption>What bank becomes</caption><thead><tr><th scope="col" /><th scope="col">About water</th><th scope="col">About money</th></tr></thead><tbody>
          <tr><th scope="row">Before, in every sentence</th>{VECTORS.bank.map((value, index) => <td key={index}>{show(value, 2)}</td>)}</tr>
          {banks.map((index) => <tr key={index}><th scope="row">After looking{banks.length > 1 ? `, word ${index + 1}` : ""}</th>{looks[index].out.map((value, part) => <td key={part}>{told ? show(value, 2) : "?"}</td>)}</tr>)}
        </tbody></table></div>
        {!told && <p className="ai-count">Answer “<b>You put the sentence in reverse order…</b>” first. Then the numbers appear.</p>}
        {told && banks.length > 1 && <p className="ai-count" role="status">{back ? "Looking only back, the two banks see different words, so they become different." : "Both banks see the same words, so they stay exactly alike. Attention alone does not know which one stands next to river."}</p>}
      </>}
      side={side({
        plain: <><p>Every word asks at the same time, and every word can be found. This is called <b>self-attention</b>: the sentence looks at itself.</p><p>Here the queries and keys are simply the word’s own two numbers, so words about the same thing find each other.</p><p><b>Only look back</b> is how models that write text work. They must guess the next word without seeing it.</p></>,
        numbers: <><p>“{words[at]}” (word {at + 1}) looks:</p><Numbers lines={words.map((name, index) => `${name.padEnd(6)} score ${back && index > at ? "−∞" : show(chosen.scores[index], 2).padStart(5)}  share ${show(chosen.shares[index], 2)}`)} /></>,
        code: <Code>{`const news = words.map((_, i) => {\n  const scores = keys.map(\n    (key, j) =>${back ? " j > i\n      ? -Infinity\n      :" : "\n     "} dot(queries[i], key) /\n        Math.sqrt(key.length));\n  return mix(softmax(scores),\n    values);\n});`}</Code>,
      })}
    />
  );
}
