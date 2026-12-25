import { Section } from "../../../network-lab/NetworkFields.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import { inSum, show } from "../../words.js";
import { Plane, SentenceChoice, whole } from "./parts.jsx";
import { KEYS, VECTORS, askWith, wordsOf } from "./sentence.js";

const pair = (row) => `[${row.map((value) => value.toFixed(1)).join(", ")}]`;
export default function AskSection({ settings: { text: { sentence }, ask: { water, money } }, set, side, lit }) {
  const words = wordsOf(sentence), { scores, shares, out } = askWith(words, [water, money]), best = shares.indexOf(Math.max(...shares)), key = KEYS[words[best]];
  return (
    <Columns lit={lit}
      settings={<>
        <SentenceChoice value={sentence} set={set} />
        <Section title="The query of bank"><NumberSlider label="Looks for water" value={water} min={-4} max={4} step={0.1} onChange={(value) => set("ask", { water: value })} /><NumberSlider label="Looks for money" value={money} min={-4} max={4} step={0.1} onChange={(value) => set("ask", { money: value })} hint="At 0 and 0 it asks for nothing, so every word gets the same share." /></Section>
        <button type="button" className="nl-btn" onClick={() => set("ask", null)}>Back to the start</button>
      </>}
      stage={<>
        <div className="ai-scroll"><table className="ai-table ai-rows"><caption>Bank asks with the query {pair([water, money])}</caption><thead><tr><th scope="col">Word</th><th scope="col">Key</th><th scope="col">Score</th><th scope="col">Share</th><th scope="col"><span className="ai-only-read">Picture</span></th><th scope="col">Value</th></tr></thead><tbody>
          {words.map((word, index) => <tr key={index}><th scope="row">{word}</th><td className="nl-mono">{pair(KEYS[word])}</td><td>{show(scores[index], 2)}</td><td>{whole(shares[index])}</td><td className="ai-wide"><i style={{ width: `${shares[index] * 100}%` }} /></td><td className="nl-mono">{pair(VECTORS[word])}</td></tr>)}
        </tbody></table></div>
        <Plane words={words} moved={out} />
      </>}
      side={side({
        plain: <><p>In the last section you chose the shares. Here a sum does it, with three rows of numbers for each word:</p><p>The <b>query</b> is what a word looks for. The <b>key</b> is by what a word can be found. The <b>value</b> is what it hands over.</p><p>Query and key are multiplied to a <b>score</b>. <b>Softmax</b>, known from Chapter 2, turns the scores into shares, and the shares mix the values. That is all of attention.</p><p>These keys are picked by hand. Soon the lab learns them.</p></>,
        numbers: <><p>The word with the largest share, {words[best]}:</p><Numbers lines={[`${inSum(water, 1)} · ${key[0].toFixed(1)} + ${inSum(money, 1)} · ${key[1].toFixed(1)}`, `= ${show(water * key[0] + money * key[1], 2)}   query times key`, `/ ${show(Math.SQRT2, 2)}   root of 2 numbers`, `= ${show(scores[best], 2)}   score`, `share ${show(shares[best], 3)}   after softmax`]} /></>,
        code: <Code>{"const scores = keys.map((key) =>\n  dot(query, key) /\n    Math.sqrt(key.length));\nconst shares = softmax(scores);\nconst out = mix(shares, values);"}</Code>,
      })}
    />
  );
}
