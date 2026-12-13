// Structured SVG parsing, validation and sanitising.
//
// SVG is untrusted input. It is turned into a plain element tree (never inserted
// as HTML), checked against a conservative allowlist, and only then handed to the
// recolor engines. In browsers the document is parsed by the native XML
// `DOMParser`; where none exists (Node tests, workers) a small strict XML
// tokenizer builds the same tree. Both paths go through the same validation.

export const SVG_LIMITS = Object.freeze({
  maxBytes: 512 * 1024,
  maxNodes: 6000,
  maxDepth: 48,
  maxAttributeLength: 100_000,
});

export function svgError(code, reason) {
  return { ok: false, code, reason };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

class XmlError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function decodeEntities(text) {
  if (text.indexOf("&") < 0) return text;
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) throw new XmlError("malformed", "Invalid character reference");
      return String.fromCodePoint(code);
    }
    const value = ENTITIES[body];
    if (value === undefined) throw new XmlError("unsafe", `Unsupported entity &${body};`);
    return value;
  });
}

const isSpace = (ch) => ch === " " || ch === "\n" || ch === "\t" || ch === "\r";
const NAME_END = new Set([" ", "\n", "\t", "\r", "/", ">", "="]);

/** Strict, dependency-free XML tokenizer -> element tree. */
function tokenizeXml(text, limits) {
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const stack = [];
  let root = null;
  let nodes = 0;

  const pushNode = (node) => {
    nodes += 1;
    if (nodes > limits.maxNodes) throw new XmlError("too-large", "SVG has too many nodes");
  };

  while (i < n) {
    if (text[i] !== "<") {
      const next = text.indexOf("<", i);
      const end = next < 0 ? n : next;
      const raw = text.slice(i, end);
      i = end;
      if (stack.length) {
        const value = decodeEntities(raw);
        if (value) { pushNode(); stack[stack.length - 1].children.push({ text: value }); }
      } else if (raw.trim()) {
        throw new XmlError("malformed", "Text outside the root element");
      }
      continue;
    }
    if (text.startsWith("<!--", i)) {
      const end = text.indexOf("-->", i + 4);
      if (end < 0) throw new XmlError("malformed", "Unterminated comment");
      i = end + 3;
      continue;
    }
    if (text.startsWith("<![CDATA[", i)) {
      const end = text.indexOf("]]>", i + 9);
      if (end < 0) throw new XmlError("malformed", "Unterminated CDATA section");
      if (stack.length) { pushNode(); stack[stack.length - 1].children.push({ text: text.slice(i + 9, end) }); }
      i = end + 3;
      continue;
    }
    if (text.startsWith("<?", i)) {
      const end = text.indexOf("?>", i + 2);
      if (end < 0) throw new XmlError("malformed", "Unterminated processing instruction");
      i = end + 2;
      continue;
    }
    if (text.startsWith("<!", i)) {
      // DOCTYPE: allowed only without an internal subset (no entity declarations).
      let j = i + 2;
      let quote = "";
      while (j < n) {
        const ch = text[j];
        if (quote) { if (ch === quote) quote = ""; }
        else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === "[") throw new XmlError("unsafe", "DOCTYPE internal subsets are not allowed");
        else if (ch === ">") break;
        j += 1;
      }
      if (j >= n) throw new XmlError("malformed", "Unterminated declaration");
      i = j + 1;
      continue;
    }
    if (text[i + 1] === "/") {
      const end = text.indexOf(">", i + 2);
      if (end < 0) throw new XmlError("malformed", "Unterminated closing tag");
      const name = text.slice(i + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) throw new XmlError("malformed", `Mismatched closing tag </${name}>`);
      i = end + 1;
      continue;
    }
    // Opening tag
    let j = i + 1;
    let nameEnd = j;
    while (nameEnd < n && !NAME_END.has(text[nameEnd])) nameEnd += 1;
    const name = text.slice(j, nameEnd);
    if (!name) throw new XmlError("malformed", "Empty tag name");
    j = nameEnd;
    const attrs = {};
    let selfClosing = false;
    for (;;) {
      while (j < n && isSpace(text[j])) j += 1;
      if (j >= n) throw new XmlError("malformed", "Unterminated tag");
      if (text[j] === ">") { j += 1; break; }
      if (text[j] === "/" && text[j + 1] === ">") { selfClosing = true; j += 2; break; }
      let attrEnd = j;
      while (attrEnd < n && !NAME_END.has(text[attrEnd])) attrEnd += 1;
      const attrName = text.slice(j, attrEnd);
      if (!attrName) throw new XmlError("malformed", "Invalid attribute");
      j = attrEnd;
      while (j < n && isSpace(text[j])) j += 1;
      if (text[j] !== "=") throw new XmlError("malformed", `Attribute ${attrName} has no value`);
      j += 1;
      while (j < n && isSpace(text[j])) j += 1;
      const quote = text[j];
      if (quote !== '"' && quote !== "'") throw new XmlError("malformed", `Attribute ${attrName} is not quoted`);
      const close = text.indexOf(quote, j + 1);
      if (close < 0) throw new XmlError("malformed", "Unterminated attribute value");
      const rawValue = text.slice(j + 1, close);
      if (rawValue.indexOf("<") >= 0) throw new XmlError("malformed", "'<' in attribute value");
      if (Object.prototype.hasOwnProperty.call(attrs, attrName)) throw new XmlError("malformed", `Duplicate attribute ${attrName}`);
      attrs[attrName] = decodeEntities(rawValue);
      j = close + 1;
    }
    pushNode();
    const element = { name, attrs, children: [] };
    if (stack.length) stack[stack.length - 1].children.push(element);
    else if (root) throw new XmlError("malformed", "Multiple root elements");
    else root = element;
    if (!selfClosing) {
      stack.push(element);
      if (stack.length > limits.maxDepth) throw new XmlError("too-large", "SVG is nested too deeply");
    }
    i = j;
  }
  if (stack.length) throw new XmlError("malformed", "Unclosed element");
  if (!root) throw new XmlError("malformed", "No root element");
  return root;
}

