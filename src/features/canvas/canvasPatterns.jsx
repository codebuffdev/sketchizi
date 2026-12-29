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

export function PatternThumb({ kind, size = 54 }) {
  const lines = (step, from = 0, to = 54) => {
    const out = [];
    for (let p = from; p <= to; p += step) out.push(p);
    return out;
  };
  let body = null;
  if (kind === "normal") {
    body = lines(9).map((p) => <path key={p} d={`M${p} 0V54M0 ${p}H54`} />);
  } else if (kind === "focus") {
    body = (
      <>
        <g opacity=".35">{lines(9).map((p) => <path key={p} d={`M${p} 0V54M0 ${p}H54`} />)}</g>
        <g>{lines(6, 12, 42).map((p) => <path key={p} d={`M${p} 12V42M12 ${p}H42`} />)}</g>
      </>
    );
  } else if (kind === "local") {
    body = (
      <>
        <g opacity=".3">{lines(9).map((p) => <path key={p} d={`M${p} 0V54M0 ${p}H54`} />)}</g>
        <rect x="16" y="19" width="22" height="16" rx="3" className="csp-thumb-accent" />
        <g>{lines(4, 12, 42).map((p) => <path key={p} d={`M${p} 14V40M10 ${p + 4}H44`} />)}</g>
      </>
    );
  } else if (kind === "dots") {
    body = lines(9, 4.5, 49.5).flatMap((x) => lines(9, 4.5, 49.5).map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" className="csp-thumb-dot" />));
  }
  // "blank" (no pattern) draws only the background tile.
  return (
    <svg className="csp-thumb" viewBox="0 0 54 54" preserveAspectRatio="xMidYMid slice" width={size} height={size} aria-hidden="true" focusable="false">
      <rect width="54" height="54" className="csp-thumb-bg" />
      <g className="csp-thumb-lines" fill="none" strokeWidth="1">{body}</g>
    </svg>
  );
}
