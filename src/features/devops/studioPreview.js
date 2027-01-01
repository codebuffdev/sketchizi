import "../canvas/arrowLabel.js";
import { exportToSvg, getCommonBounds } from "@excalidraw/excalidraw";
import { finishStudioElements, loadDiagramPictures } from "./finishDiagram.js";
import { loadStudioScenes } from "./studioScenes.js";

const EDGE = 16;

/**
 * The picture of a diagram as it will be on the canvas: `{ svg, width, height, cards }`. `build(scenes)` gives the scene;
 * `cards` are the places of its cards, `{ id, x, y, width, height }`, by the id of what they stand for.
 */
export async function drawStudioPreview(build, { dark }) {
  const scenes = await loadStudioScenes();
  const { skeleton, ties, icons = [], files: own = [], cardIds } = build(scenes);
  const files = [...own, ...(await loadDiagramPictures(icons)).filter(Boolean)];
  const loaded = new Set(files.map((file) => file.id));
  const elements = scenes.attachArrows(finishStudioElements(skeleton.filter((element) => !element.fileId || loaded.has(element.fileId))), ties);
  const [left, top, right, bottom] = getCommonBounds(elements);
  const svg = await exportToSvg({
    elements, files: Object.fromEntries(files.map((file) => [file.id, file])), exportPadding: EDGE, skipInliningFonts: true,
    appState: { exportBackground: false, exportWithDarkMode: dark, viewBackgroundColor: "#ffffff" },
  });
  const byId = new Map(elements.map((element) => [element.id, element]));
  const cards = [...cardIds].filter(([, id]) => byId.has(id)).map(([id, elementId]) => {
    const { x, y, width, height } = byId.get(elementId);
    return { id, x: x - left + EDGE, y: y - top + EDGE, width, height };
  });
  return { svg, cards: cards.sort((a, b) => a.y - b.y || a.x - b.x), width: right - left + EDGE * 2, height: bottom - top + EDGE * 2 };
}
