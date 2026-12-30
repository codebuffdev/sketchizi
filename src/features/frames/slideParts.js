// Showing a slide step by step: which parts it has, in which order. No Excalidraw import, so it runs in node tests.

import { isOutlineShape, readConnectorBindings } from "../canvas/connectorBinding.js";

/** On the frame's customData: the slide is shown one part at a time. */
export const SLIDE_STEPS_KEY = "slideSteps";
export const hasSlideSteps = (frame) => Boolean(frame?.customData?.[SLIDE_STEPS_KEY]);

const isConnector = (element) => element.type === "arrow" || (element.type === "line" && !isOutlineShape(element));

/**
 * The parts of a slide as arrays of element ids, in the order they were drawn. A group is one part, a text belongs to its
 * shape, strokes drawn one after another (handwriting) go together, and an arrow comes with the later of its two ends.
 */
export function slideParts(elements) {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const parts = new Map(); // key -> ids
  const partOf = new Map(); // element id -> key
  const put = (key, id) => { if (!parts.has(key)) parts.set(key, []); parts.get(key).push(id); partOf.set(id, key); };
  let strokes = 0;
  let last = null;
  const texts = [];
  const connectors = [];
  for (const element of elements) {
    const group = element.groupIds?.at(-1);
    if (group) put(`group:${group}`, element.id);
    else if (element.containerId && byId.has(element.containerId)) { texts.push(element); continue; }
    else if (element.type === "freedraw") {
      if (last?.type !== "freedraw" || last.groupIds?.length) strokes += 1;
      put(`strokes:${strokes}`, element.id);
    } else {
      put(element.id, element.id);
      if (isConnector(element)) connectors.push(element);
    }
    last = element;
  }
  const order = [...parts.keys()];
  const alone = new Set(connectors.map(({ id }) => id));
  for (const connector of connectors) {
    const ends = Object.values(readConnectorBindings(connector)).map((binding) => binding?.elementId)
      .map((id) => partOf.get(id) || partOf.get(byId.get(id)?.containerId))
      .filter((key) => key && !alone.has(key));
    if (!ends.length) continue;
    const host = order[Math.max(...ends.map((key) => order.indexOf(key)))];
    parts.delete(connector.id);
    put(host, connector.id);
  }
  for (const text of texts) put(partOf.get(text.containerId), text.id);
  return [...parts.values()];
}
