const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_SVG_NODES = 12000;
const BLOCKED_ELEMENTS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "image"]);
const REMOVABLE_ELEMENTS = new Set(["metadata"]);
const ALLOWED_ELEMENTS = new Set([
  "svg", "g", "defs", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "textpath", "title", "desc", "style", "symbol", "use", "switch",
  "clippath", "mask", "filter", "lineargradient", "radialgradient", "stop", "pattern",
  "marker", "view", "fegaussianblur", "fecolormatrix", "fecomponenttransfer", "fefunca",
  "fefuncr", "fefuncg", "fefuncb", "feoffset", "feblend", "fecomposite", "feflood",
  "femerge", "femergenode", "femorphology", "feturbulence", "fedisplacementmap",
  "fespecularlighting", "fedistantlight", "fepointlight", "fespotlight", "fediffuselighting",
]);
const ALLOWED_ATTRIBUTES = new Set([
  "id", "class", "style", "xmlns", "xmlns:xlink", "version", "width", "height", "viewbox",
  "preserveaspectratio", "fill", "fill-rule", "fill-opacity", "stroke", "stroke-width",
  "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset",
  "stroke-opacity", "opacity", "color", "display", "visibility", "transform", "transform-origin",
  "vector-effect", "d", "points", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "dx", "dy", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform",
  "spreadmethod", "fx", "fy", "fr", "clip-path", "clip-rule", "clippathunits", "mask", "maskunits",
  "maskcontentunits", "filter", "filterunits", "primitiveunits", "marker-start", "marker-mid",
  "marker-end", "markerwidth", "markerheight", "markerunits", "refx", "refy", "orient",
  "patternunits", "patterncontentunits", "patterntransform", "text-anchor", "dominant-baseline",
  "baseline-shift", "font-family", "font-size", "font-weight", "font-style", "letter-spacing",
  "word-spacing", "text-decoration", "xml:space", "href", "xlink:href", "shape-rendering",
  "text-rendering", "paint-order", "begin", "end", "repeatcount", "calcmode", "keytimes",
  "keysplines", "values", "from", "to", "attributename", "attributetype", "operator", "k1", "k2",
  "k3", "k4", "stddeviation", "in", "in2", "result", "slope", "intercept", "amplitude",
  "exponent", "seed", "numoctaves", "basefrequency", "stitchtiles", "edgemode",
  "xchannelselector", "ychannelselector", "scale", "mode", "flood-color", "flood-opacity",
  "lighting-color", "surfacescale", "diffuseconstant", "specularconstant", "specularexponent",
  "pointsatx", "pointsaty", "pointsatz", "limitingconeangle", "pathlength", "role", "focusable",
  "tabindex",
]);
const SAFE_URL = /^url\(\s*#[\w:.-]+\s*\)$/i;

export function decodeSvgDataUrl(dataURL) {
  if (typeof dataURL !== "string" || !/^data:image\/svg\+xml(?:;[^,]*)?,/i.test(dataURL)) return null;
  const comma = dataURL.indexOf(","); if (comma < 0) return null;
  const metadata = dataURL.slice(0, comma), payload = dataURL.slice(comma + 1);
  try {
    if (/;base64/i.test(metadata)) {
      const binary = atob(payload), bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch { return null; }
}
export function encodeSvgDataUrl(markup) {
  if (typeof markup !== "string") return null;
  try {
    const bytes = new TextEncoder().encode(markup); let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return `data:image/svg+xml;base64,${btoa(binary)}`;
  } catch { return null; }
}
function safeReference(value) {
  const text = String(value || "").trim();
  return !text || text.startsWith("#") || SAFE_URL.test(text);
}
function sanitizeDocument(document) {
  const root = document.documentElement;
  if (!root || root.localName?.toLowerCase() !== "svg") throw new Error("The document root is not SVG.");
  const all = [root, ...root.querySelectorAll("*")];
  if (all.length > MAX_SVG_NODES) throw new Error("SVG contains too many elements.");
  for (const node of all) {
    const tag = String(node.localName || "").toLowerCase();
    if (BLOCKED_ELEMENTS.has(tag)) throw new Error(`SVG element <${tag}> is not allowed.`);
    if (REMOVABLE_ELEMENTS.has(tag)) { node.remove(); continue; }
    if (!ALLOWED_ELEMENTS.has(tag)) throw new Error(`Unsupported SVG element <${tag}>; original artwork was preserved.`);
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase(), value = attribute.value || "";
      if (name.startsWith("on")) { node.removeAttribute(attribute.name); continue; }
      if (!ALLOWED_ATTRIBUTES.has(name) && !name.startsWith("aria-") && !name.startsWith("data-")) {
        node.removeAttribute(attribute.name); continue;
      }
      if (["href", "xlink:href"].includes(name) && !safeReference(value)) { node.removeAttribute(attribute.name); continue; }
      if (["style", "fill", "stroke", "filter", "clip-path", "mask"].includes(name) &&
          (/expression\s*\(|@import|url\(\s*['"]?(?:https?:|data:|javascript:|\/\/)/i.test(value))) node.removeAttribute(attribute.name);
    }
  }
  for (const styleNode of [...root.querySelectorAll("style")]) {
    const css = styleNode.textContent || "";
    if (/@import|expression\s*\(|url\(\s*['"]?(?:https?:|data:|javascript:|\/\/)/i.test(css)) styleNode.remove();
  }
}
export function parseSvgMarkup(markup) {
  if (typeof markup !== "string" || !markup.trim()) throw new Error("SVG markup is empty.");
  if (new TextEncoder().encode(markup).length > MAX_SVG_BYTES) throw new Error("SVG exceeds the 2 MB processing limit.");
  if (/<!DOCTYPE|<!ENTITY/i.test(markup)) throw new Error("SVG document types and entity declarations are not allowed.");
  if (typeof DOMParser === "undefined") throw new Error("Structured SVG parsing is unavailable in this environment.");
  const document = new DOMParser().parseFromString(markup, "image/svg+xml");
  if (document.querySelector("parsererror")) throw new Error("SVG markup is malformed.");
  sanitizeDocument(document); return document;
}
export function serializeSvgDocument(document) {
  if (typeof XMLSerializer === "undefined") throw new Error("SVG serialization is unavailable in this environment.");
  return new XMLSerializer().serializeToString(document);
}
