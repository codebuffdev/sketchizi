// SketchIcons: hand-drawn monoline glyph data (24x24 grid, ~2px padding).
//
// Pure data, no React and no DOM, so the same artwork feeds BOTH render paths:
//   * <SketchIcon> (React inline SVG, colour via currentColor) for DOM surfaces, and
//   * sketchIconSvg() (a standalone SVG string with a concrete stroke colour) for canvas images,
//     which the Universal Icon Styling Engine can then recolour / re-weight.
//
// Authoring rules (kept deliberately small so every glyph passes the SVG sanitiser allowlist):
//   * only <path> and <circle>; fill is always "none"; all weight comes from stroke-width;
//   * deterministic organic curves (no render-time jitter) so exports, collaboration diffs and
//     undo/redo always produce identical pixels;
//   * a dot is a zero-length segment ("h.01") that the round linecap turns into a point.

export const SKETCH_CATEGORIES = Object.freeze(["Pipeline", "Diagram", "Thinking"]);

const p = (d, extra = {}) => ["path", { d, ...extra }];
const c = (cx, cy, r, extra = {}) => ["circle", { cx, cy, r, ...extra }];

export const SKETCH_GLYPHS = Object.freeze({
  // ---- Pipeline & workflow ------------------------------------------------------------------
  laptop: {
    label: "Laptop", category: "Pipeline",
    aliases: ["computer", "dev machine", "workstation", "local"],
    shapes: [
      p("M5.2 15V6.4c0-.9.6-1.6 1.5-1.6h10.6c.9 0 1.5.7 1.5 1.6V15"),
      p("M2.8 17.8h18.4c-.2 1.2-.9 1.9-2.1 1.9H4.9c-1.2 0-1.9-.7-2.1-1.9Z"),
      p("M9.6 8.5 8.1 10l1.5 1.5M14.4 8.5 15.9 10l-1.5 1.5"),
    ],
  },
  build: {
    label: "Build", category: "Pipeline",
    aliases: ["compile", "make", "ci", "bundle"],
    shapes: [
      p("M8.6 9.6c0-.6.4-1 1-1h4.9c.6 0 1 .4 1 1v4.8c0 .6-.4 1-1 1H9.6c-.6 0-1-.4-1-1Z"),
      p("M12 3.4v2.3M12.2 18.4v2.1M3.6 12.1h2.2M18.3 11.9h2.1M6 6.1l1.6 1.5M16.4 16.6 18 18.1M18.1 5.9l-1.5 1.7M7.5 16.4 5.9 18"),
    ],
  },
  test: {
    label: "Test", category: "Pipeline",
    aliases: ["flask", "qa", "experiment", "lab", "verify"],
    shapes: [
      p("M9.6 3.8h4.8M10.4 3.8v5.2L5.6 17.2c-.7 1.2.1 2.8 1.5 2.8h9.8c1.4 0 2.2-1.6 1.5-2.8L13.6 9V3.8"),
      p("M7.9 14.6c1.4-.7 2.6.5 4.1 0s2.6-.7 4.1 0"),
      c(11.2, 17.4, 0.4),
    ],
  },
  image: {
    label: "Image", category: "Pipeline",
    aliases: ["container", "docker", "artifact", "cube", "package"],
    shapes: [
      p("M12 3.2 20 7.6v8.8L12 20.8 4 16.4V7.6Z"),
      p("M4.2 7.7 12 12l7.8-4.3M12 12v8.6"),
    ],
  },
  registry: {
    label: "Registry", category: "Pipeline",
    aliases: ["artifact store", "layers", "repository", "hub", "stack"],
    shapes: [
      p("M3.5 8.5 12 4l8.5 4.5L12 13Z"),
      p("M3.5 12.2 12 16.7l8.5-4.5"),
      p("M3.5 15.8 12 20.3l8.5-4.5"),
    ],
  },
  deploy: {
    label: "Deploy", category: "Pipeline",
    aliases: ["release", "ship", "launch", "rocket", "rollout"],
    shapes: [
      p("M12 3c3.2 2 4.6 5.4 4.2 9.2l-1.6 1.6H9.4L7.8 12.2C7.4 8.4 8.8 5 12 3Z"),
      c(12, 9, 1.5),
      p("M7.8 12.5 5.2 15l2.6.4M16.2 12.5l2.6 2.5-2.6.4"),
      p("M10.3 16.4c-.3 1.6.2 3 1.7 4.2 1.5-1.2 2-2.6 1.7-4.2"),
    ],
  },
  serve: {
    label: "Serve", category: "Pipeline",
    aliases: ["running", "live", "broadcast", "listen", "endpoint", "production"],
    shapes: [
      c(12, 12, 1.5),
      p("M8.2 8.2a5.5 5.5 0 0 0 0 7.6M15.8 8.2a5.5 5.5 0 0 1 0 7.6"),
      p("M5.3 5.3a9.7 9.7 0 0 0 0 13.4M18.7 5.3a9.7 9.7 0 0 1 0 13.4"),
    ],
  },
  users: {
    label: "Users", category: "Pipeline",
    aliases: ["people", "team", "customers", "clients", "audience"],
    shapes: [
      c(9, 8.2, 3),
      p("M3.4 19.4c.3-3.2 2.6-5 5.6-5s5.3 1.8 5.6 5"),
      p("M15.6 5.4c1.8.3 2.8 1.6 2.8 3.2s-1 2.8-2.7 3.1"),
      p("M17.2 14.6c2.2.4 3.6 2 3.8 4.6"),
    ],
  },

  // ---- Thinking -----------------------------------------------------------------------------
  idea: {
    label: "Idea", category: "Thinking",
    aliases: ["lightbulb", "bulb", "concept", "thought", "brainstorm"],
    shapes: [
      p("M9.3 17.2c0-1.4-.5-2.1-1.4-3A5.7 5.7 0 0 1 6.3 10 5.7 5.7 0 0 1 12 4.3 5.7 5.7 0 0 1 17.7 10c0 1.6-.6 2.8-1.6 3.8-.9.9-1.4 1.6-1.4 3.4Z"),
      p("M9.8 20h4.4"),
      p("M3.9 4.9l1.1 1M20.1 4.9l-1.1 1M2.8 10h1.3M19.9 10h1.3"),
    ],
  },
  question: {
    label: "Question", category: "Thinking",
    aliases: ["ask", "help", "unknown", "faq", "doubt", "open question"],
    shapes: [
      p("M4.5 6.5c0-1 .8-1.8 1.8-1.8h11.4c1 0 1.8.8 1.8 1.8v8c0 1-.8 1.8-1.8 1.8H11l-4.2 3.4v-3.4H6.3c-1 0-1.8-.8-1.8-1.8Z"),
      p("M9.8 9.3c.1-1.1 1-1.8 2.2-1.8 1.3 0 2.2.8 2.2 1.8 0 1.6-2.2 1.6-2.2 3.2"),
      p("M12 14.2h.01"),
    ],
  },
  insight: {
    label: "Insight", category: "Thinking",
    aliases: ["sparkle", "aha", "discovery", "learning", "takeaway", "spark"],
    shapes: [
      p("M12 3.5c.6 4.2 1.9 6.8 6.5 8.5-4.6 1.7-5.9 4.3-6.5 8.5-.6-4.2-1.9-6.8-6.5-8.5C10.1 10.3 11.4 7.7 12 3.5Z"),
      p("M19.4 3.4v2.8M18 4.8h2.8"),
      p("M4.9 17.6v2.4M3.7 18.8h2.4"),
    ],
  },
  hypothesis: {
    label: "Hypothesis", category: "Thinking",
    aliases: ["guess", "assumption", "if then", "theory", "maybe", "experiment idea"],
    shapes: [
      c(5.6, 12, 2.5),
      p("M9 12h4.4M11.8 10.2l1.9 1.8-1.9 1.8"),
      c(18.4, 12, 2.6, { "stroke-dasharray": "2.6 2.4" }),
    ],
  },
  note: {
    label: "Note", category: "Thinking",
    aliases: ["page", "memo", "sticky", "document", "text", "doc"],
    shapes: [
      p("M6 3.8h8.2L19 8.6v10.8c0 .9-.7 1.6-1.6 1.6H6.6c-.9 0-1.6-.7-1.6-1.6V4.8c0-.6.4-1 1-1Z"),
      p("M14 3.9v4c0 .5.4.8.8.8h4.1"),
      p("M8.4 12.6h7M8.4 16h5"),
    ],
  },

  // ---- General & diagramming ----------------------------------------------------------------
  cluster: {
    label: "Cluster", category: "Diagram",
    aliases: ["group", "nodes", "network", "set", "community", "mesh"],
    shapes: [
      c(7.4, 7.6, 3.1),
      c(16.7, 8.4, 2.8),
      c(11.8, 16.8, 3.2),
      p("M10.5 8h3.4M8.8 10.6l2 3.3M15.5 11l-2.4 3.4"),
    ],
  },
  link: {
    label: "Link", category: "Diagram",
    aliases: ["chain", "connect", "url", "reference", "relation", "attach"],
    shapes: [
      p("M10.1 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"),
      p("M13.9 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
    ],
  },
  database: {
    label: "Database", category: "Diagram",
    aliases: ["db", "storage", "sql", "data store", "cylinder", "persistence"],
    shapes: [
      p("M4.6 6.2c0-1.7 3.4-2.9 7.4-2.9s7.4 1.2 7.4 2.9-3.4 3-7.4 3-7.4-1.3-7.4-3Z"),
      p("M4.6 6.2v11.5c0 1.7 3.4 3 7.4 3s7.4-1.3 7.4-3V6.2"),
      p("M4.6 12c0 1.7 3.4 3 7.4 3s7.4-1.3 7.4-3"),
    ],
  },
  server: {
    label: "Server", category: "Diagram",
    aliases: ["host", "machine", "node", "rack", "backend", "vm"],
    shapes: [
      p("M4 5.6C4 4.7 4.7 4 5.6 4h12.8c.9 0 1.6.7 1.6 1.6v3.2c0 .9-.7 1.6-1.6 1.6H5.6C4.7 10.4 4 9.7 4 8.8Z"),
      p("M4 15.2c0-.9.7-1.6 1.6-1.6h12.8c.9 0 1.6.7 1.6 1.6v3.2c0 .9-.7 1.6-1.6 1.6H5.6C4.7 20 4 19.3 4 18.4Z"),
      p("M7.5 7.2h.01M7.5 16.8h.01M11.5 7.2h5M11.5 16.8h5"),
    ],
  },
  cloud: {
    label: "Cloud", category: "Diagram",
    aliases: ["hosting", "saas", "internet", "remote", "provider", "online"],
    shapes: [
      p("M7.2 18.6a4.2 4.2 0 0 1-.6-8.3 5.6 5.6 0 0 1 10.8-.6 4.5 4.5 0 0 1 .1 8.9Z"),
    ],
  },
  branch: {
    label: "Branch", category: "Diagram",
    aliases: ["git", "fork", "split", "version", "merge", "decision"],
    shapes: [
      c(6, 5.6, 2.2),
      c(6, 18.4, 2.2),
      c(17.6, 8.6, 2.2),
      p("M6 7.8v8.4"),
      p("M17.6 10.8C17.6 14 15.7 15.4 12.5 16c-2.4.4-4.4.4-6.5.2"),
    ],
  },
  warning: {
    label: "Warning", category: "Diagram",
    aliases: ["alert", "caution", "risk", "danger", "attention", "issue"],
    shapes: [
      p("M12 3.8c.5 0 .9.3 1.2.8l7.2 12.6c.6 1-.1 2.3-1.3 2.3H4.9c-1.2 0-1.9-1.3-1.3-2.3l7.2-12.6c.3-.5.7-.8 1.2-.8Z"),
      p("M12 9.6v4.2"),
      p("M12 16.7h.01"),
    ],
  },
});

export const SKETCH_ICON_NAMES = Object.freeze(Object.keys(SKETCH_GLYPHS));
export const isSketchIconName = (name) => Object.prototype.hasOwnProperty.call(SKETCH_GLYPHS, name);
