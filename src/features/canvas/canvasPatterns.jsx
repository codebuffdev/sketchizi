// Sketchizi's own canvas background patterns. Shared by the header "Canvas Style"
// popover and the grid picker that opens on every new Infinity tab, so both
// always offer exactly the same set.
export const CANVAS_PATTERN_VALUES = ["normal", "focus", "local", "dots"];

export const CANVAS_PATTERN_OPTIONS = [
  ["normal", "Grid", "Uniform grid"],
  ["focus", "Focus Grid", "Dense center"],
  ["local", "Local Focus", "Around content"],
  ["dots", "Dot Grid", "Dotted drafting"],
];

export const DEFAULT_CANVAS_PATTERN = "normal";

export function normalizeCanvasPattern(value) {
  return CANVAS_PATTERN_VALUES.includes(value) ? value : DEFAULT_CANVAS_PATTERN;
}

export function canvasPatternLabel(value) {
  return CANVAS_PATTERN_OPTIONS.find(([key]) => key === value)?.[1] || "Grid";
}

const WIDTH = 60, HEIGHT = 44;
/** Lines every `step` between two corners, as one path. */
const grid = (step, x1 = 0, y1 = 0, x2 = WIDTH, y2 = HEIGHT) => {
  let path = "";
  for (let x = x1; x <= x2; x += step) path += `M${x} ${y1}V${y2}`;
  for (let y = y1; y <= y2; y += step) path += `M${x1} ${y}H${x2}`;
  return path;
};
const DOTS = Array.from({ length: 9 * 7 }, (_, i) => [(i % 9) * 7 + 2, Math.floor(i / 9) * 7 + 1]);

/** A small picture of a pattern. "blank" draws only the page. */
export function PatternThumb({ kind, size = null }) {
  const body = {
    normal: <path d={grid(8, -2, -2, 62, 46)} />,
    focus: <><path opacity=".4" d={grid(10, -5, -3, 65, 47)} /><path d={grid(5, 15, 7, 45, 37)} /></>,
    local: <><path opacity=".4" d={grid(10, -5, -3, 65, 47)} /><path d={grid(4, 14, 8, 46, 36)} /><rect x="21" y="14.5" width="18" height="15" rx="2.5" className="csp-thumb-accent" /></>,
    dots: DOTS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" className="csp-thumb-dot" />),
  }[kind];
  return (
    <svg className="csp-thumb" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" {...(size ? { width: size, height: size } : {})} aria-hidden="true" focusable="false">
      <rect width={WIDTH} height={HEIGHT} className="csp-thumb-bg" />
      <g className="csp-thumb-lines" fill="none" strokeWidth=".8">{body}</g>
    </svg>
  );
}
