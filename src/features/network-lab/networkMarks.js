// Areas ("Office") and notes beside the machines: `lab.marks`, `[{ id, kind: "area" | "note", x, y, text, width, height }]`; only areas have a size of their own.
import { H, W } from "./networkGeometry.js";
import { deviceById, newId, pasteDevices, removeDevices } from "./networkModel.js";

export const MAX_MARKS = 200;
export const AREA_LEAST = { width: 80, height: 60 };
export const NOTE = { wide: 220, line: 18, pad: 10 };
const LONGEST = { area: 60, note: 600 };

export const marksOf = (lab) => lab.marks || [];
export const markById = (lab, id) => marksOf(lab).find((mark) => mark.id === id) || null;
export const hasItem = (lab, id) => Boolean(deviceById(lab, id) || markById(lab, id));
export const isEmptyLab = (lab) => !lab.devices.length && !marksOf(lab).length;
export const cleanText = (kind, text) => (kind === "area" ? String(text ?? "").replace(/\s+/g, " ") : String(text ?? "").replace(/\r/g, "")).trim().slice(0, LONGEST[kind]);

/** The lines of a note as they are drawn. `measure(text)` gives a width; without a browser it is an estimate. */
export function noteLines(text, measure = (part) => part.length * 6.6) {
  const lines = [];
  for (const row of String(text).split("\n")) {
    let line = "";
    for (const word of row.split(" ")) {
      let rest = word;
      const longer = line ? `${line} ${rest}` : rest;
      if (measure(longer) <= NOTE.wide) { line = longer; continue; }
      if (line) lines.push(line);
      // A word wider than the note, such as a link, is cut.
      while (measure(rest) > NOTE.wide && rest.length > 1) { let end = rest.length - 1; while (end > 1 && measure(rest.slice(0, end)) > NOTE.wide) end -= 1; lines.push(rest.slice(0, end)); rest = rest.slice(end); }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}
/** `{ x, y, width, height }` of a machine, an area or a note (a note's is an estimate). */
export function boxOf(item, measure) {
  if (item.kind === "area") return { x: item.x, y: item.y, width: item.width, height: item.height };
  if (item.kind !== "note") return { x: item.x, y: item.y, width: W, height: H };
  const lines = noteLines(item.text, measure), wide = measure || ((part) => part.length * 6.6);
  return { x: item.x, y: item.y, width: Math.ceil(Math.max(20, ...lines.map((line) => wide(line)))) + NOTE.pad * 2, height: lines.length * NOTE.line + 14 };
}
/** Around everything there is, or null. */
export function boundsOf(items, measure) {
  if (!items.length) return null;
  const boxes = items.map((item) => boxOf(item, measure)), x = Math.min(...boxes.map((box) => box.x)), y = Math.min(...boxes.map((box) => box.y));
  return { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y };
}
export const allItems = (lab) => [...lab.devices, ...marksOf(lab)];

/** An area around these machines, with room for its name. */
export function areaAround(items) {
  const box = boundsOf(items);
  return { x: box.x - 24, y: box.y - 42, width: box.width + 48, height: box.height + 66 };
}
const holds = (area, box) => box.x + box.width / 2 > area.x && box.x + box.width / 2 < area.x + area.width && box.y + box.height / 2 > area.y && box.y + box.height / 2 < area.y + area.height;
const wholly = (area, box) => box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height;
/** What moves along with an area: what stands in it, and the smaller areas in it. */
export const insideOf = (lab, area) => allItems(lab).filter((item) => item.id !== area.id && (item.kind === "area" ? wholly : holds)(area, boxOf(item))).map((item) => item.id);
export const withInside = (lab, ids) => [...new Set(ids.flatMap((id) => { const mark = markById(lab, id); return mark?.kind === "area" ? [id, ...insideOf(lab, mark)] : [id]; }))];

export const newMark = (kind, at) => ({ id: newId(kind), kind, text: "", ...at });
export const addMark = (lab, mark) => ({ ...lab, marks: [...marksOf(lab), mark] });
/** `changes`: `{ id: fields }`, for machines, areas and notes. */
export function patchItems(lab, changes) {
  const patch = (item) => (changes[item.id] ? { ...item, ...changes[item.id] } : item);
  return { ...lab, devices: lab.devices.map(patch), ...(lab.marks ? { marks: lab.marks.map(patch) } : {}) };
}
/** Removing an area leaves what stands in it. */
export const removeItems = (lab, ids) => { const next = removeDevices(lab, ids); return lab.marks ? { ...next, marks: lab.marks.filter((mark) => !ids.includes(mark.id)) } : next; };
export function pasteItems(lab, from, ids, shift) {
  const machines = pasteDevices(lab, from, ids.filter((id) => deviceById(from, id)), shift);
  const marks = marksOf(from).filter((mark) => ids.includes(mark.id)).map((mark) => ({ ...mark, id: newId(mark.kind), x: mark.x + shift.x, y: mark.y + shift.y }));
  return { lab: marks.length ? { ...machines.lab, marks: [...marksOf(machines.lab), ...marks] } : machines.lab, ids: [...machines.ids, ...marks.map((mark) => mark.id)] };
}
