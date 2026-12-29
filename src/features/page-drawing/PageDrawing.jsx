import { useEffect, useLayoutEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { showElements } from "../canvas/showElements.js";
import { EXPORT_EVENT } from "../navigation/exportStudioShortcut.js";
import { NOTION_PUBLISH_EVENT } from "../notion/NotionTabButton.jsx";
import { elementsOnSpot, spotCenter } from "./drawingSpots.js";
import "./page-drawing.css";

const isTyping = (target) => target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
const OPEN_POPOVER = "[role='dialog'], [role='menu'], .sk-opt-panel, .sketchizi-tool-sidebar-child-rail, .context-menu, .excalidraw .popover, .templates-screen";
const popoverOpen = () => [...document.querySelectorAll(OPEN_POPOVER)].some((popover) => popover.checkVisibility?.({ visibilityProperty: true }) ?? popover.getClientRects().length > 0); // closed ones stay in the document
const NOTHING_SELECTED = { selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null, editingGroupId: null };

const GAP = 12;
/** Keeps the bar at the top, in the middle. On a phone that is the row of the tabs: aside when they reach that far, one row down when it does not fit. */
function useTopRow(barRef, pageName) {
  useLayoutEffect(() => {
    const bar = barRef.current, root = bar.offsetParent || document.body;
    const tabs = document.querySelector(".canvas-tabs-bar");
    const rightSide = [...document.querySelectorAll(".desktop-app-top-controls, .desktop-app-ai-trigger, .desktop-app-header")];
    const place = () => {
      const frame = root.getBoundingClientRect(), half = bar.offsetWidth / 2;
      const from = (tabs?.getBoundingClientRect().right ?? frame.left) + GAP + half;
      const to = Math.min(frame.right, ...rightSide.map((item) => item.getBoundingClientRect()).filter((box) => box.width).map((box) => box.left)) - GAP - half;
      const above = tabs && tabs.getBoundingClientRect().bottom <= frame.top; // the tabs are in the bar over the page
      const middle = frame.left + frame.width / 2, fits = above || from <= to;
      bar.classList.toggle("is-below", !fits);
      bar.style.left = `${(fits && !above ? Math.min(Math.max(middle, from), to) : middle) - frame.left}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    [root, bar, tabs, ...rightSide].filter(Boolean).forEach((item) => watch.observe(item));
    return () => watch.disconnect();
  }, [barRef, pageName]);
}

/** While a drawing of a page is open: the bar to leave it, and what keeps the page's other drawings out of the way. */
export default function PageDrawing({ apiRef, spot, pageName, onDone }) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const barRef = useRef(null);
  useTopRow(barRef, pageName);
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return undefined;
    const own = () => elementsOnSpot(api.getSceneElements(), spot);
    const quietly = (appState) => api.updateScene({ appState, captureUpdate: CaptureUpdateAction.NEVER });
    api.history?.clear?.(); // undo must not reach into another drawing
    quietly(NOTHING_SELECTED);
    const drawn = own();
    if (drawn.length) { showElements(api, drawn, { animate: false }); api.setActiveTool({ type: "selection" }); }
    else {
      const { width, height } = api.getAppState(), center = spotCenter(spot);
      quietly({ zoom: { value: 1 }, scrollX: width / 2 - center.x, scrollY: height / 2 - center.y });
      api.setActiveTool({ type: "freedraw" });
    }
    document.querySelector(".excalidraw-container, .excalidraw")?.focus?.({ preventScroll: true });

    // "Select all" takes in every drawing of the page: Delete would then empty the others, unseen.
    const stop = api.onChange((elements, appState) => {
      const selected = Object.keys(appState.selectedElementIds || {}).filter((id) => appState.selectedElementIds[id]);
      if (!selected.length) return;
      const mine = elementsOnSpot(elements, spot), ids = new Set(mine.map((element) => element.id)), all = new Set(elements.map((element) => element.id));
      if (!selected.some((id) => all.has(id) && !ids.has(id))) return;
      const groups = new Set(mine.flatMap((element) => element.groupIds || []));
      quietly({
        selectedElementIds: Object.fromEntries(selected.filter((id) => ids.has(id)).map((id) => [id, true])),
        selectedGroupIds: Object.fromEntries(Object.entries(appState.selectedGroupIds || {}).filter(([id]) => groups.has(id))),
      });
    });

    const onKey = (event) => {
      if (event.defaultPrevented || isTyping(event.target) || popoverOpen()) return;
      const consume = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
      if (plain && ((!event.shiftKey && event.code === "KeyF") || (event.shiftKey && event.code === "Digit1"))) { consume(); showElements(api, own()); return; }
      if (plain && !event.shiftKey && event.code === "KeyM") { consume(); return; } // the map would show every drawing
      if (event.key !== "Escape") return;
      // Escape first does what it does on any canvas: drop the tool, the selection, a line being drawn.
      const state = api.getAppState();
      const idle = state.activeTool?.type === "selection" && !Object.values(state.selectedElementIds || {}).some(Boolean)
        && !state.newElement && !state.multiElement && !state.editingTextElement && !state.editingGroupId && !state.selectedLinearElement?.isEditing && !state.openDialog;
      if (idle) { consume(); doneRef.current(); }
    };
    const leave = () => doneRef.current(); // exporting is about the page, so back to it first
    window.addEventListener("keydown", onKey, true);
    window.addEventListener(EXPORT_EVENT, leave);
    window.addEventListener(NOTION_PUBLISH_EVENT, leave);
    return () => {
      stop?.();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener(EXPORT_EVENT, leave);
      window.removeEventListener(NOTION_PUBLISH_EVENT, leave);
      if (apiRef.current !== api) return;
      quietly(NOTHING_SELECTED);
      api.setActiveTool({ type: "selection" });
      api.history?.clear?.(); // Ctrl+Z on the page is about its text
    };
  }, [apiRef, spot]);

  return (
    <div ref={barRef} className="page-drawing-bar" role="toolbar" aria-label="Drawing in this page">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14.5 5.5 4 4L8 20H4v-4z" /><path d="m12.5 7.5 4 4" /></svg>
      <span className="page-drawing-where">Drawing in <b>{pageName || "this page"}</b></span>
      <button type="button" onClick={onDone} title="Back to the page (Esc)">Done</button>
    </div>
  );
}
