import { useEffect, useMemo, useRef } from "react";
import { KIND_NAMES, kindOf } from "../math/corpus.js";
import { flatten, turnTo } from "../math/vectors.js";

const W = 440, H = 380, PAD = 34, SHAPES = {
  animal: (x, y) => <circle cx={x} cy={y} r="5" />,
  food: (x, y) => <path d={`M${x} ${y - 6}L${x + 5.6} ${y + 4.4}H${x - 5.6}Z`} />,
  place: (x, y) => <rect x={x - 4.6} y={y - 4.6} width="9.2" height="9.2" />,
  person: (x, y) => <path d={`M${x} ${y - 6.4}L${x + 6.4} ${y}L${x} ${y + 6.4}L${x - 6.4} ${y}Z`} />,
};
const wide = (word) => [...word].reduce((sum, letter) => sum + (/[mw]/.test(letter) ? 11 : /[fijlrt]/.test(letter) ? 4.6 : 7.6), 2); // at 12.5 px
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Each name near its mark, where it covers the least. The first places are the closest; a name further away gets a thin line. */
export function placeNames(spots) {
  const marks = spots.map(({ x, y }) => ({ x: x - 6, y: y - 6, w: 12, h: 12 })), placed = [];
  return spots.map(({ word, x, y }) => {
    const w = wide(word), sides = [8, 22, 38, 56].flatMap((far) => [[x + far, y - 7], [x - far - w, y - 7], [x - w / 2, y - 13 - far], [x - w / 2, y - 1 + far], [x + far * 0.75, y - 7 - far * 0.75], [x + far * 0.75, y - 7 + far * 0.75], [x - far * 0.75 - w, y - 7 - far * 0.75], [x - far * 0.75 - w, y - 7 + far * 0.75]].map(([left, top]) => ({ x: left, y: top, w, h: 14, far: far > 8 })));
    const cost = (box) => [...placed, ...marks].filter((other) => hits(box, other)).length + (box.x < 2 || box.x + box.w > W - 2 || box.y < 2 || box.y + box.h > H - 2 ? 5 : 0);
    const best = sides.reduce((good, box) => (cost(box) < cost(good) ? box : good));
    placed.push(best);
    return { x: best.x + w / 2, y: best.y + 11, line: best.far ? `M${x} ${y}L${Math.min(Math.max(x, best.x), best.x + w)} ${Math.min(Math.max(y, best.y), best.y + 14)}` : null };
  });
}

/** Words laid flat by their vectors. Colour and shape show the kind; the training does not know the kinds. */
export default function WordMap({ words, vectors, away = [] }) {
  const before = useRef(null), flat = useMemo(() => flatten(vectors), [vectors]);
  const points = useMemo(() => turnTo(flat.points, before.current), [flat]);
  useEffect(() => { before.current = points; }, [points]);
  const far = Math.max(1e-9, ...points.map(([x]) => Math.abs(x) / (W / 2 - PAD)), ...points.map(([, y]) => Math.abs(y) / (H / 2 - PAD)));
  const spots = words.map((word, index) => ({ word, kind: kindOf(word), x: W / 2 + points[index][0] / far, y: H / 2 - points[index][1] / far })), names = placeNames(spots);
  return (
    <figure className="ai-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Map of ${words.length} words by their numbers. ${away.length ? `Not next to their own kind: ${away.join(", ")}.` : "Every word is next to its own kind."}`}>
        {names.map(({ line }, index) => line && <path key={index} className="ai-word-line" d={line} />)}
        {spots.map(({ word, kind, x, y }) => <g key={word} className={`ai-word is-${kind}`}>{SHAPES[kind](x, y)}</g>)}
        {spots.map(({ word }, index) => <text key={word} className="ai-word-name" x={names[index].x} y={names[index].y} textAnchor="middle">{word}</text>)}
      </svg>
      <figcaption>{Object.entries(KIND_NAMES).map(([kind, name]) => <span key={kind}><svg viewBox="0 0 14 14" aria-hidden="true" className={`ai-word is-${kind}`}>{SHAPES[kind](7, 7)}</svg>{name}</span>)}<span className="ai-kept">shows {Math.round(flat.kept * 100)}% of the differences</span></figcaption>
    </figure>
  );
}