/** Converts a native DOM tree (from DOMParser) into the same plain tree. */
export function domToTree(domElement, limits = SVG_LIMITS) {
  let nodes = 0;
  const convert = (node, depth) => {
    if (depth > limits.maxDepth) throw new XmlError("too-large", "SVG is nested too deeply");
    nodes += 1;
    if (nodes > limits.maxNodes) throw new XmlError("too-large", "SVG has too many nodes");
    const attrs = {};
    for (const attribute of Array.from(node.attributes || [])) attrs[attribute.name] = attribute.value;
    const children = [];
    for (const child of Array.from(node.childNodes || [])) {
      if (child.nodeType === 1) children.push(convert(child, depth + 1));
      else if (child.nodeType === 3 || child.nodeType === 4) {
        nodes += 1;
        children.push({ text: child.nodeValue || "" });
      }
    }
    return { name: node.nodeName, attrs, children };
  };
  return convert(domElement, 0);
}

function parseWithNativeParser(source, limits) {
  const parser = new globalThis.DOMParser();
  const doc = parser.parseFromString(source, "image/svg+xml");
  const documentElement = doc?.documentElement;
  if (!documentElement) throw new XmlError("malformed", "No root element");
  if (documentElement.nodeName === "parsererror" || (doc.getElementsByTagName && doc.getElementsByTagName("parsererror").length)) {
    throw new XmlError("malformed", "The SVG could not be parsed");
  }
  return domToTree(documentElement, limits);
}

/** Parses SVG text into a plain tree. Never throws. */
export function parseSvg(source, options = {}) {
  const limits = { ...SVG_LIMITS, ...(options.limits || {}) };
  if (typeof source !== "string" || !source.trim()) return svgError("malformed", "Empty SVG document");
  if (source.length > limits.maxBytes) return svgError("too-large", "SVG exceeds the size limit");
  if (/<!ENTITY/i.test(source)) return svgError("unsafe", "Entity declarations are not allowed");
  try {
    const useNative = options.useNativeParser !== false && typeof globalThis.DOMParser === "function";
    const root = useNative ? parseWithNativeParser(source, limits) : tokenizeXml(source, limits);
    if (root.name !== "svg") return svgError("malformed", "The document root is not <svg>");
    return { ok: true, root };
  } catch (error) {
    if (error instanceof XmlError) return svgError(error.code, error.message);
    return svgError("malformed", "The SVG could not be parsed");
  }
}

