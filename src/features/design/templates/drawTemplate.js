// Draws a template with real canvas shapes: for the canvas, and for its picture in the list.
import "../../canvas/arrowLabel.js";
import { exportToCanvas, restoreElements } from "@excalidraw/excalidraw";
import { attachArrows } from "../../devops/diagramParts.js";
import { finishStudioElements, loadDiagramPictures } from "../../devops/finishDiagram.js";
import { loadNoteFonts, paintedNote } from "../../canvas/note/noteScene.js";
import { cloneTemplateElements, listPersonalTemplates } from "./personalTemplateStore.js";
import { templateDrawing } from "./templateDrawings.js";

/** `{ elements, files, missing }` with ids of their own, or null for an unknown template. `missing` counts the icons that did not load. */
export async function drawTemplate(id) {
  const own = listPersonalTemplates().find((template) => template.id === id);
  if (own) return { elements: restoreElements(cloneTemplateElements(own), null), files: [], missing: 0 };
  // Texts are measured, so their fonts come first.
  await Promise.all([document.fonts.load('16px "Kalam"', "Kalam").catch(() => {}), loadNoteFonts()]);
  const drawing = templateDrawing(id);
  if (!drawing) return null;
  const notes = drawing.notes.map(paintedNote);
  const files = [...drawing.files, ...notes.map((note) => note.file), ...(await loadDiagramPictures(drawing.icons)).filter(Boolean)];
  const loaded = new Set(files.map((file) => file.id));
  const skeleton = [...drawing.skeleton, ...notes.map((note) => note.element)];
  return {
    elements: attachArrows(finishStudioElements(skeleton.filter((element) => !element.fileId || loaded.has(element.fileId))), drawing.ties),
    files, missing: drawing.icons.filter((icon) => !loaded.has(icon.fileId)).length,
  };
}

const previews = new Map();
let last = Promise.resolve();
/**
 * The address of a picture of the template, or "" when it cannot be drawn. `room` is how many pixels of the screen it gets: drawn
 * larger and then made smaller by the browser, thin lines disappear. One is drawn at a time, so that the page stays quick.
 */
export function templatePreview({ id, updatedAt = "" }, dark, room) {
  const key = `${id}:${updatedAt}:${dark}:${room.width}x${room.height}`;
  if (!previews.has(key)) {
    last = last.then(async () => {
      const drawn = await drawTemplate(id);
      if (!drawn?.elements.length) return "";
      const canvas = await exportToCanvas({
        elements: drawn.elements, files: Object.fromEntries(drawn.files.map((file) => [file.id, file])), exportPadding: 12,
        appState: { exportBackground: false, exportWithDarkMode: dark, viewBackgroundColor: "#ffffff" },
        getDimensions: (width, height) => {
          const scale = Math.min(2, room.width / width, room.height / height);
          return { width: width * scale, height: height * scale, scale };
        },
      });
      const blob = await new Promise((resolve) => { canvas.toBlob(resolve, "image/png"); });
      return blob ? URL.createObjectURL(blob) : "";
    }).catch(() => "");
    previews.set(key, last);
    last.then((url) => { if (!url) previews.delete(key); }); // so that it is tried again the next time
  }
  return previews.get(key);
}
