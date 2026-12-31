// Opening a file is not an edit. The editor recalculates connected arrows when it starts, which raises their version, and that
// alone made every opening of a file with arrows save it again, with a new revision.
import { sceneFingerprint } from "./cloudSaveGuard.js";

const SETTLES_WITHIN_MS = 5000;
const isLinear = (element) => element?.type === "arrow" || element?.type === "line";
const apartFromArrows = (elements) => sceneFingerprint((elements || []).filter((element) => !isLinear(element)));
const arrowIds = (elements) => (elements || []).filter((element) => isLinear(element) && !element.isDeleted).map((element) => element.id).sort().join();

let lastInputAt = 0;
if (typeof window !== "undefined" && window.addEventListener) {
  const note = () => { lastInputAt = Date.now(); };
  for (const type of ["pointerdown", "keydown", "drop", "paste", "beforeinput"]) window.addEventListener(type, note, { capture: true, passive: true });
}
export const lastInput = () => lastInputAt;

/** What was just put on screen, to compare the editor's own corrections with. */
export const openedScene = (elements, at = Date.now()) => ({ at, rest: apartFromArrows(elements), arrows: arrowIds(elements) });

/** True when `elements` differs from the opened scene only by arrows the editor recalculated, before the person did anything. */
export function isOnlySettling(opened, elements, { now = Date.now(), inputAt = lastInputAt } = {}) {
  return Boolean(opened) && now - opened.at <= SETTLES_WITHIN_MS && inputAt < opened.at
    && arrowIds(elements) === opened.arrows && apartFromArrows(elements) === opened.rest;
}