// ---------------------------------------------------------------------------
// Sanitising (conservative allowlist)
// ---------------------------------------------------------------------------

const word = (text) => new Set(text.split(/\s+/).filter(Boolean));

export const ALLOWED_ELEMENTS = word(`
  svg g defs symbol use path rect circle ellipse line polyline polygon text tspan title desc style
  linearGradient radialGradient stop clipPath mask pattern marker image
  filter feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting
  feDisplacementMap feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage
  feMerge feMergeNode feMorphology feOffset feSpecularLighting feTile feTurbulence feDistantLight
  fePointLight feSpotLight
`);

// Executable / navigating / externally loading constructs: the whole document is rejected.
export const DANGEROUS_ELEMENTS = word(`
  script foreignObject iframe object embed audio video canvas a animate animateMotion animateTransform set
  handler listener discard
`);

const EDITOR_PREFIXES = ["sodipodi:", "inkscape:", "rdf:", "cc:", "dc:", "xmlns:inkscape", "xmlns:sodipodi", "xmlns:rdf", "xmlns:cc", "xmlns:dc", "xmlns:svg"];
const STRIPPED_ELEMENTS = word("metadata");

export const ALLOWED_ATTRIBUTES = word(`
  id class style version xmlns xmlns:xlink xml:space role focusable tabindex aria-label aria-hidden aria-labelledby
  x y width height cx cy r rx ry x1 y1 x2 y2 d points viewBox preserveAspectRatio transform gradientTransform gradientUnits
  patternTransform patternUnits patternContentUnits spreadMethod offset fx fy fr markerWidth markerHeight markerUnits
  refX refY orient clipPathUnits maskUnits maskContentUnits primitiveUnits filterUnits filterRes
  fill stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset
  stroke-opacity fill-opacity fill-rule clip-rule opacity stop-color stop-opacity color flood-color flood-opacity
  lighting-color display visibility overflow clip-path mask filter marker-start marker-mid marker-end mix-blend-mode
  isolation vector-effect shape-rendering color-interpolation color-interpolation-filters paint-order mask-type
  font-family font-size font-weight font-style text-anchor text-decoration letter-spacing word-spacing
  dominant-baseline alignment-baseline baseline-shift dx dy rotate textLength lengthAdjust writing-mode
  in in2 result stdDeviation mode operator k1 k2 k3 k4 type values tableValues slope intercept amplitude exponent
  radius order kernelMatrix divisor bias targetX targetY edgeMode surfaceScale diffuseConstant specularConstant
  specularExponent baseFrequency numOctaves seed stitchTiles scale xChannelSelector yChannelSelector
  azimuth elevation z pointsAtX pointsAtY pointsAtZ limitingConeAngle kernelUnitLength
`);

