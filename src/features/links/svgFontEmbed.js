// Fonts inside exported pictures.
//
// A canvas picture leaves the app as an SVG that is drawn into an <img> and then onto a <canvas> (PNG for Notion, the
// clipboard, downloads). An SVG drawn that way cannot see the page's web fonts and cannot fetch anything, so every face
// its text uses has to be inside the SVG as a data: URL, or the text falls back to a plain system font. Excalidraw's own
// export tries to do that, but its subsetting step can fail and then leaves an unusable URL, and it knows nothing about
// the fonts Sketchizi adds itself (Kalam, JetBrains Mono, Zed Mono). This module fills the gap: for every character of every
// <text>, the first family in its font-family list with a face that covers the character is embedded, whole, from a
// file served by the app itself (no third-party request).
//
// The pure parts (range parsing, face selection, CSS) are exported for Node tests; embedSvgFonts needs a browser.

import kalamLatin from "@fontsource/kalam/files/kalam-latin-400-normal.woff2?url";
import kalamLatinExt from "@fontsource/kalam/files/kalam-latin-ext-400-normal.woff2?url";
import kalamDevanagari from "@fontsource/kalam/files/kalam-devanagari-400-normal.woff2?url";
import monoLatin from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2?url";
import monoLatinExt from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-400-normal.woff2?url";
import monoCyrillic from "@fontsource/jetbrains-mono/files/jetbrains-mono-cyrillic-400-normal.woff2?url";
import monoGreek from "@fontsource/jetbrains-mono/files/jetbrains-mono-greek-400-normal.woff2?url";
import zedLatin from "../../assets/fonts/zed-mono/zed-mono-latin-italic.woff2?url";
import zedLatinExt from "../../assets/fonts/zed-mono/zed-mono-latin-ext-italic.woff2?url";
import zedCyrillicGreek from "../../assets/fonts/zed-mono/zed-mono-cyrillic-greek-italic.woff2?url";

const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

