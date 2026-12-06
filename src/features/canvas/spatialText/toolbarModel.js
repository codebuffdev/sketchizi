/**
 * Declarative control sets for the below-element floating toolbar. One descriptor list per variant; the React
 * component renders them and routes every command through one dispatcher, so a control can never be decorative:
 * every id in here has a handler (asserted by tests against COMMAND_IDS).
 */
import {
  CODE_FONT_SIZE, CODE_TOOLBAR_LANGUAGES, SPATIAL_FONTS, SPATIAL_FONT_SIZE, STICKY_COLORS, stickyPalette,
} from "./spatialTextModel.js";
import { CODE_LANGUAGES } from "../codeBlock/codeLanguages.js";
import { BOX_PRESETS } from "../markdownBox/markdownBoxStyle.js";

/** Excalidraw font families offered for Freeform Text (ids are Excalidraw's). */
export const FREEFORM_FONTS = Object.freeze([
  Object.freeze({ value: 1, label: "Hand-drawn" }), Object.freeze({ value: 2, label: "Sans" }), Object.freeze({ value: 3, label: "Code" }),
  Object.freeze({ value: 5, label: "Excalifont" }), Object.freeze({ value: 6, label: "Nunito" }), Object.freeze({ value: 9, label: "Serif" }),
]);
export const FREEFORM_INK = Object.freeze(["#1e1e1e", "#10B981", "#2563EB", "#D97706", "#E11D48", "#F8FAFC"]);
export const FREEFORM_SIZE = Object.freeze({ min: 8, max: 96, step: 2 });

const ALIGN_OPTIONS = Object.freeze([
  Object.freeze({ value: "left", label: "Align left" }), Object.freeze({ value: "center", label: "Align center" }), Object.freeze({ value: "right", label: "Align right" }),
]);

const SEP = Object.freeze({ kind: "separator", id: "sep" });
const btn = (id, label, extra = {}) => ({ kind: "button", id, label, ...extra });

const COMMON_END = (z = false) => [
  SEP,
  btn("duplicate", "Duplicate", { shortcut: "Mod+D" }),
  ...(z ? [btn("bring-to-front", "Bring to front")] : []),
  btn("delete", "Delete", { shortcut: "Del", danger: true }),
];

/** Every command id the dispatcher must implement. */
export const COMMAND_IDS = Object.freeze([
  "h1", "h2", "body", "bold", "italic", "code", "list", "checklist", "underline", "strike", "insert",
  "surface", "sticky-color", "font-family", "font-size", "font-size-dec", "font-size-inc", "align", "ink",
  "language", "line-numbers", "copy", "duplicate", "bring-to-front", "delete", "more",
]);

