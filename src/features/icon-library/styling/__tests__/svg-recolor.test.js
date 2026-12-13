import test from "node:test";
import assert from "node:assert/strict";
import { recolorSvgMonochrome } from "../svgRecolorEngine.js";
import { recolorSvgDuotone } from "../svgDuotoneEngine.js";
import { normalizeSvgTree, parseStyleSheet } from "../svgNormalizer.js";
import { parseSvg } from "../svgParser.js";
import * as H from "./helpers.js";

const P = "#059669"; const S = "#334155";

test("monochrome recolours fills and strokes, keeps geometry, viewBox, size and opacity", () => {
  const r = recolorSvgMonochrome(H.FILL_STROKE, P);
  assert.equal(r.ok, true);
  const root = H.root(r.svg);
  assert.equal(root.attrs.viewBox, "0 0 24 24");
  assert.equal(root.attrs.width, "48");
  const [path] = H.find(r.svg, "path");
  const [circle] = H.find(r.svg, "circle");
  assert.equal(path.attrs.fill, P);
  assert.equal(path.attrs.d, "M0 0h24v24H0z");
  assert.equal(circle.attrs.fill, "none", "none stays none");
  assert.equal(circle.attrs.stroke, P);
  assert.equal(circle.attrs.opacity, "0.5");
  assert.equal(circle.attrs["stroke-width"], "2");
});

test("duotone: primary -> fill, secondary -> stroke, none preserved", () => {
  const r = recolorSvgDuotone(H.FILL_STROKE, P, S);
  assert.equal(r.ok, true);
  const [path] = H.find(r.svg, "path");
  const [circle] = H.find(r.svg, "circle");
  assert.equal(path.attrs.fill, P);
  assert.equal(path.attrs.stroke, undefined, "no stroke is manufactured for a fill-only shape");
  assert.equal(circle.attrs.fill, "none");
  assert.equal(circle.attrs.stroke, S);
});

test("custom HEX colours (including 3-digit and upper case) are accepted; non-hex is refused", () => {
  assert.equal(H.find(recolorSvgMonochrome(H.FILL_ONLY, "#ABC").svg, "path")[0].attrs.fill, "#aabbcc");
  assert.equal(recolorSvgMonochrome(H.FILL_ONLY, "red").code, "invalid-color");
  assert.equal(recolorSvgMonochrome(H.FILL_ONLY, "url(#x)").ok, false);
  assert.equal(recolorSvgDuotone(H.FILL_ONLY, P, null).ok, false);
});

test("fill-only artwork never gains an outline in either mode", () => {
  for (const out of [recolorSvgMonochrome(H.FILL_ONLY, P), recolorSvgDuotone(H.FILL_ONLY, P, S)]) {
    assert.equal(out.ok, true);
    const [path] = H.find(out.svg, "path");
    assert.equal(path.attrs.fill, P);
    assert.equal(path.attrs.stroke, undefined);
  }
});

test("paint that relies on SVG defaults (no attributes) is resolved to default black fill", () => {
  const out = recolorSvgMonochrome(H.NO_ATTRS, P);
  assert.equal(H.find(out.svg, "rect")[0].attrs.fill, P);
  assert.equal(H.find(out.svg, "rect")[0].attrs.stroke, undefined);
});

test("CSS classes, <style> blocks and inline style are resolved, then removed so they cannot override", () => {
  const out = recolorSvgDuotone(H.CSS_CLASSES, P, S);
  assert.equal(out.ok, true);
  const [a, b] = H.find(out.svg, "rect");
  assert.equal(a.attrs.fill, P); assert.equal(a.attrs.stroke, S);
  assert.equal(b.attrs.fill, P); assert.equal(b.attrs.stroke, S, "inline style beats class and is recoloured");
  assert.equal(b.attrs.style, undefined, "folded inline paint removed");
  const style = H.find(out.svg, "style")[0];
  const css = style.children.map((c) => c.text).join("");
  assert.ok(!css.includes("fill") && !css.includes("stroke"), "paint removed from CSS");
  assert.ok(css.includes("opacity"), "non-paint CSS retained");
});

test("CSS cascade: specificity, order and !important", () => {
  const svg = `<svg ${H.NS}><style>rect{fill:#111111}.x{fill:#222222}#i{fill:#333333}.y{fill:#444444 !important}</style><rect class="x" width="1" height="1"/><rect id="i" class="x" width="1" height="1"/><rect id="i" class="y" fill="#999999" style="fill:#555555" width="1" height="1"/></svg>`;
  const fixed = svg.replace('<rect id="i" class="y"', '<rect id="j" class="y"');
  const n = normalizeSvgTree(parseSvg(fixed).root);
  assert.equal(n.ok, true);
  const rects = [...n.root.children].filter((c) => c.name === "rect");
  assert.equal(rects[0].attrs.fill, "#222222");
  assert.equal(rects[1].attrs.fill, "#333333");
  assert.equal(rects[2].attrs.fill, "#444444", "!important rule beats inline style");
});

