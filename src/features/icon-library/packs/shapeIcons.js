// The shapes of the Basic pack: the ones Lucide draws, and the ones it does not have, drawn here on the same 24 x 24 grid with
// the same line. Pure (no DOM, no React).

const INK = "#1e1e1e";
const round = (value) => Number(value.toFixed(2));
const path = (d) => `<path d="${d}"/>`;
const polygon = (points) => path(`M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}Z`);
const around = (count, radius, { turn = -90, cx = 12, cy = 12 } = {}) => Array.from({ length: count }, (_, at) => {
  const angle = (turn + at * 360 / count) * Math.PI / 180;
  const r = Array.isArray(radius) ? radius[at % radius.length] : radius;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
});
const regular = (sides, turn) => polygon(around(sides, 10, { turn }));
const star = (points, inner) => polygon(around(points * 2, [10, inner]));
/** Round lobes along a circle: a flower. */
const lobes = (count, radius) => {
  const points = around(count, radius, { turn: -90 - 180 / count });
  const lobe = round(radius * Math.sin(Math.PI / count) * 1.05);
  return path(`M${points.map(([x, y], at) => (at ? `A${lobe} ${lobe} 0 0 1 ${round(x)} ${round(y)}` : `${round(x)} ${round(y)}`)).join("")}A${lobe} ${lobe} 0 0 1 ${round(points[0][0])} ${round(points[0][1])}Z`);
};

