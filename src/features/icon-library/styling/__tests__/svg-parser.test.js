import test from "node:test";
import assert from "node:assert/strict";
import { parseSvg, parseAndSanitizeSvg, serializeSvgTree, SVG_LIMITS, domToTree } from "../svgParser.js";
import { FILL_STROKE, NS } from "./helpers.js";

test("parses a structured tree and round-trips through the serializer", () => {
  const parsed = parseSvg(FILL_STROKE);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.root.name, "svg");
  assert.equal(parsed.root.attrs.viewBox, "0 0 24 24");
  assert.equal(parsed.root.children.length, 2);
  const again = parseSvg(serializeSvgTree(parsed.root));
  assert.deepEqual(again.root, parsed.root);
});

test("decodes entities and CDATA in style blocks", () => {
  const parsed = parseSvg(`<svg ${NS}><style><![CDATA[.a > b{fill:red}]]></style><title>A &amp; B</title></svg>`);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.root.children[0].children[0].text, ".a > b{fill:red}");
  assert.equal(parsed.root.children[1].children[0].text, "A & B");
});

test("malformed documents fail safely instead of throwing", () => {
  for (const bad of ["", "   ", "<svg", "<svg><g></svg>", "<svg a=1/>", "<svg a='1' a='2'/>", "<svg/><svg/>", "<html/>", "text<svg/>", "<svg>&bogus;</svg>"]) {
    const result = parseSvg(bad);
    assert.equal(result.ok, false, `expected failure for ${JSON.stringify(bad)}`);
    assert.ok(result.reason);
  }
  assert.equal(parseSvg(null).ok, false);
});

test("entity declarations / DOCTYPE internal subsets are rejected (XXE, billion laughs)", () => {
  const evil = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaa">]><svg ${NS}>&a;</svg>`;
  assert.equal(parseSvg(evil).code, "unsafe");
  assert.equal(parseSvg(`<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg ${NS}/>`).ok, true);
});

test("size, node count and depth limits are enforced", () => {
  assert.equal(parseSvg(`<svg ${NS}>${" ".repeat(SVG_LIMITS.maxBytes)}</svg>`).code, "too-large");
  assert.equal(parseSvg(`<svg ${NS}>${"<g/>".repeat(SVG_LIMITS.maxNodes + 1)}</svg>`).code, "too-large");
  assert.equal(parseSvg(`<svg ${NS}>${"<g>".repeat(SVG_LIMITS.maxDepth + 2)}${"</g>".repeat(SVG_LIMITS.maxDepth + 2)}</svg>`).code, "too-large");
});

test("sanitiser rejects executable, navigating and externally loading content", () => {
  const cases = {
    script: `<svg ${NS}><script>alert(1)</script></svg>`,
    foreignObject: `<svg ${NS}><foreignObject><div/></foreignObject></svg>`,
    "event handler": `<svg ${NS}><rect onclick="alert(1)" width="1" height="1"/></svg>`,
    "onload on root": `<svg ${NS} onload="x()"><rect width="1" height="1"/></svg>`,
    "external href": `<svg ${NS}><use href="https://evil.test/a.svg#x"/></svg>`,
    "javascript href": `<svg ${NS}><use xlink:href="javascript:alert(1)"/></svg>`,
    "external image": `<svg ${NS}><image href="https://evil.test/a.png"/></svg>`,
    "external url() paint": `<svg ${NS}><rect fill="url(https://evil.test/p)" width="1" height="1"/></svg>`,
    "css import": `<svg ${NS}><style>@import url(https://evil.test/a.css);</style></svg>`,
    "css external url": `<svg ${NS}><style>.a{fill:url(http://evil.test/x)}</style></svg>`,
    "inline style url": `<svg ${NS}><rect style="fill:url(//evil.test/x)" width="1" height="1"/></svg>`,
    animate: `<svg ${NS}><rect width="1" height="1"><animate attributeName="x"/></rect></svg>`,
    anchor: `<svg ${NS}><a href="#x"><rect width="1" height="1"/></a></svg>`,
  };
  for (const [name, svg] of Object.entries(cases)) {
    const result = parseAndSanitizeSvg(svg);
    assert.equal(result.ok, false, `${name} must be rejected`);
    assert.ok(["unsafe", "unsupported"].includes(result.code), `${name}: ${result.code}`);
  }
});

test("sanitiser keeps safe fragment references, data: raster images and local url() paint", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const svg = `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient><rect id="r" width="1" height="1"/></defs><use xlink:href="#r"/><rect width="1" height="1" fill="url(#g)"/><image width="1" height="1" href="${png}"/></svg>`;
  const result = parseAndSanitizeSvg(svg);
  assert.equal(result.ok, true);
});

test("editor metadata is stripped and unknown attributes dropped with warnings", () => {
  const svg = `<svg ${NS} xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"><metadata>x</metadata><inkscape:foo/><rect inkscape:label="a" bogus="1" data-x="2" width="1" height="1"/></svg>`;
  const result = parseAndSanitizeSvg(svg);
  assert.equal(result.ok, true);
  const rect = result.root.children[0];
  assert.equal(rect.name, "rect");
  assert.equal(rect.attrs.bogus, undefined);
  assert.equal(rect.attrs["inkscape:label"], undefined);
  assert.equal(rect.attrs["data-x"], "2");
  assert.ok(result.warnings.length >= 2);
});

test("unknown elements are reported as unsupported, never silently kept", () => {
  assert.equal(parseAndSanitizeSvg(`<svg ${NS}><weird/></svg>`).code, "unsupported");
});

test("the native DOMParser path converts to the same tree", () => {
  const attr = (name, value) => ({ name, value });
  const fake = {
    nodeName: "svg", attributes: [attr("viewBox", "0 0 1 1")],
    childNodes: [{ nodeType: 1, nodeName: "rect", attributes: [attr("fill", "#f00")], childNodes: [] }, { nodeType: 3, nodeValue: "t" }],
  };
  const tree = domToTree(fake);
  assert.deepEqual(tree, { name: "svg", attrs: { viewBox: "0 0 1 1" }, children: [{ name: "rect", attrs: { fill: "#f00" }, children: [] }, { text: "t" }] });
  const original = globalThis.DOMParser;
  globalThis.DOMParser = class { parseFromString() { return { documentElement: fake, getElementsByTagName: () => [] }; } };
  try {
    const result = parseSvg("<svg/>");
    assert.equal(result.ok, true);
    assert.equal(result.root.children[0].name, "rect");
    globalThis.DOMParser = class { parseFromString() { return { documentElement: { nodeName: "parsererror", attributes: [], childNodes: [] }, getElementsByTagName: () => [] }; } };
    assert.equal(parseSvg("<svg").code, "malformed");
  } finally { globalThis.DOMParser = original; }
});
