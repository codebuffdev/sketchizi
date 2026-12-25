import { useMemo } from "react";
import { Section } from "../../../network-lab/NetworkFields.jsx";
import { learnJoins, nameOf } from "../../math/pieces.js";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import NumberSlider from "../../parts/NumberSlider.jsx";
import TextBox from "../../parts/TextBox.jsx";
import Tokens from "../../parts/Tokens.jsx";
import { MAX_TEXT, PICKS_SHOWN, tokensOf } from "./content.js";

const drawn = (text) => text.replaceAll(" ", "␣").replaceAll("\n", "↵").replaceAll("\t", "⇥");
export default function PiecesSection({ settings: { pieces: { text, picks } }, set, side, lit, answered }) {
  const { chunks, joins, pairs } = useMemo(() => learnJoins(text, picks), [text, picks]);
  const name = (id) => nameOf(id, joins), items = chunks.flat().map((id) => ({ id, text: name(id) })), first = useMemo(() => tokensOf(learnJoins(text, []).chunks), [text]);
  const last = joins.at(-1), done = joins.length, change = (next) => set("pieces", { picks: next }), real = picks.slice(0, done), full = done >= 60, open = answered("first-pair") || done > 0;
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The text"><TextBox label="Learn from this text" value={text} max={MAX_TEXT} rows={5} hint="A new text starts without joins." onChange={(value) => set("pieces", { text: value, picks: [] })} /></Section>
        <Section title="Joins">
          <NumberSlider label="Number of joins" value={done} min={0} max={60} step={1} hint="More joins always take the most common pair." onChange={(value) => { const size = Math.round(value); change(size <= done ? real.slice(0, size) : [...real, ...Array(size - done).fill(0)]); }} />
        </Section>
        <button type="button" className="nl-btn" onClick={() => set("pieces", null)}>Back to the start</button>
      </>}
      stage={<>
        <div className="ai-keys">
          <button type="button" className="nl-btn is-main" disabled={!pairs.length || full} onClick={() => change([...real, 0])}>Join the most common</button>
          <button type="button" className="nl-btn" disabled={!done} onClick={() => change(real.slice(0, -1))}>Undo a join</button>
          <button type="button" className="nl-btn" disabled={!done} onClick={() => change([])}>Reset</button>
          <span className="ai-steps">{done} {done === 1 ? "join" : "joins"}</span>
        </div>
        <p className="ai-says" role="status">{last ? <>“{drawn(name(last.a))}” and “{drawn(name(last.b))}” became one token, number {last.id}. They stood together {last.count} {last.count === 1 ? "time" : "times"}.</> : "Not joined yet: every byte is a token of its own."}</p>
        <Tokens items={items} label="The text in its present pieces" ids={false} lit={last?.id ?? null} />
        <p className="ai-count"><strong>{items.length}</strong> tokens{done > 0 && <> instead of {first}</>}</p>
        {!open ? <div className="ai-wait is-low"><p>Answer “<b>Which two neighbours are joined first?</b>” first. Then the counts appear here.</p></div> : (
          <div className="ai-scroll"><table className="ai-table"><caption>Neighbours, the most common first. Join any of them.</caption><thead><tr><th scope="col">Pair</th><th scope="col">Together</th><th scope="col">Becomes</th><th scope="col"><span className="ai-only-read">Action</span></th></tr></thead><tbody>
            {pairs.slice(0, PICKS_SHOWN).map((pair, index) => <tr key={`${pair.a}-${pair.b}`}><th scope="row" className="nl-mono">{drawn(name(pair.a))} + {drawn(name(pair.b))}</th><td>{pair.count}</td><td className="nl-mono">{drawn(nameOf(256 + done, [...joins, { ...pair, id: 256 + done }]))}</td><td><button type="button" className="nl-btn is-small" disabled={full} aria-label={`Join ${drawn(name(pair.a))} and ${drawn(name(pair.b))}`} onClick={() => change([...real, index])}>Join</button></td></tr>)}
            {!pairs.length && <tr><th scope="row">No pair is left: every word is one token.</th><td /><td /><td /></tr>}
          </tbody></table></div>
        )}
      </>}
      side={side({
        plain: <><p>The rule is simple: <b>count</b> which two neighbours stand together most often, <b>join</b> them into a new token, and begin again. This is called <b>byte-pair encoding</b>.</p><p>Nobody tells it what a word is. Words such as “shells” appear by themselves because they are common. Joins never cross from one word into the next.</p></>,
        numbers: <><Numbers lines={joins.length ? joins.slice(-10).map((join) => `${join.id} = ${join.a} + ${join.b}   ${drawn(name(join.id))}`) : ["no joins yet"]} /><p>{joins.length > 10 ? "The last 10 joins. " : ""}Large language models use the same method with 50,000 to 200,000 joins, learned from very much more text.</p></>,
        code: <Code>{"while (joins.length < wanted) {\n  const { a, b } =\n    mostCommonPair(text);\n  const id = 256 + joins.length;\n  joins.push({ a, b, id });\n  text = join(text, a, b, id);\n}"}</Code>,
      })}
    />
  );
}
