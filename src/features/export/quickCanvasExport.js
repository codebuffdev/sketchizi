import { slugifyTitle } from "../workspace/diagramSize.js";

/** Direct PNG / SVG export of the active scene for the tab's Download menu (Export Studio has the full options). */
export async function downloadSceneImage({ api, format, name }) {
  if (!api) return false;
  const { exportToBlob, exportToSvg } = await import("@excalidraw/excalidraw");
  const elements = api.getSceneElements();
  const appState = { ...api.getAppState(), exportBackground: true };
  const files = api.getFiles?.() || {};
  let blob;
  let extension;
  if (format === "svg") {
    const svg = await exportToSvg({ elements, appState, files });
    blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    extension = "svg";
  } else {
    blob = await exportToBlob({ elements, appState, files, mimeType: "image/png" });
    extension = "png";
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${slugifyTitle(name)}.${extension}`;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}
