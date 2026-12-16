// Getting the real picture of a `sketchizi-diagram` embed into an export (HTML, Notion).
//
// An embed is stored as a fence whose first line is an address (`sketchizi://tab/<id>`) and, optionally, a base64 copy of
// the picture. Exporters used to treat it as plain code, so the file ended up with the address text instead of the
// diagram. Here the pure parts live (find the embeds, name them, build the HTML); the browser part is in diagramPicture.js.
// Pure (no DOM, no React) so it runs in Node tests.

import { parseEmbedCaption, parseEmbedCode, STATIC_ADDRESS } from "./embedPayload.js";
import { svgToDataUri } from "./embedToCanvas.js";
import { sanitizeSvgMarkup } from "./diagramEmbedCache.js";

export const DIAGRAM_LANG = "sketchizi-diagram";

export const isDiagramBlock = (b) => Boolean(b) && b.type === "code" && b.lang === DIAGRAM_LANG;

/** Every distinct embed fence body in a list of parsed blocks (quotes are searched too). */
export function collectDiagramCodes(blocks, found = []) {
  for (const b of blocks || []) {
    if (isDiagramBlock(b)) { if (!found.includes(b.code)) found.push(b.code); }
    else if (b.type === "quote") collectDiagramCodes(b.children, found);
  }
  return found;
}

/** Human name for an embed: the picture's own name, else a numbered fallback. */
export const diagramLabel = (picture, index = 1) => String(picture?.name || "").trim() || `Diagram ${index}`;

/** A file-safe base name, e.g. `diagram-1-auth-flow`. */
export function diagramFileBase(label, index) {
  const slug = String(label || "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40);
  return `diagram-${index}${slug && slug !== `diagram-${index}` ? `-${slug}` : ""}`;
}

/** True when the embed has no picture anywhere (no live tab, no saved copy). */
export const hasPicture = (picture) => Boolean(picture && typeof picture.svg === "string" && picture.svg.startsWith("<svg"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * HTML for one embed. The picture goes in an <img> with a data: URI, so the exported file stays a single file, several
 * diagrams can never clash on SVG ids, and nothing inside the SVG can run. Without a picture: a short note, never the address.
 */
export function diagramHtml(code, picture, index = 1) {
  const { address } = parseEmbedCode(code);
  const label = parseEmbedCaption(code).trim() || diagramLabel(picture, index); // the user's caption wins over the canvas name
  if (!hasPicture(picture)) {
    return `<p class="diagram-missing">[Diagram unavailable: ${esc(address === STATIC_ADDRESS ? label : label)}]</p>`;
  }
  const src = svgToDataUri(sanitizeSvgMarkup(picture.svg));
  return `<figure class="diagram"><img src="${esc(src)}" alt="${esc(label)}"><figcaption>${esc(label)}</figcaption></figure>`;
}
