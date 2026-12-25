import { Section } from "../../../network-lab/NetworkFields.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import { show } from "../../words.js";
import { Plane, SentenceChoice, whole } from "./parts.jsx";
import { VECTORS, mixed, sharesOf, wordsOf } from "./sentence.js";

export default function LookSection({ settings: { text: { sentence }, look: { amounts } }, set, side, lit }) {
  const words = wordsOf(sentence), shares = sharesOf(words, amounts), moved = mixed(words, amounts), bank = words.indexOf("bank"), change = (next) => set("look", { amounts: next });
  const lean = moved[0] - moved[1];
  return (
    <Columns lit={lit}
      settings={<>
        <SentenceChoice value={sentence} set={set} />
        <Section title="Bank looks at">
          {words.map((word, index) => <NumberSlider key={index} label={`${word}${word === "bank" ? (index === bank ? " (itself)" : " (the other)") : words.indexOf(word) < index ? ` (${index + 1}th word)` : ""}`} value={amounts[index] ?? 0} min={0} max={10} step={0.5} onChange={(value) => change(Array.from({ length: 7 }, (_, at) => (at === index ? value : amounts[at] ?? 0)))} />)}
        </Section>
        <div className="ai-presets"><button type="button" className="nl-btn" onClick={() => change(Array(7).fill(1))}>All alike</button><button type="button" className="nl-btn" onClick={() => change(Array.from({ length: 7 }, (_, at) => (at === bank ? 1 : 0)))}>Only itself</button></div>
      </>}
      stage={<>
        <ol className="ai-look" aria-label="Shares of the words">{words.map((word, index) => <li key={index} className={index === bank ? "is-me" : ""}><b>{word}</b><span className="ai-share"><i style={{ height: `${shares[index] * 100}%` }} /></span><small>{whole(shares[index])}</small></li>)}</ol>
        <Plane words={words} moved={moved} />
        <p className="ai-count" role="status">The new bank is {Math.abs(lean) < 0.15 ? <strong>about both alike</strong> : <>more about <strong>{lean > 0 ? "water" : "money"}</strong></>}: [{show(moved[0], 2)}, {show(moved[1], 2)}]</p>
      </>}
      side={side({
        plain: <><p>Chapter 2 gave “bank” one row of numbers, the same in every sentence. <b>Attention</b> gives it a new row that fits this sentence: a mix of all the words here, itself included.</p><p>How much comes from each word is its <b>share</b>. All shares together are 100%.</p><p>To be easy to follow, each word has only two numbers here, picked by hand: how much it is about water, and about money. In a real model they are learned and there are thousands.</p></>,
        numbers: <><Numbers lines={[...words.map((word, index) => `${show(shares[index], 2)} · [${VECTORS[word].map((value) => value.toFixed(1)).join(", ")}]  ${word}`), `= [${show(moved[0], 2)}, ${show(moved[1], 2)}]`]} /><p>Each share is its amount divided by the sum of all amounts.</p></>,
        code: <Code>{"let bank = [0, 0];\nwords.forEach((word, i) => {\n  bank[0] += share[i] * word[0];\n  bank[1] += share[i] * word[1];\n});"}</Code>,
      })}
    />
  );
}
