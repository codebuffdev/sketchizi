// Shared by the screens of this chapter.
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import { placeNames } from "../../parts/WordMap.jsx";
import { SENTENCE_NAMES } from "./content.js";
import { SENTENCES, VECTORS } from "./sentence.js";

export const whole = (share) => `${Math.round(share * 100)}%`;

export function SentenceChoice({ value, set }) {
  return <Section title="The sentence"><Choice label="The sentence" value={value} options={Object.entries(SENTENCE_NAMES)} onChange={(sentence) => set("text", { sentence })} /><p className="nl-hint">“{SENTENCES[value]}”</p></Section>;
}

const W = 440, H = 380, LEFT = 40, BOTTOM = 34, MOST = 3.4, x = (value) => LEFT + (value / MOST) * (W - LEFT - 14), y = (value) => H - BOTTOM - (value / MOST) * (H - BOTTOM - 14);
/** The words by their two numbers, and where "bank" lands after the mix. A line shows the way. */
export function Plane({ words, moved, word = "bank" }) {
  const all = [...new Set(words)], spots = [...all.map((name) => ({ word: name, x: x(VECTORS[name][0]), y: y(VECTORS[name][1]) })), { word: `new ${word}`, x: x(moved[0]), y: y(moved[1]) }], names = placeNames(spots), from = spots[all.indexOf(word)], to = spots.at(-1);
  return (
    <figure className="ai-map is-plane">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${word} moves from ${VECTORS[word].join(", ")} to ${moved.map((value) => value.toFixed(2)).join(", ")}. The first number is about water, the second about money.`}>
        <path className="ai-axis" d={`M${LEFT} 10V${H - BOTTOM}H${W - 10}`} />
        <text className="ai-axis-name" x={W - 12} y={H - 12} textAnchor="end">about water →</text><text className="ai-axis-name" x="18" y="14" textAnchor="end" transform="rotate(-90 18 14)">about money →</text>
        <line className="ai-move" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
        {names.map(({ line }, index) => line && <path key={index} className="ai-word-line" d={line} />)}
        {spots.map((spot) => (spot === to ? <path key="new" className="ai-word is-food" d={`M${spot.x} ${spot.y - 8}L${spot.x + 7.500} ${spot.y + 6}H${spot.x - 7.500}Z`} /> : <circle key={spot.word} className={`ai-word ${spot === from ? "is-animal" : "is-person"}`} cx={spot.x} cy={spot.y} r={spot === from ? 7 : 5} />))}
        {spots.map(({ word: name }, index) => <text key={name} className="ai-word-name" x={names[index].x} y={names[index].y} textAnchor="middle">{name}</text>)}
      </svg>
    </figure>
  );
}
