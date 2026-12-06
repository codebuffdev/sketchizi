import { parseSvg, walkElements } from "../svgParser.js";

export const find = (svg, name) => {
  const parsed = parseSvg(svg);
  if (!parsed.ok) throw new Error(`fixture failed to parse: ${parsed.reason}`);
  return [...walkElements(parsed.root)].filter((el) => el.name === name);
};
export const root = (svg) => parseSvg(svg).root;

export const NS = 'xmlns="http://www.w3.org/2000/svg"';
export const FILL_STROKE = `<svg ${NS} viewBox="0 0 24 24" width="48" height="48"><path id="a" d="M0 0h24v24H0z" fill="#ff0000"/><circle id="b" cx="12" cy="12" r="4" fill="none" stroke="#00ff00" stroke-width="2" opacity="0.5"/></svg>`;
export const FILL_ONLY = `<svg ${NS} viewBox="0 0 10 10"><path d="M0 0h10v10H0z" fill="#112233"/></svg>`;
export const NO_ATTRS = `<svg ${NS} viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`;
export const CSS_CLASSES = `<svg ${NS} viewBox="0 0 10 10"><style>.a{fill:#ff0000;stroke:#0000ff}.b{fill:#00ff00;opacity:.5}</style><rect class="a" width="4" height="4"/><rect class="b" x="5" width="4" height="4" style="stroke:#123456"/></svg>`;
export const INHERITED = `<svg ${NS} viewBox="0 0 10 10"><g fill="#ff0000" stroke="#0000ff"><path d="M0 0h5v5z"/><path d="M5 5h5v5z" fill="none"/></g></svg>`;
export const CURRENT_COLOR = `<svg ${NS} viewBox="0 0 10 10" color="#abcdef"><path d="M0 0h10v10z" fill="currentColor"/></svg>`;
export const GRADIENT = `<svg ${NS} viewBox="0 0 10 10"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff" stop-opacity="0.4"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`;
export const GRADIENT_BOTH = `<svg ${NS} viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)" stroke="url(#g)"/></svg>`;
export const MASKED = `<svg ${NS} viewBox="0 0 10 10"><defs><mask id="m"><rect width="10" height="10" fill="#ffffff"/><circle cx="5" cy="5" r="2" fill="#000000"/></mask><clipPath id="c"><rect width="8" height="8" fill="#000000"/></clipPath></defs><rect width="10" height="10" fill="#ff0000" mask="url(#m)" clip-path="url(#c)"/></svg>`;
export const WITH_TEXT = `<svg ${NS} viewBox="0 0 10 10"><rect width="4" height="4" fill="#ff0000"/><text x="1" y="9" fill="#123456">VPN</text></svg>`;
export const TRANSLUCENT = `<svg ${NS} viewBox="0 0 10 10"><rect width="4" height="4" fill="rgba(255,0,0,0.5)"/><rect x="5" width="4" height="4" fill="transparent"/></svg>`;
