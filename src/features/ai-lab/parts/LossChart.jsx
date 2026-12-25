import { useState } from "react";
import { percent, show } from "../chapters/neural-networks/words.js";

const W = 440, H = 290, LEFT = 34, RIGHT = 12, TOP = 12, BOTTOM = 26;
/** The loss of the training dots (solid) and of the held-out dots (dashed) after each number of steps. */
export default function LossChart({ history }) {
  const [at, setAt] = useState(null);
  const steps = Math.max(100, history.at(-1).step), finite = history.flatMap((point) => [point.train, point.test]).filter(Number.isFinite);
  const top = [0.5, 1, 2, 5, 10, 20, 50].find((value) => value >= Math.max(...finite)) || Math.ceil(Math.max(...finite));
  const x = (step) => LEFT + (step / steps) * (W - LEFT - RIGHT), y = (loss) => TOP + (1 - Math.min(loss, top) / top) * (H - TOP - BOTTOM);
  const line = (key) => history.filter((point) => Number.isFinite(point[key])).map((point, index) => `${index ? "L" : "M"}${x(point.step).toFixed(1)} ${y(point[key]).toFixed(1)}`).join("");
  const point = at === null ? null : history.reduce((near, item) => (Math.abs(item.step - at) < Math.abs(near.step - at) ? item : near)), shown = point || history.at(-1);
  return (
    <figure className="ai-chart">
      <figcaption>
        <strong>Loss</strong>
        <span><i />training {show(shown.train)}</span><span><i className="is-held" />held out {show(shown.test)}</span>
        <small>{point ? `after step ${point.step}` : ""} right: {percent(shown.trainRight)} / {percent(shown.testRight)}</small>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Loss after ${history.at(-1).step} steps: training ${show(history.at(-1).train)}, held out ${show(history.at(-1).test)}. At the start: ${show(history[0].train)} and ${show(history[0].test)}.`}
        onPointerMove={(event) => { const box = event.currentTarget.getBoundingClientRect(); setAt(((((event.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT)) * steps); }} onPointerLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((part) => <g key={part}><line className="ai-grid" x1={LEFT} x2={W - RIGHT} y1={y(part * top)} y2={y(part * top)} /><text className="ai-tick" x={LEFT - 6} y={y(part * top) + 4} textAnchor="end">{part * top}</text></g>)}
        <text className="ai-tick" x={LEFT} y={H - 8}>0</text><text className="ai-tick" x={W - RIGHT} y={H - 8} textAnchor="end">{steps} steps</text>
        {point && <line className="ai-cross" x1={x(point.step)} x2={x(point.step)} y1={TOP} y2={H - BOTTOM} />}
        <path className="ai-loss" d={line("train")} /><path className="ai-loss is-held" d={line("test")} />
        {point && [["train", ""], ["test", " is-held"]].map(([key, look]) => Number.isFinite(point[key]) && <circle key={key} className={`ai-loss-dot${look}`} cx={x(point.step)} cy={y(point[key])} r="4" />)}
      </svg>
    </figure>
  );
}