const REF_ATTRIBUTES = word("href xlink:href");
const DATA_IMAGE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]*$/i;
const SAFE_URL_REF = /url\(\s*(["']?)#[^)"'\s]+\1\s*\)/gi;

/** A value may contain url(...) only as a same-document #fragment reference. */
function hasUnsafeUrl(value) {
  if (!/url\s*\(/i.test(value)) return false;
  const stripped = value.replace(SAFE_URL_REF, "");
  return /url\s*\(/i.test(stripped);
}

function hasScriptLikeValue(value) {
  return /javascript\s*:|expression\s*\(|vbscript\s*:|-moz-binding|behavior\s*:|@import|data\s*:\s*text\/html/i.test(value);
}

function isEditorName(name) {
  const lower = name.toLowerCase();
  return EDITOR_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function sanitizeElement(element, ctx) {
  const name = element.name;
  if (DANGEROUS_ELEMENTS.has(name)) throw new XmlError("unsafe", `<${name}> is not allowed`);
  if (isEditorName(name) || STRIPPED_ELEMENTS.has(name)) { ctx.warnings.push(`Removed <${name}>`); return null; }
  if (!ALLOWED_ELEMENTS.has(name)) throw new XmlError("unsupported", `<${name}> is not a supported SVG element`);

  const attrs = {};
  for (const [key, value] of Object.entries(element.attrs)) {
    const lower = key.toLowerCase();
    if (lower.startsWith("on")) throw new XmlError("unsafe", `Event handler attribute ${key} is not allowed`);
    if (value.length > ctx.limits.maxAttributeLength) throw new XmlError("too-large", `Attribute ${key} is too long`);
    if (isEditorName(key)) continue;
    if (REF_ATTRIBUTES.has(key)) {
      const trimmed = value.trim();
      const isFragment = trimmed.startsWith("#") && trimmed.length > 1;
      const isInlineImage = name === "image" && DATA_IMAGE.test(trimmed);
      if (!isFragment && !isInlineImage) throw new XmlError("unsafe", "External references are not allowed");
      attrs[key] = trimmed;
      continue;
    }
    if (hasScriptLikeValue(value)) throw new XmlError("unsafe", `Unsafe value in ${key}`);
    if (hasUnsafeUrl(value)) throw new XmlError("unsafe", `External url() reference in ${key}`);
    if (key.startsWith("data-")) { attrs[key] = value; continue; }
    if (!ALLOWED_ATTRIBUTES.has(key)) { ctx.warnings.push(`Dropped attribute ${key}`); continue; }
    attrs[key] = value;
  }
  if (name === "image" && !attrs.href && !attrs["xlink:href"]) throw new XmlError("unsafe", "<image> without an inline source");

  const keepsText = name === "text" || name === "tspan" || name === "style" || name === "title" || name === "desc";
  const children = [];
  for (const child of element.children) {
    if (child.text !== undefined) {
      if (keepsText) {
        if (name === "style" && hasScriptLikeValue(child.text)) throw new XmlError("unsafe", "Unsafe CSS");
        if (name === "style" && hasUnsafeUrl(child.text)) throw new XmlError("unsafe", "External url() reference in CSS");
        children.push({ text: child.text });
      }
      continue;
    }
    const clean = sanitizeElement(child, ctx);
    if (clean) children.push(clean);
  }
  return { name, attrs, children };
}

/** Returns `{ ok, root, warnings }` or `{ ok: false, code, reason }`. */
export function sanitizeSvgTree(root, options = {}) {
  const ctx = { warnings: [], limits: { ...SVG_LIMITS, ...(options.limits || {}) } };
  try {
    const clean = sanitizeElement(root, ctx);
    if (!clean) return svgError("malformed", "The document has no drawable content");
    if (!clean.attrs.xmlns) clean.attrs = { xmlns: "http://www.w3.org/2000/svg", ...clean.attrs };
    return { ok: true, root: clean, warnings: ctx.warnings };
  } catch (error) {
    if (error instanceof XmlError) return svgError(error.code, error.message);
    return svgError("malformed", "The SVG could not be validated");
  }
}

/** parse + sanitise in one step. */
export function parseAndSanitizeSvg(source, options = {}) {
  const parsed = parseSvg(source, options);
  if (!parsed.ok) return parsed;
  return sanitizeSvgTree(parsed.root, options);
}

// ---------------------------------------------------------------------------
// Serialising
// ---------------------------------------------------------------------------

const escapeText = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function serializeSvgTree(node) {
  if (node.text !== undefined) return escapeText(node.text);
  const attrs = Object.entries(node.attrs).map(([k, v]) => ` ${k}="${escapeAttr(String(v))}"`).join("");
  if (!node.children.length) return `<${node.name}${attrs}/>`;
  return `<${node.name}${attrs}>${node.children.map(serializeSvgTree).join("")}</${node.name}>`;
}

export function cloneSvgTree(node) {
  if (node.text !== undefined) return { text: node.text };
  return { name: node.name, attrs: { ...node.attrs }, children: node.children.map(cloneSvgTree) };
}

export function* walkElements(node) {
  if (node.text !== undefined) return;
  yield node;
  for (const child of node.children) yield* walkElements(child);
}
