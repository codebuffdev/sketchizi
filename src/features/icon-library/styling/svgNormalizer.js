const PAINT_PROPERTIES = ["fill", "stroke", "color", "stop-color"];
function parseDeclarations(value = "") {
  const result = {};
  for (const declaration of String(value).split(";")) {
    const colon = declaration.indexOf(":"); if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const paint = declaration.slice(colon + 1).trim().replace(/\s*!important\s*$/i, "");
    if (PAINT_PROPERTIES.includes(property) && paint) result[property] = paint;
  }
  return result;
}
function collectClassRules(root) {
  const rules = new Map();
  for (const styleNode of root.querySelectorAll("style")) {
    const css = styleNode.textContent || "", pattern = /\.([\w-]+)\s*\{([^}]*)\}/g;
    let match;
    while ((match = pattern.exec(css))) rules.set(match[1], { ...(rules.get(match[1]) || {}), ...parseDeclarations(match[2]) });
  }
  return rules;
}
function ownDeclarations(node, classRules) {
  const result = {};
  for (const property of PAINT_PROPERTIES) if (node.hasAttribute(property)) result[property] = node.getAttribute(property);
  for (const name of String(node.getAttribute("class") || "").split(/\s+/).filter(Boolean)) Object.assign(result, classRules.get(name) || {});
  Object.assign(result, parseDeclarations(node.getAttribute("style") || ""));
  return result;
}
export function normalizeSvgPaint(document) {
  const classRules = collectClassRules(document.documentElement), paintByNode = new Map();
  const visit = (node, inherited = {}) => {
    if (node.nodeType !== 1) return;
    const current = { ...inherited, ...ownDeclarations(node, classRules) };
    paintByNode.set(node, current);
    for (const child of node.children) visit(child, current);
  };
  visit(document.documentElement, {}); return paintByNode;
}
export function isPreservedPaint(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return !normalized || ["none", "transparent", "inherit", "initial", "unset", "context-fill", "context-stroke"].includes(normalized);
}
export function isLocalGradientReference(value) { return /^url\(\s*#([\w:.-]+)\s*\)$/i.exec(String(value || "").trim()); }