// [name, markup, other words people use, filled version too]
const OWN = [
  ["rectangle", '<rect x="2" y="5.5" width="20" height="13"/>', "box|block|rect|oblong", true],
  ["rounded-rectangle", '<rect x="2" y="5.5" width="20" height="13" rx="3.5"/>', "box|block|rect|card", true],
  ["pill-shape", '<rect x="2" y="7" width="20" height="10" rx="5"/>', "stadium|capsule|start|end|terminator|button", true],
  ["trapezoid", path("M6.5 5.5h11L22 18.5H2Z"), "trapezium|quadrilateral", true],
  ["inverted-trapezoid", path("M2 5.5h20L17.5 18.5h-11Z"), "trapezium|manual operation|funnel", true],
  ["rhombus", path("M12 4.5 22 12l-10 7.5L2 12Z"), "diamond|decision|lozenge|quadrilateral", true],
  ["kite", path("M12 2l7 7.5L12 22 5 9.5Z"), "quadrilateral|diamond", true],
  ["heptagon", regular(7), "polygon|7 sides|septagon", true],
  ["nonagon", regular(9), "polygon|9 sides", true],
  ["decagon", regular(10), "polygon|10 sides", true],
  ["dodecagon", regular(12, -75), "polygon|12 sides", true],
  ["triangle-down", path("M2.5 4.5h19L12 20.5Z"), "inverted triangle|merge", true],
  ["triangle-pointing-right", path("M4.5 2.5v19L20.5 12Z"), "play|sideways", true],
  ["triangle-pointing-left", path("M19.5 2.5v19L3.5 12Z"), "back|sideways", true],
  ["reuleaux-triangle", path("M12 3A17.5 17.5 0 0 1 20.75 18.16 17.5 17.5 0 0 1 3.25 18.16 17.5 17.5 0 0 1 12 3Z"), "rounded triangle|curved triangle", true],
  ["semicircle", path("M2 17a10 10 0 0 1 20 0Z"), "half circle|dome", true],
  ["quarter-circle", path("M4 4v16h16A16 16 0 0 0 4 4Z"), "quadrant|sector|corner", true],
  ["three-quarter-circle", path("M12 12V2a10 10 0 1 0 10 10Z"), "pie|sector|pacman", true],
  ["ring", '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5.5"/>', "donut|doughnut|circle|annulus"],
  ["concentric-circles", '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6.3"/><circle cx="12" cy="12" r="2.6"/>', "target|circle|rings"],
  ["three-point-star", star(3, 3), "star|tristar", true],
  ["four-point-star", star(4, 3.6), "star|sparkle|compass", true],
  ["six-point-star", star(6, 5.77), "star|hexagram", true],
  ["seven-point-star", star(7, 5.6), "star", true],
  ["eight-point-star", star(8, 6.4), "star|octagram", true],
  ["starburst", star(12, 7.4), "star|burst|seal|explosion|sale", true],
  ["quatrefoil", lobes(4, 6.3), "flower|clover|four leaf", true],
  ["flower-shape", lobes(6, 6.9), "flower|petals", true],
  ["plus-shape", path("M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"), "cross|greek cross|add|medical", true],
  ["x-shape", path("M7 2.8 12 7.8l5-5L21.2 7l-5 5 5 5-4.2 4.2-5-5-5 5L2.8 17l5-5-5-5Z"), "cross|multiply|close", true],
  ["chevron-shape", path("M2.5 5.5h13.5L21.5 12 16 18.5H2.5L8 12Z"), "process|step|arrow", true],
  ["pentagon-arrow", path("M2.5 5.5h13L21.5 12l-6 6.5h-13Z"), "process|step|home plate|tag|label", true],
  ["off-page-connector", path("M4 3h16v11.5L12 21l-8-6.5Z"), "pentagon|flowchart|home plate|shield", true],
  ["left-right-arrow-shape", path("M7.5 5.5v3.8h9V5.5L22.5 12l-6 6.5v-3.8h-9v3.8L1.5 12Z"), "double arrow|two way", true],
  ["up-down-arrow-shape", path("M5.5 7.5h3.8v9H5.5l6.5 6 6.5-6h-3.8v-9h3.8L12 1.5Z"), "double arrow|two way", true],
  ["notched-arrow", path("M2 8.5h11V4.5L22 12l-9 7.5v-4H2L5 12Z"), "arrow|right", true],
  ["l-shape", path("M4 3h7v11h9v7H4Z"), "corner|tetris", true],
  ["t-shape", path("M3 4h18v6.5h-5.5V21h-7V10.5H3Z"), "tetris", true],
  ["u-shape", path("M3.5 3h6v11.5h5V3h6v18h-17Z"), "channel", true],
  ["steps-shape", path("M3 21v-6h6V9h6V3h6v18Z"), "stairs|staircase|levels", true],
  ["frame-shape", '<rect x="2.5" y="2.5" width="19" height="19"/><rect x="7" y="7" width="10" height="10"/>', "square|border|picture frame"],
  ["cut-corner-rectangle", path("M2 5.5h15.5L22 10v8.5H2Z"), "card|snip|sim|flowchart", true],
  ["octagon-stretched", path("M6.5 5.5h11L22 9.5v5l-4.5 4h-11L2 14.5v-5Z"), "bevel|cut corners|preparation", true],
  ["hexagon-stretched", path("M6.5 5.5h11L22 12l-4.5 6.5h-11L2 12Z"), "preparation|flowchart|hexagon", true],
  ["arch", path("M4 21V11a8 8 0 0 1 16 0v10Z"), "door|window|tombstone", true],
  ["leaf-shape", path("M3.5 3.5H13a7.5 7.5 0 0 1 7.5 7.5v9.5H11A7.5 7.5 0 0 1 3.5 13Z"), "petal|rounded corners", true],
  ["lens-shape", path("M2 12c5.5-8.5 14.5-8.5 20 0-5.5 8.5-14.5 8.5-20 0Z"), "eye|vesica|almond", true],
  ["crescent", path("M16.5 2.8A10 10 0 1 0 16.5 21.2 11 11 0 0 1 16.5 2.8Z"), "moon|half moon", true],
  ["hourglass-shape", path("M4 3h16L4 21h16Z"), "bow tie|collate|sand timer", true],
  ["document-shape", path("M3 4h18v14c-4.5-3-6 1.5-9 1.5S7 16.5 3 18.5Z"), "paper|wave|flowchart|report", true],
  ["wave-shape", path("M2 7c4-4 7 3 10.5 1S18 4.5 22 6.5v11c-4-2-6-1-9.5 1S6 14 2 18Z"), "flag|paper tape|banner", true],
  ["delay-shape", path("M3 5h9.5a7 7 0 0 1 0 14H3Z"), "half pill|flowchart|d shape|and gate", true],
  ["stored-data-shape", path("M6 5h15.5c-3.5 3-3.5 11 0 14H6c-4.5-3-4.5-11 0-14Z"), "flowchart|storage", true],
  ["manual-input-shape", path("M2 10.5 22 5v13.5H2Z"), "flowchart|slanted|keyboard", true],
  ["predefined-process", '<rect x="2" y="5.5" width="20" height="13"/><path d="M6 5.5v13M18 5.5v13"/>', "flowchart|subroutine|rectangle"],
  ["ribbon-banner", path("M2 6h20l-4 5.5 4 5.5H2l4-5.5Z"), "banner|ribbon|title", true],
  ["speech-bubble", path("M4.5 3.5h15A2.5 2.5 0 0 1 22 6v8a2.5 2.5 0 0 1-2.5 2.5H12L6.5 21.5v-5h-2A2.5 2.5 0 0 1 2 14V6a2.5 2.5 0 0 1 2.5-2.5Z"), "callout|chat|comment|message", true],
  ["cube", path("M12 2.5 20.5 7.2v9.6L12 21.5l-8.5-4.7V7.2ZM3.5 7.2 12 12l8.5-4.8M12 12v9.5"), "box|3d|block"],
  ["sphere", '<circle cx="12" cy="12" r="10"/><path d="M2 12c0 4 20 4 20 0"/><path d="M2 12c0-4 20-4 20 0" stroke-dasharray="1.5 2.8"/>', "ball|globe|3d|circle"],
  ["hemisphere", '<path d="M2 15.5a10 10 0 0 1 20 0"/><ellipse cx="12" cy="15.5" rx="10" ry="3.5"/>', "dome|half sphere|3d"],
  ["triangular-prism", path("M8 4 2.5 19.5h11ZM8 4l8-.5 5.5 13-8 3M16 3.5"), "3d|tent|roof"],
  ["horizontal-cylinder", '<ellipse cx="18.5" cy="12" rx="3.5" ry="6.5"/><path d="M18.5 5.5h-13C3.5 5.5 2 8.4 2 12s1.5 6.5 3.5 6.5h13"/>', "tube|pipe|queue|3d"],
  ["spiral", path("M12 12c0-1.5 2.5-1.5 2.5.5S12 15.5 10.5 15 8 12.5 8.5 10.5 12 7 14.5 8s4 4 3 6.5S13 19.5 9.5 18.5 4 14 5 10 10 3.5 15 4.5 21.5 9 21 13.5"), "swirl|coil|snail"],
];

