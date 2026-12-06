// Resolves how an SVG is actually painted so the recolor engines can work on
// facts instead of guessing:
//   1. paint declared via attributes, <style> rules (class / id / tag selectors)
//      and inline style is folded into ONE explicit presentation attribute per
//      element (CSS cascade order respected), and the folded declarations are
//      removed from <style> / style="" so they cannot override later edits;
//   2. inherited paint (fill / stroke / color / currentColor) is resolved for
//      every drawable shape.
// Nothing here changes geometry, opacity, masks, clip paths, filters or text.

import { cloneSvgTree, walkElements } from "./svgParser.js";

export const PAINT_PROPS = Object.freeze(["fill", "stroke", "stop-color", "color"]);
const PAINT_SET = new Set(PAINT_PROPS);

export const SHAPE_ELEMENTS = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
// Content that defines alpha / effects rather than visible artwork: never recoloured.
const PASSIVE_CONTAINERS = new Set(["mask", "clipPath", "pattern", "filter", "linearGradient", "radialGradient", "title", "desc", "style"]);
// Content drawn only when referenced; resolved with the default paint context.
const DEFINITION_CONTAINERS = new Set(["defs", "symbol", "marker"]);
const TEXT_ELEMENTS = new Set(["text", "tspan"]);

// ---------------------------------------------------------------------------
// CSS helpers (declaration lists and simple selectors only)
// ---------------------------------------------------------------------------

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const ch of text) {
    if (quote) { current += ch; if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === separator && depth === 0) { parts.push(current); current = ""; continue; }
    current += ch;
  }
  parts.push(current);
  return parts;
}

