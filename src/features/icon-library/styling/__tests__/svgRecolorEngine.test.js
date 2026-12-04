import test from "node:test";
import assert from "node:assert/strict";
import { recolorSvgDuotone, recolorSvgMonochrome } from "../svgRecolorEngine.js";

const canParseSvg = typeof DOMParser !== "undefined";

test("monochrome recolors SVG fills without manufacturing strokes", { skip: !canParseSvg }, () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z"/><path d="M1 1h2v2z" fill="none"/></svg>';
  const result = recolorSvgMonochrome(svg, "#16856b");
  assert.equal(result.ok, true);
  assert.match(result.svg, /fill:#16856b !important/);
  assert.match(result.svg, /fill="none"/);
  assert.doesNotMatch(result.svg, /stroke:#16856b/);
});

test("monochrome preserves a full-canvas icon tile while recoloring foreground artwork", { skip: !canParseSvg }, () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#7c3aed"/><path d="M20 20h80" fill="none" stroke="#fff" stroke-width="4"/></svg>';
  const result = recolorSvgMonochrome(svg, "#26343b");
  assert.equal(result.ok, true);
  assert.match(result.svg, /fill="#7c3aed"/);
  assert.match(result.svg, /stroke:#26343b !important/);
  assert.doesNotMatch(result.svg, /fill:#26343b !important/);
});

test("duotone maps explicit fills and strokes independently", { skip: !canParseSvg }, () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10" fill="#000" stroke="#fff"/></svg>';
  const result = recolorSvgDuotone(svg, "#2476a8", "#66b7a1");
  assert.equal(result.ok, true);
  assert.match(result.svg, /fill:#2476a8 !important/);
  assert.match(result.svg, /stroke:#66b7a1 !important/);
});

test("duotone refuses a gradient shared by fill and stroke", { skip: !canParseSvg }, () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient></defs><path d="M0 0h10" fill="url(#g)" stroke="url(#g)"/></svg>';
  const result = recolorSvgDuotone(svg, "#2476a8", "#66b7a1");
  assert.equal(result.ok, false);
  assert.match(result.error, /shared by fill and stroke/);
});