// Lucide's own, in the order they are listed. `true`: a filled version as well.
const FROM_LUCIDE = {
  square: true, circle: true, ellipse: true, triangle: true, "triangle-right": true, star: true, heart: true, diamond: true, pentagon: true, hexagon: true, octagon: true, parallelogram: true, squircle: true,
  egg: true, droplet: true, cloud: true, moon: true, shield: true, zap: true, badge: true, bookmark: true, club: true, spade: true, "arrow-big-right": true, "arrow-big-left": true, "arrow-big-up": true, "arrow-big-down": true,
  "message-square": false, "message-circle": false, "star-half": false, cross: false, clover: false, cylinder: false, cone: false, pyramid: false, cuboid: false, torus: false, infinity: false,
  "square-dashed": false, "circle-dashed": false, "triangle-dashed": false, "rectangle-horizontal": false, "rectangle-vertical": false,
};
const FIRST = ["rectangle", "rounded-rectangle", "square", "circle", "ellipse", "triangle", "triangle-right", "star", "heart", "diamond", "rhombus", "parallelogram", "trapezoid", "pentagon", "hexagon", "heptagon", "octagon"];

/**
 * @param {[string, string, string][]} rows Lucide's icons, as [name, markup, tags]
 * @returns {{ own: [string, string, string][], order: Map<string, number> }} the rows to add, and the place of every shape among the shapes
 */
export function shapeRows(rows) {
  const lucide = new Map(rows.map((row) => [row[0], row]));
  const kept = Object.keys(FROM_LUCIDE).filter((name) => lucide.has(name));
  const own = OWN.map(([name, markup, words]) => [name, markup, `shape|${words}`]);
  const plain = new Map([...own, ...kept.map((name) => lucide.get(name))].map((row) => [row[0], row]));
  const names = [...new Set([...FIRST.filter((name) => plain.has(name)), ...OWN.map(([name]) => name), ...kept])];
  const fills = new Set([...OWN.filter((row) => row[3]).map(([name]) => name), ...kept.filter((name) => FROM_LUCIDE[name])]);
  const filled = names.filter((name) => fills.has(name)).map((name) => {
    const [, markup, words] = plain.get(name);
    return [`${name}-filled`, `<g fill="${INK}">${markup}</g>`, `shape|solid|full|${words}`];
  });
  return { own: [...own, ...filled], order: new Map([...names, ...filled.map(([name]) => name)].map((name, at) => [name, at])) };
}
