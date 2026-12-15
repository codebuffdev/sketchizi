// Turning a saved diagram picture back into something editable.
//
// Every picture an embed saves is exported with Excalidraw's "embed scene" option, which stores the full scene
// (shapes, text, images) inside the SVG itself. `sceneFromEmbedSvg` reads it back, so a diagram whose source canvas
// was deleted can still be opened as a normal, editable canvas. Pictures saved before this existed carry no scene;
// those open as a single image on a new canvas, so nothing is lost and it can still be traced over or exported.
//
// The string helpers are pure (run in Node tests); only `sceneFromEmbedSvg` needs the browser and Excalidraw.

const OPEN_TAG_RE = /^\s*(?:<\?xml[^>]*\?>\s*)?<svg\b[^>]*>/i;

/** Width and height of the drawing, from its viewBox (or width/height). Falls back to 800x600. */
export function svgSize(svg) {
  const tag = String(svg).match(OPEN_TAG_RE)?.[0] || "";
  const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  if (vb && Number(vb[1]) > 0 && Number(vb[2]) > 0) return { width: Number(vb[1]), height: Number(vb[2]) };
  const w = tag.match(/\swidth\s*=\s*["']([\d.]+)/i);
  const h = tag.match(/\sheight\s*=\s*["']([\d.]+)/i);
  return w && h && Number(w[1]) > 0 && Number(h[1]) > 0 ? { width: Number(w[1]), height: Number(h[1]) } : { width: 800, height: 600 };
}

/** The stored picture has its size stripped so it fits the page; give it an intrinsic size again for an <img>. */
export function svgForViewing(svg) {
  const { width, height } = svgSize(svg);
  return String(svg).replace(OPEN_TAG_RE, (tag) => {
    const cleaned = tag
      .replace(/\s(?:width|height|style)\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .replace(/<svg\b/i, "<svg");
    const withNs = /xmlns\s*=/.test(cleaned) ? cleaned : cleaned.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    return withNs.replace(/>$/, ` width="${width}" height="${height}">`);
  });
}

export const svgToDataUri = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgForViewing(svg))}`;

/** One image element holding the picture, for pictures that carry no editable scene. Pure given id/now. */
export function imageScene(svg, { id = "embed-image", now = Date.now(), background = "#ffffff" } = {}) {
  const { width, height } = svgSize(svg);
  const fileId = `${id}-file`;
  const utf8 = new TextEncoder().encode(svgForViewing(svg));
  let bin = "";
  for (let i = 0; i < utf8.length; i += 0x8000) bin += String.fromCharCode(...utf8.subarray(i, i + 0x8000));
  return {
    editable: false,
    elements: [{
      id, type: "image", x: 0, y: 0, width, height, angle: 0, strokeColor: "transparent", backgroundColor: "transparent",
      fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null,
      roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: now,
      link: null, locked: false, status: "saved", fileId, scale: [1, 1], crop: null,
    }],
    appState: { viewBackgroundColor: background },
    files: { [fileId]: { id: fileId, mimeType: "image/svg+xml", dataURL: `data:image/svg+xml;base64,${btoa(bin)}`, created: now } },
  };
}

/** `{ elements, appState, files, editable }`: the real scene when the picture carries one, otherwise a single image. */
export async function sceneFromEmbedSvg(svg) {
  try {
    const { loadFromBlob } = await import("@excalidraw/excalidraw");
    const data = await loadFromBlob(new Blob([svg], { type: "image/svg+xml" }), null, null);
    const elements = (data?.elements ?? []).filter((e) => e && !e.isDeleted);
    if (elements.length) return { editable: true, elements: data.elements, appState: data.appState ?? {}, files: data.files ?? {} };
  } catch { /* no embedded scene: fall through to the image form */ }
  return imageScene(svg);
}
