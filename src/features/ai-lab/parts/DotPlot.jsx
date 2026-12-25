import { useEffect, useMemo, useRef, useState } from "react";
import { REACH, borderLines, sampleArea } from "../math/contour.js";

const SIZE = 400, toScreen = ([x1, x2]) => [((x1 + REACH) / (2 * REACH)) * SIZE, ((REACH - x2) / (2 * REACH)) * SIZE];
const COLOURS = { light: [[42, 120, 214], [235, 104, 52]], dark: [[57, 135, 229], [217, 89, 38]] };
const short = (value) => value.toFixed(2).replace("-", "−");

const lineOf = (from, to) => `M${toScreen(from).map((n) => n.toFixed(1)).join(" ")}L${toScreen(to).map((n) => n.toFixed(1)).join(" ")}`;

function Mark({ dot, held, wrong }) {
  const [x, y] = toScreen(dot.x), look = `ai-dot is-${dot.y ? "one" : "zero"}${held ? " is-held" : ""}`;
  return (
    <g>
      {dot.y ? <path className={look} d={`M${x} ${y - 5.5}L${x + 5} ${y + 3.8}H${x - 5}Z`} /> : <circle className={look} cx={x} cy={y} r="4.4" />}
      {wrong && <circle className="ai-dot-wrong" cx={x} cy={y} r="8.5" />}
    </g>
  );
}

/**
 * Dots on two axes, over the area where the network says 0 or 1. `valueAt([x1, x2])` answers between 0 and 1; the line is
 * where it is exactly 0.5. `before` is a straight line [from, to], drawn dashed to compare with. Without `judge` no dot is called wrong. Class 0 is a blue circle, class 1 an orange triangle; held-out dots are hollow.
 */
export default function DotPlot({ dots = [], held = [], valueAt, before = null, beforeName = "", judge = true, chosen, onChoose, isDarkTheme, label, words = ["says 0", "says 1"] }) {
  const canvas = useRef(null), [under, setUnder] = useState(null);
  const area = useMemo(() => (valueAt ? sampleArea(valueAt) : null), [valueAt]);
  const border = useMemo(() => (area ? borderLines(area).map(([a, b, c, d]) => lineOf([a, b], [c, d])).join("") : ""), [area]);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context || !area) return;
    const side = area.size + 1, image = context.createImageData(side, side), colours = COLOURS[isDarkTheme ? "dark" : "light"];
    for (let row = 0; row < side; row += 1) for (let column = 0; column < side; column += 1) {
      const value = area.values[row * side + column], colour = colours[value > 0.5 ? 1 : 0], at = ((side - 1 - row) * side + column) * 4;
      image.data[at] = colour[0]; image.data[at + 1] = colour[1]; image.data[at + 2] = colour[2];
      image.data[at + 3] = Number.isFinite(value) ? 18 + Math.abs(value - 0.5) * 2 * 80 : 0;
    }
    context.putImageData(image, 0, 0);
  }, [area, isDarkTheme]);
  const spot = (event) => { const box = event.currentTarget.getBoundingClientRect(); return [((event.clientX - box.left) / box.width) * 2 * REACH - REACH, REACH - ((event.clientY - box.top) / box.height) * 2 * REACH]; };
  const wrong = (dot) => judge && Boolean(valueAt) && (valueAt(dot.x) > 0.5) !== (dot.y === 1);
  const at = chosen && toScreen(chosen), zero = toScreen([0, 0]);
  return (
    <figure className="ai-plot">
      <div className="ai-plot-box" onPointerMove={(event) => setUnder(spot(event))} onPointerLeave={() => setUnder(null)} onClick={onChoose ? (event) => onChoose(spot(event).map((value) => Math.round(Math.min(1, Math.max(-1, value)) * 100) / 100)) : undefined} style={onChoose ? { cursor: "crosshair" } : undefined}>
        <canvas ref={canvas} width={49} height={49} aria-hidden="true" />
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label}>
          <path className="ai-axis" d={`M0 ${zero[1]}H${SIZE}M${zero[0]} 0V${SIZE}`} />
          <text className="ai-axis-name" x={SIZE - 8} y={zero[1] - 6} textAnchor="end">x₁</text><text className="ai-axis-name" x={zero[0] + 6} y="16">x₂</text>
          {before && <path className="ai-border is-before" d={lineOf(...before)} />}
          <path className="ai-border" d={border} />
          {held.map((dot, index) => <Mark key={`h${index}`} dot={dot} held wrong={wrong(dot)} />)}
          {dots.map((dot, index) => <Mark key={index} dot={dot} wrong={wrong(dot)} />)}
          {at && <path className="ai-chosen" d={`M${at[0] - 11} ${at[1]}H${at[0] + 11}M${at[0]} ${at[1] - 11}V${at[1] + 11}`} />}
        </svg>
      </div>
      <figcaption>
        <span><svg viewBox="0 0 14 14" aria-hidden="true"><circle className="ai-dot is-zero" cx="7" cy="7" r="4.4" /></svg>0</span>
        <span><svg viewBox="0 0 14 14" aria-hidden="true"><path className="ai-dot is-one" d="M7 1.500 12 11H2Z" /></svg>1</span>
        {held.length > 0 && <span><svg viewBox="0 0 14 14" aria-hidden="true"><circle className="ai-dot is-zero is-held" cx="7" cy="7" r="4.4" /></svg>held out</span>}
        {judge && valueAt && dots.length > 0 && <span><svg viewBox="0 0 14 14" aria-hidden="true"><circle className="ai-dot-wrong" cx="7" cy="7" r="5.8" /></svg>on the wrong side</span>}
        {before && <span><svg viewBox="0 0 22 14" aria-hidden="true"><path className="ai-border is-before" d="M1 7H21" /></svg>{beforeName}</span>}
        <span className="ai-readout nl-mono">{under && valueAt ? `(${short(under[0])}, ${short(under[1])}) ${words[valueAt(under) > 0.5 ? 1 : 0]}: ${short(valueAt(under))}` : ""}</span>
      </figcaption>
    </figure>
  );
}
