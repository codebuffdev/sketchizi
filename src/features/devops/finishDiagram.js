// From the skeleton of a generated diagram to what the canvas takes: its elements and pictures.
import { restoreElements } from "@excalidraw/excalidraw";
import { convertToExcalidrawElements } from "../canvas/convertElements.js";
import { withSvgSize } from "./diagramParts.js";

const svgDataUrl = (svg) => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
/** The pictures of a diagram, kept inside the drawing: `[{ fileId, src }]` to files. One that does not load is null. */
export const loadDiagramPictures = (icons) => Promise.all(icons.map(async ({ fileId, src }) => {
  try {
    const dataURL = src.startsWith("data:") ? src : svgDataUrl(await fetch(src, { cache: "force-cache" }).then((response) => (response.ok ? response.text().then(withSvgSize) : Promise.reject(new Error(String(response.status))))));
    return { id: fileId, dataURL, mimeType: "image/svg+xml", created: Date.now(), lastRetrieved: Date.now() };
  } catch { return null; }
}));
/** Elements from a studio's skeleton. The conversion gives every arrow its defaults, so their corners are put back. */
export const finishStudioElements = (skeleton) => {
  const byId = new Map(skeleton.filter((item) => item.type === "arrow").map((item) => [item.id, item]));
  return restoreElements(convertToExcalidrawElements(skeleton, { regenerateIds: false }), null, { deleteInvisibleElements: true })
    .map((element) => (byId.has(element.id) ? { ...element, ...arrowFinish(byId.get(element.id)) } : element));
};
const arrowFinish = ({ x, y, points, width, height, customData, roundness }) => ({ x, y, points, width, height, customData,
  ...(roundness ? { roundness, elbowed: false } : { elbowed: true, fixedSegments: null, startIsSpecial: null, endIsSpecial: null }) }); // a round one stays a curve
