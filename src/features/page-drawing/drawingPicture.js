import { exportSceneToSvg } from "../export/sceneExport.js";
import { elementsOnSpot } from "./drawingSpots.js";

/** The picture of one drawing, or null when nothing is drawn. On the page it has no background of its own. */
export async function drawingSvg({ elements, files }, spot, { dark = false, background = false } = {}) {
  const own = elementsOnSpot(elements, spot);
  if (!own.length) return null;
  return exportSceneToSvg({
    elements: own, files: files || {}, exportPadding: 12,
    appState: { exportBackground: background, exportEmbedScene: false, viewBackgroundColor: "#ffffff", exportWithDarkMode: dark },
  });
}

/** Changes when the drawing does. */
export const drawingVersion = (own) => own.map((element) => `${element.id}:${element.version}:${element.versionNonce}`).join();
