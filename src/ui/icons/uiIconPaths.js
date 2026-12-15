// Sketchizi interface icons: one geometric family for the app's own UI (toolbar, panels, menus, actions).
// Library artwork (AWS, Kubernetes, Essentials...) never uses this family; it keeps its original look.
//
// Grid: 24×24 viewBox, 2px safe margin, 1.75 stroke, round caps and joins, no fills except small dots.
// Shapes are built from circles, rounded rectangles and straight segments so every icon has the same weight.
// Each entry is a list of SVG element descriptions; SkIcon renders them. Pure (no DOM, no React).

const p = (d) => ["path", { d }];
const c = (cx, cy, r, filled = false) => ["circle", { cx, cy, r, ...(filled ? { fill: "currentColor", stroke: "none" } : {}) }];
const r = (x, y, width, height, rx = 2) => ["rect", { x, y, width, height, rx }];

export const UI_ICONS = Object.freeze({
  // actions
  close: [p("M6 6l12 12M18 6 6 18")],
  plus: [p("M12 5v14M5 12h14")],
  minus: [p("M5 12h14")],
  check: [p("m5 12.5 4.5 4.5L19 7.5")],
  search: [c(11, 11, 6.5), p("m16 16 4 4")],
  star: [p("m12 3.8 2.5 5.1 5.6.8-4.05 3.95.96 5.57L12 16.6l-5.01 2.62.96-5.57L3.9 9.7l5.6-.8Z")],
  "star-filled": [["path", { d: "m12 3.8 2.5 5.1 5.6.8-4.05 3.95.96 5.57L12 16.6l-5.01 2.62.96-5.57L3.9 9.7l5.6-.8Z", fill: "currentColor" }]],
  trash: [p("M4.5 7h15M10 7V4.5h4V7M6.5 7l1 12.5h9l1-12.5")],
  edit: [p("M4.5 19.5 5.3 15 15.6 4.7a2 2 0 0 1 2.8 0l.9.9a2 2 0 0 1 0 2.8L9 18.7Z"), p("m13.5 6.8 3.7 3.7")],
  copy: [r(8.5, 8.5, 11, 11, 2), p("M15.5 5.5v-.5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5")],
  download: [p("M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14")],
  upload: [p("M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14")],
  link: [p("M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"), p("M14 10a4 4 0 0 0-5.66 0l-3 3A4 4 0 0 0 11 18.66l1-1")],
  external: [p("M14 4.5h5.5V10M19.5 4.5 11 13"), p("M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10")],
  undo: [p("M9 14 4 9l5-5"), p("M4 9h10a6 6 0 0 1 0 12h-3")],
  redo: [p("m15 14 5-5-5-5"), p("M20 9H10a6 6 0 0 0 0 12h3")],
  refresh: [p("M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"), p("M19.5 4v5h-5")],
  more: [c(5.5, 12, 1.25, true), c(12, 12, 1.25, true), c(18.5, 12, 1.25, true)],
  // navigation and layout
  "chevron-down": [p("m6 9 6 6 6-6")],
  "chevron-up": [p("m6 15 6-6 6 6")],
  "chevron-left": [p("m15 6-6 6 6 6")],
  "chevron-right": [p("m9 6 6 6-6 6")],
  menu: [p("M4 7h16M4 12h16M4 17h16")],
  grid: [r(4, 4, 6.5, 6.5, 1.5), r(13.5, 4, 6.5, 6.5, 1.5), r(4, 13.5, 6.5, 6.5, 1.5), r(13.5, 13.5, 6.5, 6.5, 1.5)],
  list: [p("M9 6.5h11M9 12h11M9 17.5h11"), c(4.75, 6.5, 1.1, true), c(4.75, 12, 1.1, true), c(4.75, 17.5, 1.1, true)],
  "panel-left": [r(3.5, 4.5, 17, 15, 2.5), p("M9.5 4.5v15")],
  "panel-right": [r(3.5, 4.5, 17, 15, 2.5), p("M14.5 4.5v15")],
  maximize: [p("M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5")],
  filter: [p("M4 6h16M7 12h10M10 18h4")],
  sort: [p("M7 4.5v15M3.5 16 7 19.5 10.5 16M17 19.5v-15M13.5 8 17 4.5 20.5 8")],
  // objects
  image: [r(3.5, 4.5, 17, 15, 2.5), c(9, 10, 1.75), p("m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5")],
  "image-missing": [r(3.5, 4.5, 17, 15, 2.5), p("m9 10 6 6M15 10l-6 6")],
  folder: [p("M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z")],
  file: [p("M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5Z"), p("M14 3.5v5h5")],
  shapes: [c(8, 8, 4), r(12.5, 12.5, 8, 8, 1.5), p("M5 20.5 8.5 14l3.5 6.5Z")],
  library: [r(4, 4, 6.5, 6.5, 1.5), c(17.25, 7.25, 3.25), p("M7.25 13.5 10.75 19.5h-7Z"), r(13.5, 13.5, 7, 6.5, 1.5)],
  "text": [p("M5 6.5V5h14v1.5M12 5v14M9 19h6")],
  frame: [p("M7 3.5v17M17 3.5v17M3.5 7h17M3.5 17h17")],
  // concepts
  settings: [c(12, 12, 3), p("M12 3.5v2.25M12 18.25v2.25M3.5 12h2.25M18.25 12h2.25M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6")],
  user: [c(12, 8.5, 4), p("M4.5 20a7.5 7.5 0 0 1 15 0")],
  lock: [r(5, 10.5, 14, 10, 2), p("M8 10.5V7.5a4 4 0 0 1 8 0v3")],
  eye: [p("M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"), c(12, 12, 2.75)],
  info: [c(12, 12, 8.5), p("M12 11v5.5"), c(12, 7.75, 1, true)],
  warning: [p("M12 4 21 19.5H3Z"), p("M12 10v4"), c(12, 16.9, 1, true)],
  sparkle: [p("M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.3l-1.9-5.5-5.6-1.9L10.1 9Z")],
  clock: [c(12, 12, 8.5), p("M12 7.5V12l3 2")],
  history: [p("M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"), p("M4.5 4v5h5"), p("M12 8v4l2.75 2")],
  cloud: [p("M7 18.5h10.5a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.4 9.1 4.75 4.75 0 0 0 7 18.5Z")],
  // library collections (Sketchizi's own collection glyphs; brand collections keep their official logos)
  network: [c(12, 12, 2.5), c(5, 5, 2), c(19, 5, 2), c(5, 19, 2), c(19, 19, 2), p("m10.2 10.2-3.8-3.8M13.8 10.2l3.8-3.8M10.2 13.8l-3.8 3.8M13.8 13.8l3.8 3.8")],
  mindmap: [r(8.5, 9, 7, 6, 1.6), c(4, 5, 1.6), c(20, 5, 1.6), c(4, 19, 1.6), c(20, 19, 1.6), p("m5.3 6.1 3.4 3.2M18.7 6.1l-3.4 3.2M5.3 17.9l3.4-3.2M18.7 17.9l-3.4-3.2")],
  uml: [r(8, 3, 8, 5, 1), p("M12 8v4M5 12h14M5 12v2M12 12v2M19 12v2"), r(2.5, 14, 5.5, 6.5, 1), r(9.25, 14, 5.5, 6.5, 1), r(16, 14, 5.5, 6.5, 1)],
  pencil: [p("M4.2 17.6c.3-1.1 1-1.9 1.9-2.6L15.4 4.8c.8-.9 2.1-.9 2.9-.1s.8 2.1 0 2.9L8.4 17.4c-.8.7-1.7 1.1-2.9 1.2l-1.8.3Z"), p("m13.6 6.7 3.6 3.6")],
  components: [r(3.5, 3.5, 7, 7, 1.5), r(13.5, 3.5, 7, 7, 1.5), r(3.5, 13.5, 7, 7, 1.5), r(13.5, 13.5, 7, 7, 1.5)],
});

export const UI_ICON_NAMES = Object.freeze(Object.keys(UI_ICONS));
