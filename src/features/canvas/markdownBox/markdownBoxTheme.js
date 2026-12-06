/**
 * Palette + metrics for the Markdown Text Box. Shared by the DOM editor (as CSS variables) and the canvas
 * painter, so a box looks the same while it is typed and after it is committed.
 * "dark" is the reference design (warm charcoal + emerald edit ring); "light" is Day Mode.
 */
export const MD_FONT_SANS = "Inter, 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif";
export const MD_FONT_MONO = "'JetBrains Mono', Consolas, 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, monospace";

/** Sticky Note card metrics (same engine as the Markdown card, roomier and tactile). */
export const STICKY_METRICS = Object.freeze({
  paddingX: 18,
  paddingY: 16,
  radius: 12,
  border: 1,
  minHeight: 128,
  defaultWidth: 240,
  peel: 22,
});

export const MD_METRICS = Object.freeze({
  fontSize: 15,
  lineHeight: 23,
  blockGap: 10,
  paddingX: 14,
  paddingY: 10,
  border: 1.5,
  radius: 10,
  minWidth: 140,
  maxWidth: 1200,
  defaultWidth: 380,
  headingScale: Object.freeze([1.9, 1.48, 1.22, 1.08, 1, 0.9]),
  headingWeight: Object.freeze([700, 700, 600, 600, 600, 600]),
  headingLineHeight: 1.3,
  listIndent: 22,
  quoteBar: 3.5,
  quotePadLeft: 12,
  quotePadY: 4,
  codeScale: 0.85,
  codeLineHeight: 19,
  codePad: 10,
  codeRadius: 6,
  tableCellPadX: 8,
  tableCellPadY: 5,
  mermaidMaxHeight: 640,
});

export const MD_THEMES = Object.freeze({
  dark: Object.freeze({
    surface: "rgba(31, 29, 26, 0.85)",
    editBorder: "#34d399",
    selectBorder: "#60a5fa",
    text: "#f2efe9",
    muted: "rgba(242, 239, 233, 0.4)",
    heading: "#f2efe9",
    headingRule: "rgba(255, 255, 255, 0.12)",
    quoteBar: "#60a5fa",
    quoteTint: "rgba(255, 255, 255, 0.04)",
    codeBg: "#141210",
    codeBorder: "#302c26",
    inlineCodeBg: "#282520",
    inlineCodeText: "#fcd34d",
    link: "#7dd3fc",
    tableBorder: "#322e28",
    tableHead: "#282520",
    chipBg: "#282520",
    chipHover: "#35312b",
    toolbarDivider: "#322e28",
    accentCode: "#fcd34d",
    accentMermaid: "#7dd3fc",
    shadow: "0 18px 40px rgba(0, 0, 0, 0.65)",
    mermaidTheme: "dark",
  }),
  light: Object.freeze({
    surface: "rgba(255, 253, 249, 0.94)",
    editBorder: "#10b981",
    selectBorder: "#3b82f6",
    text: "#26231f",
    muted: "rgba(38, 35, 31, 0.42)",
    heading: "#1c1a17",
    headingRule: "rgba(0, 0, 0, 0.12)",
    quoteBar: "#3b82f6",
    quoteTint: "rgba(0, 0, 0, 0.04)",
    codeBg: "#f4f1ea",
    codeBorder: "#ddd7ca",
    inlineCodeBg: "#ece7dc",
    inlineCodeText: "#92400e",
    link: "#0369a1",
    tableBorder: "#ddd7ca",
    tableHead: "#efe9dd",
    chipBg: "#efe9dd",
    chipHover: "#e4dccb",
    toolbarDivider: "#ddd7ca",
    accentCode: "#b45309",
    accentMermaid: "#0369a1",
    shadow: "0 18px 40px rgba(60, 50, 30, 0.25)",
    mermaidTheme: "default",
  }),
});

export const normalizeMdTheme = (theme) => (theme === "dark" ? "dark" : "light");
export const getMdTheme = (theme) => MD_THEMES[normalizeMdTheme(theme)];

export const clampMdWidth = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return MD_METRICS.defaultWidth;
  return Math.round(Math.min(MD_METRICS.maxWidth, Math.max(MD_METRICS.minWidth, n)));
};