export function getToolbarControls(variant, ctx = {}) {
  const f = ctx.formats || {};
  switch (variant) {
    case "markdown":
      return [
        btn("h1", "Heading 1", { text: "H1", pressed: f.h1 }),
        btn("h2", "Heading 2", { text: "H2", pressed: f.h2 }),
        btn("body", "Body text", { text: "Aa" }),
        SEP,
        btn("bold", "Bold", { text: "B", pressed: f.bold, shortcut: "Mod+B" }),
        btn("italic", "Italic", { text: "I", pressed: f.italic, shortcut: "Mod+I" }),
        btn("code", "Inline code", { text: "</>", pressed: f.code }),
        SEP,
        btn("list", "Bullet list", { pressed: f.list }),
        btn("checklist", "Checklist", { pressed: f.checklist }),
        { kind: "menu", id: "insert", label: "Insert block", text: "+", options: [
          { value: "quote", label: "Quote" }, { value: "code", label: "Code block" }, { value: "table", label: "Table" },
          { value: "mermaid", label: "Mermaid diagram" }, { value: "link", label: "Link" },
        ] },
        SEP,
        { kind: "menu", id: "surface", label: "Box surface", text: (BOX_PRESETS.find((p) => p.id === (ctx.boxPreset || "card")) || BOX_PRESETS[1]).label, value: ctx.boxPreset || "card",
          options: BOX_PRESETS.map((preset) => ({ value: preset.id, label: preset.label })) },
        ...COMMON_END(),
      ];
    case "sticky":
      return [
        { kind: "menu", id: "font-family", label: "Font family", text: SPATIAL_FONTS[ctx.fontFamily || "sans"].label, value: ctx.fontFamily || "sans",
          options: Object.values(SPATIAL_FONTS).map((x) => ({ value: x.id, label: x.label })) },
        { kind: "stepper", id: "font-size", label: "Font size", value: ctx.fontSize ?? SPATIAL_FONT_SIZE.stickyDefault, min: SPATIAL_FONT_SIZE.min, max: SPATIAL_FONT_SIZE.max },
        SEP,
        btn("bold", "Bold", { text: "B", pressed: f.bold }),
        btn("italic", "Italic", { text: "I", pressed: f.italic }),
        btn("underline", "Underline", { text: "U", pressed: f.underline }),
        btn("strike", "Strikethrough", { text: "S", pressed: f.strike }),
        SEP,
        { kind: "swatches", id: "sticky-color", label: "Note colour", value: ctx.stickyColor || "amber",
          options: Object.values(STICKY_COLORS).map((c) => ({ value: c.id, label: `${c.label} note`, color: stickyPalette(c.id, ctx.theme || "light").swatch })) },
        { kind: "segmented", id: "align", label: "Text alignment", value: ctx.textAlign || "left", options: ALIGN_OPTIONS },
        btn("list", "Bullet list", { pressed: f.list }),
        ...COMMON_END(true),
      ];
    case "code":
      return [
        { kind: "menu", id: "language", label: "Language", text: CODE_LANGUAGES[ctx.language]?.label || "Language", value: ctx.language,
          options: CODE_TOOLBAR_LANGUAGES.map((id) => ({ value: id, label: CODE_LANGUAGES[id].label })) },
        SEP,
        { kind: "stepper", id: "font-size", label: "Font size", value: ctx.fontSize ?? CODE_FONT_SIZE.default, min: CODE_FONT_SIZE.min, max: CODE_FONT_SIZE.max },
        SEP,
        btn("line-numbers", "Line numbers", { text: "#", pressed: Boolean(ctx.showLineNumbers) }),
        btn("copy", ctx.copied ? "Copied" : "Copy snippet", { text: ctx.copied ? "✓" : null }),
        ...COMMON_END(),
      ];
    case "text":
      return [
        { kind: "menu", id: "font-family", label: "Font family", text: (FREEFORM_FONTS.find((x) => x.value === ctx.fontFamily) || FREEFORM_FONTS[1]).label, value: ctx.fontFamily,
          options: FREEFORM_FONTS.map((x) => ({ value: x.value, label: x.label })) },
        { kind: "stepper", id: "font-size", label: "Font size", value: ctx.fontSize ?? 20, min: FREEFORM_SIZE.min, max: FREEFORM_SIZE.max },
        { kind: "segmented", id: "align", label: "Text alignment", value: ctx.textAlign || "left", options: ALIGN_OPTIONS },
        { kind: "swatches", id: "ink", label: "Text colour", value: String(ctx.ink || "").toLowerCase(), options: FREEFORM_INK.map((c) => ({ value: c.toLowerCase(), label: `Text colour ${c}`, color: c })) },
        ...COMMON_END(true),
        btn("more", "More properties", { text: "⋯" }),
      ];
    default:
      return [];
  }
}

/** Flat list of every command id a control set can emit (used by the "no decorative controls" test). */
export function controlCommandIds(controls) {
  const ids = [];
  for (const c of controls) {
    if (c.kind === "separator") continue;
    ids.push(c.id);
    if (c.kind === "stepper") ids.push(`${c.id}-dec`, `${c.id}-inc`);
  }
  return ids;
}

export const clampStepper = (value, min, max) => Math.min(max, Math.max(min, value));