/** Fonts Sketchizi provides itself (Excalidraw does not ship them). Bundled, so exports never depend on Google Fonts. */
export const HOST_FONT_FACES = Object.freeze({
  Kalam: [
    { url: kalamLatin, unicodeRange: LATIN },
    { url: kalamLatinExt, unicodeRange: LATIN_EXT },
    { url: kalamDevanagari, unicodeRange: "U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF,U+11B00-11B09" },
  ],
  "JetBrains Mono": [
    { url: monoLatin, unicodeRange: LATIN },
    { url: monoLatinExt, unicodeRange: LATIN_EXT },
    { url: monoCyrillic, unicodeRange: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116" },
    { url: monoGreek, unicodeRange: "U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF" },
  ],
  "Zed Mono": [
    { url: zedLatin, unicodeRange: LATIN },
    { url: zedLatinExt, unicodeRange: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0300-036F,U+1E00-1EFF,U+2070-20AB,U+20AD-20C0,U+2100-2121,U+2123-2190,U+2192,U+2194-2211,U+2213-2214,U+2216-23FF,U+2500-25FF,U+2610-2612,U+2713-2717" },
    { url: zedCyrillicGreek, unicodeRange: "U+0370-03FF,U+0400-052F" },
  ],
});

const GENERIC_FAMILIES = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "emoji", "math", "fangsong", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded"]);

/** `"U+20-7e,U+a1"` -> [[0x20, 0x7e], [0xa1, 0xa1]]. A missing range means "everything". */
export function parseUnicodeRange(range) {
  const text = String(range ?? "").trim();
  if (!text) return [[0, 0x10ffff]];
  const out = [];
  for (const part of text.split(",")) {
    const m = part.trim().match(/^U\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i);
    if (!m) continue;
    if (m[1].includes("?")) out.push([parseInt(m[1].replace(/\?/g, "0"), 16), parseInt(m[1].replace(/\?/g, "f"), 16)]);
    else out.push([parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]);
  }
  return out;
}

export const rangeCovers = (ranges, codePoint) => ranges.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);

/** The font-family attribute as a list of names, quotes removed, generic and empty entries dropped. */
export function familyList(attribute) {
  return String(attribute ?? "").split(",").map((name) => name.trim().replace(/^["']|["']$/g, "")).filter((name) => name && !GENERIC_FAMILIES.has(name.toLowerCase()));
}

/**
 * Which faces to embed. `runs` = [{ families: string[], text: string }]; `facesFor(family)` = [{ url, unicodeRange }]
 * (or [] when unknown). Each character goes to the first family that has a face covering it, like the browser does.
 * Returns [{ family, url, unicodeRange }] without duplicates.
 */
export function pickFaces(runs, facesFor) {
  const cache = new Map();
  const facesOf = (family) => {
    if (!cache.has(family)) cache.set(family, (facesFor(family) || []).map((face) => ({ ...face, ranges: parseUnicodeRange(face.unicodeRange) })));
    return cache.get(family);
  };
  const picked = new Map();
  for (const { families, text } of runs) {
    for (const ch of new Set(Array.from(String(text ?? "")))) {
      const cp = ch.codePointAt(0);
      if (cp <= 0x20) continue; // spaces and control characters need no glyph
      for (const family of families) {
        const face = facesOf(family).find((f) => rangeCovers(f.ranges, cp));
        if (!face) continue;
        const key = `${family}\n${face.url}`;
        if (!picked.has(key)) picked.set(key, { family, url: face.url, unicodeRange: face.unicodeRange || "" });
        break;
      }
    }
  }
  return [...picked.values()];
}

const cssString = (value) => `"${String(value).replace(/["\\]/g, "\\$&")}"`;
const formatOf = (url) => (/\.woff2(\?|#|$)/i.test(url) ? "woff2" : /\.woff(\?|#|$)/i.test(url) ? "woff" : /\.ttf(\?|#|$)/i.test(url) ? "truetype" : "woff2");

/** One @font-face rule with its file inlined. */
export function fontFaceCss({ family, unicodeRange }, dataUrl, format = "woff2") {
  return `@font-face { font-family: ${cssString(family)}; src: url(${dataUrl}) format("${format}");${unicodeRange ? ` unicode-range: ${unicodeRange};` : ""} font-display: block; }`;
}

/* ------------------------------------------------------------------ browser part */

const dataUrlCache = new Map(); // url -> Promise<string>: each font file is read and encoded once per session

function toDataUrl(url, format) {
  const key = String(url);
  if (!dataUrlCache.has(key)) {
    const pending = fetch(key, { cache: "force-cache" })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.arrayBuffer(); })
      .then((buffer) => {
        const bytes = new Uint8Array(buffer);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return `data:font/${format};base64,${btoa(bin)}`;
      });
    pending.catch(() => dataUrlCache.delete(key)); // a failed read may succeed next time
    dataUrlCache.set(key, pending);
  }
  return dataUrlCache.get(key);
}

/** Faces Excalidraw itself knows about (Excalifont, Virgil, Xiaolai, ...), by family name, served from the app's /fonts. */
async function excalidrawFaces() {
  const byFamily = new Map();
  try {
    const { Fonts } = await import("@excalidraw/excalidraw");
    for (const { fontFaces } of Fonts?.registered?.values?.() || []) {
      for (const face of fontFaces || []) {
        const family = String(face?.fontFace?.family || "").replace(/^["']|["']$/g, "");
        const urls = (face?.urls || []).map(String).filter((u) => !/^https:\/\/esm\.sh\//.test(u)); // the app's own copy only
        if (!family || !urls.length) continue;
        if (!byFamily.has(family)) byFamily.set(family, []);
        byFamily.get(family).push({ url: urls[0], unicodeRange: face.fontFace.unicodeRange || "" });
      }
    }
  } catch { /* no Excalidraw fonts: host fonts still work */ }
  return byFamily;
}

/**
 * Returns the SVG text with every font its text uses embedded. Fonts that cannot be read are skipped (the text then
 * shows in a fallback font, as before); it never throws and returns the input unchanged when there is nothing to do.
 */
export async function embedSvgFonts(svgText) {
  try {
    if (typeof DOMParser === "undefined" || !String(svgText || "").startsWith("<svg")) return svgText;
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const root = doc.documentElement;
    if (!root || root.nodeName !== "svg" || doc.getElementsByTagName("parsererror").length) return svgText;
    const runs = [];
    for (const node of root.querySelectorAll("text")) {
      const families = familyList(node.getAttribute("font-family") || node.closest("[font-family]")?.getAttribute("font-family"));
      if (families.length && node.textContent) runs.push({ families, text: node.textContent });
    }
    if (!runs.length) return svgText;
    const excalidraw = await excalidrawFaces();
    const faces = pickFaces(runs, (family) => HOST_FONT_FACES[family] || excalidraw.get(family) || []);
    if (!faces.length) return svgText;
    const rules = (await Promise.all(faces.map(async (face) => {
      const format = formatOf(face.url);
      try { return fontFaceCss(face, await toDataUrl(new URL(face.url, document.baseURI).toString(), format), format); } catch { return ""; }
    }))).filter(Boolean);
    if (!rules.length) return svgText;
    const ns = "http://www.w3.org/2000/svg";
    let defs = root.querySelector("defs");
    if (!defs) { defs = doc.createElementNS(ns, "defs"); root.insertBefore(defs, root.firstChild); }
    const style = doc.createElementNS(ns, "style");
    style.setAttribute("class", "style-fonts-embedded");
    style.textContent = `\n${rules.join("\n")}\n`; // after Excalidraw's own rules, so these win where both exist
    defs.appendChild(style);
    return new XMLSerializer().serializeToString(root);
  } catch {
    return svgText;
  }
}
