/**
 * A sticky note on the canvas is an `image` element painted from the words kept in its customData, like a table: it
 * moves, syncs, saves and exports like any image, keeps its paper colour in the dark theme, and is edited in place.
 */
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { putCachedFiles } from "../../workspace/binaryFileCache.js";
import { pickRenderScale } from "../codeBlock/codeBlockRenderer.js";
import { insertElements } from "../presetShapeInsertion.js";
import { EDIT_NOTE_EVENT, NOTE_DATA_KEY, NOTE_SIZE, isPaperNote, monthLabel, normalizeNote, noteFileId, readNote } from "./noteModel.js";
import { NOTE_FONTS, drawPaper, drawWords, layoutNote } from "./noteLayout.js";

const bump = (element) => ({ version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() });

/** The fonts of a note must be there before it is measured. */
export const loadNoteFonts = () => Promise.all(Object.values(NOTE_FONTS).map((font) => document.fonts.load(font))).catch(() => {});

/** Paint a note: what the element gets, and its picture. Hand the picture to `addFiles` after the scene has the element: only then is it loaded at once. */
function prepareNote(rawData) {
  const data = normalizeNote(rawData);
  const layout = layoutNote(data);
  const scale = pickRenderScale(layout.width, layout.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.ceil(layout.width * scale), height: Math.ceil(layout.height * scale) });
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  drawPaper(ctx, data, layout, scale);
  drawWords(ctx, data, layout);
  const fileId = noteFileId(data);
  // PNG: Excalidraw inverts SVG images in its dark theme.
  const file = { id: fileId, dataURL: canvas.toDataURL("image/png"), mimeType: "image/png", created: Date.now(), lastRetrieved: Date.now() };
  putCachedFiles({ [fileId]: file }).catch(() => {});
  // `backgroundColor` is where the options of the dock look for the colour; an image does not paint it.
  return { file, look: { fileId, status: "saved", crop: null, width: layout.width, height: layout.height, backgroundColor: data.color, customData: { isNote: true, [NOTE_DATA_KEY]: data } } };
}

/** A finished note for a drawing that is made in one go: its element (still without the usual defaults) and its picture. */
export function paintedNote({ x, y, data }) {
  const { file, look } = prepareNote(data);
  return { file, element: { type: "image", x, y, scale: [1, 1], roughness: 0, ...look } };
}

export const editNote = (id, field) => window.dispatchEvent(new CustomEvent(EDIT_NOTE_EVENT, { detail: { id, field } }));

/** Add a blank note with its top-left corner at (x, y), open for typing unless the tool stays armed for more. */
export function insertNote(api, { x, y, width = NOTE_SIZE.width, height = NOTE_SIZE.height, color }, { start = { x, y }, keepTool = false } = {}) {
  const { file, look } = prepareNote({ width, height, color, date: monthLabel() });
  const [note] = insertElements(api, [{ type: "image", x, y, ...look }], { start, keepTool });
  api.addFiles([file]);
  if (note && !keepTool) editNote(note.id);
  return note || null;
}

/** Change notes in one undo step. `change(data, element)` returns what differs, or null to leave that note alone. */
export function changeNotes(api, ids, change, { capture = CaptureUpdateAction.IMMEDIATELY } = {}) {
  const wanted = new Set(ids);
  const files = [];
  const elements = api.getSceneElementsIncludingDeleted().map((element) => {
    const patch = wanted.has(element.id) && isPaperNote(element) ? change(readNote(element), element) : null;
    if (!patch) return element;
    const { file, look } = prepareNote({ ...readNote(element), ...patch });
    files.push(file);
    return { ...element, ...look, customData: { ...element.customData, ...look.customData }, ...bump(element) };
  });
  if (!files.length) return;
  api.updateScene({ elements, captureUpdate: capture });
  api.addFiles(files);
}

/** Keep words that are still being typed with the drawing, unpainted: closing the page then loses nothing. */
export function saveNoteDraft(api, id, data) {
  api.updateScene({
    elements: api.getSceneElementsIncludingDeleted().map((element) => (element.id === id && isPaperNote(element) ? { ...element, customData: { ...element.customData, [NOTE_DATA_KEY]: normalizeNote(data) }, ...bump(element) } : element)),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/** Paint the notes whose picture is not of their words: the page was closed while one was being typed. */
export async function repaintDrafts(api) {
  const isStale = (element) => isPaperNote(element) && element.fileId !== noteFileId(readNote(element));
  if (!api.getSceneElements().some(isStale)) return;
  await loadNoteFonts();
  changeNotes(api, api.getSceneElements().filter(isStale).map(({ id }) => id), () => ({}), { capture: CaptureUpdateAction.NEVER });
}