test("complex selectors that carry colour are unsupported; at-rules are unsupported", () => {
  const complex = `<svg ${H.NS}><style>g > rect{fill:red}</style><g><rect width="1" height="1"/></g></svg>`;
  assert.equal(recolorSvgMonochrome(complex, P).code, "unsupported");
  const media = `<svg ${H.NS}><style>@media print{rect{fill:red}}</style><rect width="1" height="1"/></svg>`;
  assert.equal(recolorSvgMonochrome(media, P).code, "unsupported");
  assert.deepEqual(parseStyleSheet("a{fill:red}").rules[0].declarations[0].prop, "fill");
});

test("inherited group paint, per-child overrides and none are honoured", () => {
  const out = recolorSvgDuotone(H.INHERITED, P, S);
  const [first, second] = H.find(out.svg, "path");
  assert.equal(first.attrs.fill, P); assert.equal(first.attrs.stroke, S);
  assert.equal(second.attrs.fill, "none"); assert.equal(second.attrs.stroke, S);
});

test("currentColor resolves through the inherited color property", () => {
  const out = recolorSvgMonochrome(H.CURRENT_COLOR, P);
  assert.equal(H.find(out.svg, "path")[0].attrs.fill, P);
});

test("gradients: stop colours follow the context, offsets and stop-opacity survive", () => {
  const out = recolorSvgDuotone(H.GRADIENT, P, S);
  assert.equal(out.ok, true);
  const [s0, s1] = H.find(out.svg, "stop");
  assert.equal(s0.attrs["stop-color"], P);
  assert.equal(s1.attrs["stop-color"], P);
  assert.equal(s1.attrs["stop-opacity"], "0.4");
  assert.equal(s1.attrs.offset, "1");
  assert.equal(H.find(out.svg, "rect")[0].attrs.fill, "url(#g)", "reference preserved");
  assert.equal(H.find(out.svg, "linearGradient")[0].attrs.x2, "1");
});

test("a gradient shared by fill AND stroke with different duotone colours is unsupported (not corrupted)", () => {
  assert.equal(recolorSvgDuotone(H.GRADIENT_BOTH, P, S).code, "unsupported");
  assert.equal(recolorSvgMonochrome(H.GRADIENT_BOTH, P).ok, true, "same colour is safe");
});

test("masks and clip paths are left untouched while the masked artwork is recoloured", () => {
  const out = recolorSvgMonochrome(H.MASKED, P);
  assert.equal(out.ok, true);
  assert.equal(H.find(out.svg, "mask").length, 1);
  const maskRects = H.find(out.svg, "mask")[0].children;
  assert.equal(maskRects[0].attrs.fill, "#ffffff");
  assert.equal(maskRects[1].attrs.fill, "#000000");
  assert.equal(H.find(out.svg, "clipPath")[0].children[0].attrs.fill, "#000000");
  const art = H.find(out.svg, "rect").find((r) => r.attrs.mask);
  assert.equal(art.attrs.fill, P);
  assert.equal(art.attrs.mask, "url(#m)");
  assert.equal(art.attrs["clip-path"], "url(#c)");
});

test("text is never modified", () => {
  const out = recolorSvgDuotone(H.WITH_TEXT, P, S);
  const text = H.find(out.svg, "text")[0];
  assert.equal(text.attrs.fill, "#123456");
  assert.equal(text.children[0].text, "VPN");
  assert.equal(H.find(out.svg, "rect")[0].attrs.fill, P);
});

test("transparency: translucent colours keep alpha; transparent / none stay unchanged", () => {
  const out = recolorSvgMonochrome(H.TRANSLUCENT, "#ff8000");
  const [a, b] = H.find(out.svg, "rect");
  assert.equal(a.attrs.fill, "rgba(255,128,0,0.5)");
  assert.equal(b.attrs.fill, "transparent");
});

test("unsafe or unsupported input leaves the caller with a clear failure and no output", () => {
  const bad = recolorSvgMonochrome(`<svg ${H.NS}><script/></svg>`, P);
  assert.equal(bad.ok, false); assert.equal(bad.svg, undefined);
  const pattern = `<svg ${H.NS}><defs><pattern id="p" width="2" height="2"><rect width="1" height="1"/></pattern></defs><rect width="9" height="9" fill="url(#p)"/></svg>`;
  assert.equal(recolorSvgMonochrome(pattern, P).code, "unsupported");
  const nothing = `<svg ${H.NS}><rect width="1" height="1" fill="none"/></svg>`;
  assert.equal(recolorSvgMonochrome(nothing, P).code, "no-paint");
});

test("<use> that would inherit paint is refused rather than mangled", () => {
  const svg = `<svg ${H.NS}><defs><path id="p" d="M0 0h1v1z"/></defs><use href="#p" fill="red"/></svg>`;
  assert.equal(recolorSvgMonochrome(svg, P).code, "unsupported");
  const plain = `<svg ${H.NS}><defs><path id="p" d="M0 0h1v1z" fill="#123456"/></defs><use href="#p"/></svg>`;
  assert.equal(recolorSvgMonochrome(plain, P).ok, true);
});

test("the original string is never mutated and output is deterministic", () => {
  const copy = `${H.FILL_STROKE}`;
  const a = recolorSvgMonochrome(H.FILL_STROKE, P).svg;
  const b = recolorSvgMonochrome(H.FILL_STROKE, P).svg;
  assert.equal(a, b);
  assert.equal(H.FILL_STROKE, copy);
});
