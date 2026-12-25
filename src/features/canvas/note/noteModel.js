import { contentFileId } from "../../workspace/binaryFileCache.js";

export const NOTE_DATA_KEY = "sketchiziNote";
export const EDIT_NOTE_EVENT = "sketchizi:edit-note";
/** An element is the paper and a margin around it, for the clip above and the shadow below. */
export const NOTE_SIZE = Object.freeze({ width: 316, height: 326 });
export const NOTE_MARGIN = Object.freeze({ x: 8, y: 13 });
export const NOTE_MIN = Object.freeze({ width: 176, height: 166 });
const NOTE_MAX = 2000;

export const NOTE_COLORS = Object.freeze([["#f1f3cd", "Yellow"], ["#fbdde6", "Pink"], ["#dbf1dc", "Green"], ["#d9e9fa", "Blue"], ["#fce4c8", "Orange"], ["#e6ddf8", "Purple"]]);
const EARLIER_COLORS = ["#ffdf6b", "#fcc2d7", "#b2f2bb", "#a5d8ff", "#ffd8a8", "#d0bfff"];

/** A paper colour: any #rrggbb; the stronger colours of the notes before these become their paper version. */
export function paperColor(color) {
  const value = String(color || "").toLowerCase();
  const earlier = EARLIER_COLORS.indexOf(value);
  return earlier >= 0 ? NOTE_COLORS[earlier][0] : /^#[0-9a-f]{6}$/.test(value) ? value : NOTE_COLORS[0][0];
}

export const monthLabel = (date = new Date()) => date.toLocaleDateString("en-US", { month: "short", year: "numeric" });

const line = (value, max) => String(value ?? "").replace(/\s*[\r\n\t]+\s*/g, " ").slice(0, max);
const side = (value, name) => Math.round(Math.min(NOTE_MAX, Math.max(NOTE_MIN[name], Number(value) || NOTE_SIZE[name])));

export const normalizeNote = (data = {}) => ({
  v: 1,
  title: line(data.title, 200),
  tag: line(data.tag, 40).trim().replace(/^(?=[^#])/, "#"),
  date: line(data.date, 40).trim(),
  text: String(data.text ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "  ").slice(0, 5000),
  color: paperColor(data.color),
  width: side(data.width, "width"),
  height: side(data.height, "height"), // at least this; a long text makes the paper longer
});

export const isPaperNote = (element) => Boolean(element && element.type === "image" && !element.isDeleted && element.customData?.[NOTE_DATA_KEY]);
export const readNote = (element) => (isPaperNote(element) ? normalizeNote(element.customData[NOTE_DATA_KEY]) : null);
export const noteFileId = (data) => { const { title, tag, date, text, color, width, height } = normalizeNote(data); return contentFileId("note", JSON.stringify([title, tag, date, text, color, width, height])); };
export const noteToText = (data) => { const note = normalizeNote(data); return [note.title.trim(), note.tag, note.text.trim()].filter(Boolean).join("\n"); };

/** The box of the paper itself, which is what arrows touch. Any other element: its own box. */
export function outlineOf(element) {
  if (!isPaperNote(element)) return element;
  const scale = element.width / element.customData[NOTE_DATA_KEY].width || 1, x = NOTE_MARGIN.x * scale, y = NOTE_MARGIN.y * scale;
  return { x: element.x + x, y: element.y + y, width: element.width - x * 2, height: element.height - y * 2 };
}

/** Scene point -> point on the note (its own size, unrotated), or null when it is outside. */
export function pointOnNote(element, { x, y }) {
  const cx = element.x + element.width / 2, cy = element.y + element.height / 2, angle = -(element.angle || 0);
  const px = (x - cx) * Math.cos(angle) - (y - cy) * Math.sin(angle) + element.width / 2;
  const py = (x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle) + element.height / 2;
  return px >= 0 && py >= 0 && px <= element.width && py <= element.height ? { x: px, y: py } : null;
}
export const hitTestNote = (elements, point) => (elements || []).findLast((element) => isPaperNote(element) && pointOnNote(element, point)) || null;

const ITEM = /^(\s*)(•|☐|☑|\d+\.) ?/;
export const itemMarker = (paragraph) => paragraph.match(ITEM);

/** Tick or untick the checkbox that starts paragraph `index`. */
export const toggleCheck = (text, index) => text.split("\n").map((paragraph, i) => (i === index ? paragraph.replace(/☐|☑/, (mark) => (mark === "☐" ? "☑" : "☐")) : paragraph)).join("\n");

/** Without the empty list items and lines that typing leaves at the end. */
export const withoutEmptyEnd = (text) => text.replace(/(?:(?:^|\n)\s*(?:(?:[•☐☑]|\d+\.)\s*)?)+$/, "");

/**
 * What a key does to the lists of a note, as { start, end, text }, or null for the key's ordinary work: "- " starts a
 * list and "[] " a checklist, Enter goes on with the next item or ends the list, Backspace takes the marker away.
 */
export function noteKeyEdit(value, caret, key) {
  const start = value.lastIndexOf("\n", caret - 1) + 1, before = value.slice(start, caret);
  if (key === " ") {
    const typed = before.match(/^(\s*)(?:• )?([-*]|\[ ?\])$/);
    return typed ? { start, end: caret, text: `${typed[1]}${typed[2].startsWith("[") ? "☐" : "•"} ` } : null;
  }
  const item = itemMarker(before);
  if (!item) return null;
  const empty = before.length === item[0].length;
  if (key === "Backspace") return empty ? { start, end: caret, text: "" } : null;
  if (key !== "Enter") return null;
  if (empty && !/^[^\n]/.test(value.slice(caret))) return { start, end: caret, text: "" };
  const number = parseInt(item[2], 10);
  return { start: caret, end: caret, text: `\n${item[1]}${number ? `${number + 1}.` : item[2] === "•" ? "•" : "☐"} ` };
}
