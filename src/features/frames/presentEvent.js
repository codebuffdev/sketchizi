import { useSyncExternalStore } from "react";

/** Asks the open canvas or storyboard to start presenting its frames. */
export const PRESENT_EVENT = "sketchizi:present-frames";
/** Asks it to show its slides, to look through them or change their order. */
export const SLIDES_EVENT = "sketchizi:show-slides";
export const startPresenting = () => window.dispatchEvent(new Event(PRESENT_EVENT));
export const showSlides = () => window.dispatchEvent(new Event(SLIDES_EVENT));

// Whether the open tab has frames: its tab then carries the play button.
let presentable = false;
const listeners = new Set();
export function setPresentable(value) {
  if (presentable === value) return;
  presentable = value;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const useCanPresent = () => useSyncExternalStore(subscribe, () => presentable);
