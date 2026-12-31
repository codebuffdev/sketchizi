import { useEffect, useRef } from "react";

const VIEWING = /^(Arrow|Page|Home|End|Escape|Tab|Shift|Control|Alt|Meta|F\d)/;

/**
 * Ties the editor of a page to a shared room (see pageLink.js). `live` is null outside a session. `onRoomChange` gets a
 * function that makes the new content out of the one on screen. Someone who may only look can still move, select and copy.
 */
export function usePageLink(live, rootRef, onRoomChange) {
  const handler = useRef(onRoomChange);
  handler.current = onRoomChange;
  const locked = Boolean(live?.locked), subscribe = live?.subscribe;
  useEffect(() => {
    let starting = true; // React is still at work then, and cannot draw at once
    const stop = subscribe?.((change) => handler.current(change, { atOnce: !starting }));
    starting = false;
    return stop;
  }, [subscribe]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !locked) return undefined;
    const stop = (event) => {
      if (event.target.closest?.("[role='search'], .mdt-find")) return;
      if (event.type === "keydown" && (VIEWING.test(event.key) || ((event.ctrlKey || event.metaKey) && !/^[xvzybiu]$/i.test(event.key)))) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const kinds = ["beforeinput", "paste", "cut", "drop", "keydown", "dblclick"];
    kinds.forEach((kind) => root.addEventListener(kind, stop, true));
    return () => kinds.forEach((kind) => root.removeEventListener(kind, stop, true));
  }, [locked, rootRef]);
  return locked;
}