export function parseDeclarations(text) {
  const declarations = [];
  for (const part of splitTopLevel(String(text || ""), ";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    let value = part.slice(colon + 1).trim();
    let important = false;
    if (/!\s*important$/i.test(value)) { important = true; value = value.replace(/!\s*important$/i, "").trim(); }
    if (prop && value) declarations.push({ prop, value, important });
  }
  return declarations;
}

export function serializeDeclarations(declarations) {
  return declarations.map((d) => `${d.prop}:${d.value}${d.important ? " !important" : ""}`).join(";");
}

/** Returns { rules, unsupportedAtRule }. Rules: { selectors, declarations, order }. */
export function parseStyleSheet(text) {
  const rules = [];
  let unsupportedAtRule = null;
  let i = 0;
  const source = String(text || "").replace(/\/\*[\s\S]*?\*\//g, "");
  const n = source.length;
  let order = 0;
  while (i < n) {
    const open = source.indexOf("{", i);
    if (open < 0) break;
    const prelude = source.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < n && depth > 0) {
      if (source[j] === "{") depth += 1;
      else if (source[j] === "}") depth -= 1;
      j += 1;
    }
    const body = source.slice(open + 1, j - 1);
    i = j;
    if (prelude.startsWith("@")) { unsupportedAtRule = unsupportedAtRule || prelude.split(/\s/)[0]; continue; }
    rules.push({ selectors: splitTopLevel(prelude, ",").map((s) => s.trim()).filter(Boolean), declarations: parseDeclarations(body), order: order += 1 });
  }
  return { rules, unsupportedAtRule };
}

/** Parses `tag.class#id` style simple selectors; null for anything more complex. */
function parseSimpleSelector(selector) {
  if (!selector || /[\s>+~[\]:()]/.test(selector)) return null;
  let tag = null;
  const classes = [];
  let id = null;
  let i = 0;
  if (selector[0] === "*") i = 1;
  else if (/[a-z]/i.test(selector[0])) {
    let j = 0;
    while (j < selector.length && !".#".includes(selector[j])) j += 1;
    tag = selector.slice(0, j);
    i = j;
  }
  while (i < selector.length) {
    const kind = selector[i];
    if (kind !== "." && kind !== "#") return null;
    let j = i + 1;
    while (j < selector.length && !".#".includes(selector[j])) j += 1;
    const value = selector.slice(i + 1, j);
    if (!value) return null;
    if (kind === ".") classes.push(value); else id = value;
    i = j;
  }
  return { tag, classes, id, specificity: (id ? 100 : 0) + classes.length * 10 + (tag ? 1 : 0) };
}

function selectorMatches(parsed, element) {
  if (parsed.tag && parsed.tag !== element.name) return false;
  if (parsed.id && element.attrs.id !== parsed.id) return false;
  if (parsed.classes.length) {
    const own = new Set(String(element.attrs.class || "").split(/\s+/).filter(Boolean));
    if (!parsed.classes.every((c) => own.has(c))) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Colour / paint parsing
// ---------------------------------------------------------------------------

/** { kind: none|color|currentColor|url|inherit|context|other, value, ref?, fallback? } */
export function parsePaint(raw) {
  const value = String(raw ?? "").trim();
  const lower = value.toLowerCase();
  if (!value) return { kind: "other", value };
  if (lower === "none" || lower === "transparent") return { kind: "none", value };
  if (lower === "currentcolor") return { kind: "currentColor", value };
  if (lower === "inherit") return { kind: "inherit", value };
  if (lower === "context-fill" || lower === "context-stroke") return { kind: "context", value };
  if (lower === "initial" || lower === "unset" || lower === "revert") return { kind: "other", value };
  if (lower.startsWith("url(")) {
    const close = value.indexOf(")");
    const inside = value.slice(4, close).trim().replace(/^["']|["']$/g, "");
    const fallback = value.slice(close + 1).trim();
    return { kind: "url", value, ref: inside.startsWith("#") ? inside.slice(1) : null, fallback: fallback || null };
  }
  const alpha = colorAlpha(value);
  if (alpha === 0) return { kind: "none", value };
  return { kind: "color", value, alpha };
}

/** Alpha of a CSS colour string (1 when it has none). */
export function colorAlpha(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text[0] === "#") {
    const hex = text.slice(1);
    if (hex.length === 4) return parseInt(hex[3] + hex[3], 16) / 255;
    if (hex.length === 8) return parseInt(hex.slice(6, 8), 16) / 255;
    return 1;
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(text);
  if (fn) {
    const body = fn[2];
    let alphaText = null;
    if (body.includes("/")) alphaText = body.split("/")[1];
    else if (body.split(",").length === 4) alphaText = body.split(",")[3];
    if (alphaText != null) {
      const a = alphaText.trim();
      const parsed = a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a);
      if (Number.isFinite(parsed)) return Math.min(1, Math.max(0, parsed));
    }
  }
  return 1;
}

export function hexToRgb(hex) {
  const value = String(hex).replace("#", "");
  return { r: parseInt(value.slice(0, 2), 16), g: parseInt(value.slice(2, 4), 16), b: parseInt(value.slice(4, 6), 16) };
}

/** Applies a source paint's alpha to a replacement hex colour so translucency survives. */
export function colorWithAlpha(hex, alpha) {
  if (!(alpha < 1)) return hex;
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.round(alpha * 1000) / 1000})`;
}

// ---------------------------------------------------------------------------
// Normalisation
// ---------------------------------------------------------------------------

/**
 * Returns { ok, root, info } with a deep-cloned tree whose paint is explicit,
 * or { ok:false, code:"unsupported", reason } when the cascade cannot be
 * resolved safely.
 */
export function normalizeSvgTree(inputRoot) {
  const root = cloneSvgTree(inputRoot);
  const elements = [...walkElements(root)];
  const styleElements = elements.filter((el) => el.name === "style");

  const rules = [];
  for (const styleEl of styleElements) {
    const text = styleEl.children.map((c) => c.text || "").join("");
    const sheet = parseStyleSheet(text);
    if (sheet.unsupportedAtRule) return { ok: false, code: "unsupported", reason: `CSS ${sheet.unsupportedAtRule} rules are not supported` };
    styleEl.__sheet = sheet;
    for (const rule of sheet.rules) {
      const hasPaint = rule.declarations.some((d) => PAINT_SET.has(d.prop));
      const parsedSelectors = rule.selectors.map(parseSimpleSelector);
      if (hasPaint && parsedSelectors.some((p) => p === null)) {
        return { ok: false, code: "unsupported", reason: "Complex CSS selectors with colours are not supported" };
      }
      rules.push({ rule, parsedSelectors, styleEl });
    }
  }

  // Cascade: attribute < stylesheet (specificity, order) < inline style; !important wins.
  for (const el of elements) {
    if (el.name === "style") continue;
    const candidates = new Map(); // prop -> { value, score }
    const offer = (prop, value, score) => {
      const current = candidates.get(prop);
      if (!current || score >= current.score) candidates.set(prop, { value, score });
    };
    for (const prop of PAINT_PROPS) if (el.attrs[prop] !== undefined) offer(prop, el.attrs[prop], 0);
    for (const { rule, parsedSelectors } of rules) {
      let best = -1;
      for (const parsed of parsedSelectors) {
        if (parsed && selectorMatches(parsed, el)) best = Math.max(best, parsed.specificity);
      }
      if (best < 0) continue;
      for (const d of rule.declarations) {
        if (PAINT_SET.has(d.prop)) offer(d.prop, d.value, 1 + best * 10_000 + rule.order + (d.important ? 300_000_000 : 0));
      }
    }
    let inlineDeclarations = [];
    if (el.attrs.style) {
      inlineDeclarations = parseDeclarations(el.attrs.style);
      for (const d of inlineDeclarations) if (PAINT_SET.has(d.prop)) offer(d.prop, d.value, 100_000_000 + (d.important ? 300_000_000 : 0));
    }
    for (const [prop, { value }] of candidates) el.attrs[prop] = value;
    if (el.attrs.style !== undefined) {
      const kept = inlineDeclarations.filter((d) => !PAINT_SET.has(d.prop));
      if (kept.length) el.attrs.style = serializeDeclarations(kept); else delete el.attrs.style;
    }
  }

  // Remove the folded paint declarations from the stylesheets themselves.
  for (const styleEl of styleElements) {
    const sheet = styleEl.__sheet;
    delete styleEl.__sheet;
    const rewritten = [];
    for (const rule of sheet.rules) {
      const kept = rule.declarations.filter((d) => !PAINT_SET.has(d.prop));
      if (kept.length) rewritten.push(`${rule.selectors.join(",")}{${serializeDeclarations(kept)}}`);
    }
    styleEl.children = rewritten.length ? [{ text: rewritten.join("\n") }] : [];
  }
  const emptyStyles = new Set(styleElements.filter((s) => !s.children.length));
  if (emptyStyles.size) pruneChildren(root, (child) => emptyStyles.has(child));

  return { ok: true, root, info: { hadStyleBlocks: styleElements.length > 0 } };
}

function pruneChildren(node, shouldRemove) {
  node.children = node.children.filter((child) => !shouldRemove(child));
  for (const child of node.children) if (child.text === undefined) pruneChildren(child, shouldRemove);
}

// ---------------------------------------------------------------------------
// Inherited paint resolution
// ---------------------------------------------------------------------------

const DEFAULT_CONTEXT = Object.freeze({ fill: "#000000", stroke: "none", color: "#000000", touched: false });

export function indexById(root) {
  const map = new Map();
  for (const el of walkElements(root)) if (el.attrs.id) map.set(el.attrs.id, el);
  return map;
}

/**
 * Walks drawable artwork. Returns:
 *  { shapes: [{ el, fill, stroke }], stopOwners, gradientUses, unsupported, hasText, hasUse }
 * `fill` / `stroke` are parsed paints after inheritance and currentColor resolution.
 */
export function resolvePaint(root) {
  const ids = indexById(root);
  const shapes = [];
  let unsupported = null;
  let hasText = false;
  let hasUse = false;

  const resolveOwn = (el, ctx) => {
    const next = { ...ctx };
    const read = (prop) => {
      const raw = el.attrs[prop];
      if (raw === undefined) return undefined;
      next.touched = true;
      return raw;
    };
    const color = read("color");
    if (color !== undefined && String(color).trim().toLowerCase() !== "inherit") next.color = color;
    const fill = read("fill");
    if (fill !== undefined && String(fill).trim().toLowerCase() !== "inherit") next.fill = fill;
    const stroke = read("stroke");
    if (stroke !== undefined && String(stroke).trim().toLowerCase() !== "inherit") next.stroke = stroke;
    return next;
  };

  const effective = (rawPaint, ctx) => {
    const paint = parsePaint(rawPaint);
    if (paint.kind === "currentColor") return parsePaint(ctx.color);
    if (paint.kind === "context") { unsupported = unsupported || "context-fill / context-stroke paint"; return paint; }
    if (paint.kind === "url") {
      const target = paint.ref ? ids.get(paint.ref) : null;
      if (!target) {
        if (paint.fallback) return parsePaint(paint.fallback);
        unsupported = unsupported || "dangling paint reference";
      } else if (target.name === "pattern") {
        unsupported = unsupported || "pattern paint";
      } else if (target.name !== "linearGradient" && target.name !== "radialGradient") {
        unsupported = unsupported || "unsupported paint server";
      }
    }
    return paint;
  };

  const visit = (el, ctx) => {
    if (PASSIVE_CONTAINERS.has(el.name)) return;
    if (TEXT_ELEMENTS.has(el.name)) { hasText = true; return; }
    const own = resolveOwn(el, ctx);
    if (el.name === "use") {
      hasUse = true;
      if (own.touched) unsupported = unsupported || "<use> that supplies inherited paint";
      return;
    }
    if (SHAPE_ELEMENTS.has(el.name)) {
      shapes.push({ el, fill: effective(own.fill, own), stroke: effective(own.stroke, own) });
      return;
    }
    const childCtx = DEFINITION_CONTAINERS.has(el.name) ? { ...DEFAULT_CONTEXT } : own;
    for (const child of el.children) if (child.text === undefined) visit(child, childCtx);
  };
  visit(root, { ...DEFAULT_CONTEXT });

  return { shapes, ids, unsupported, hasText, hasUse };
}

/** The gradient element that actually owns <stop> children for `gradient` (follows href chains). */
export function findStopOwner(gradient, ids) {
  const seen = new Set();
  let current = gradient;
  while (current && !seen.has(current)) {
    seen.add(current);
    if (current.children.some((c) => c.name === "stop")) return current;
    const href = current.attrs.href || current.attrs["xlink:href"];
    current = href && href.startsWith("#") ? ids.get(href.slice(1)) : null;
  }
  return null;
}
