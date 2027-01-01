import React, { useCallback, useEffect, useRef, useState } from "react";
import CanvasMapRadar from "./CanvasMapRadar.jsx";
import { fitToContent } from "../../features/canvas/mapRadar.js";
import useMapAutoPeek from "../../features/canvas/useMapAutoPeek.js";

// How long the pointer may be outside both the button and the popover before
// a hover-opened popover closes. Long enough to cross the gap without flicker.
export const MAP_LEAVE_GRACE_MS = 200;

function isTypingTarget(target) {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || Boolean(target?.isContentEditable);
}

/**
 * Bottom-right icon-only Globe button and its floating Canvas Overview radar.
 *
 *  - Hover opens the radar; leaving both the pill and the radar closes it
 *    after MAP_LEAVE_GRACE_MS unless it is pinned.
 *  - Click (or the M key, wired by the app to `pinned`) pins it open.
 *  - Esc, or the "Esc ×" badge, closes it from either state and unpins it.
 *  - Scrolling, panning or zooming the canvas auto-opens it ("peek") so the
 *    user never loses their place; it tucks away once the camera is still.
 *  - `corner` (computers): no button and nothing by itself. "Map" in the view bar, or M, keeps it in the corner.
 */
export default function MapDock({
  apiRef,
  api,
  pinned,
  onTogglePinned,
  onClose,
  isDarkTheme = true,
  onViewportChange,
  corner = false,
}) {
  const [hovering, setHovering] = useState(false);
  const wrapRef = useRef(null);
  const leaveTimerRef = useRef(0);
  const draggingRef = useRef(false);
  const { peeking, dismiss: dismissPeek } = useMapAutoPeek({ apiRef, enabled: !corner });
  const open = corner ? pinned : pinned || hovering || peeking;
  // Esc / "1" belong to the map only when the user engaged it (hover or pin),
  // never while it is merely peeking during a scroll.
  const engaged = pinned || hovering;

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimerRef.current) window.clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = 0;
  }, []);

  const scheduleLeave = useCallback(() => {
    clearLeaveTimer();
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = 0;
      // A drag keeps the radar open even if the pointer strays outside it.
      if (!draggingRef.current) setHovering(false);
    }, MAP_LEAVE_GRACE_MS);
  }, [clearLeaveTimer]);

  useEffect(() => clearLeaveTimer, [clearLeaveTimer]);

  // Touch has no hover; a tap on the pill pins instead.
  const handlePointerEnter = (event) => {
    if (event.pointerType === "touch") return;
    clearLeaveTimer();
    dismissPeek();
    setHovering(true);
  };
  const handlePointerLeave = (event) => {
    if (event.pointerType === "touch") return;
    scheduleLeave();
  };

  const handleDragChange = useCallback((active) => {
    draggingRef.current = active;
    if (!active && !wrapRef.current?.matches(":hover")) scheduleLeave();
  }, [scheduleLeave]);

  const close = useCallback(() => {
    clearLeaveTimer();
    draggingRef.current = false;
    setHovering(false);
    dismissPeek();
    onClose?.();
  }, [clearLeaveTimer, dismissPeek, onClose]);

  const fit = useCallback(() => {
    if (fitToContent(apiRef.current)) onViewportChange?.();
  }, [apiRef, onViewportChange]);

  useEffect(() => {
    if (!engaged) return undefined;
    // Window + capture runs before the document-level layered Escape handler
    // and Excalidraw's own key handling.
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        // Pinned but not hovered: the app's layered Escape handler owns this
        // so open modals still close before the map does.
        if (!hovering) return;
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === "1" && !event.shiftKey && !isTypingTarget(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        fit();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [engaged, hovering, close, fit]);

  return (
    <div
      ref={wrapRef}
      className={`sk-map-wrap${corner ? " is-corner" : ""}${open ? " is-open" : ""}${peeking && !engaged ? " is-peeking" : ""}`}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {!corner && <button
        type="button"
        className={`sk-map-pill${pinned ? " is-pinned" : ""}${open ? " is-open" : ""}`}
        onClick={onTogglePinned}
        aria-pressed={pinned}
        aria-expanded={open}
        aria-controls="sk-map-popover"
        aria-keyshortcuts="M"
        title="Canvas Overview"
        aria-label="Canvas Overview"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7zM9 4v13M15 7v13" />
        </svg>
      </button>}
      {open && (
        <div
          id="sk-map-popover"
          className="sk-map-popover"
          role="region"
          aria-label="Canvas Overview"
          data-pinned={pinned ? "true" : "false"}
        >
          <CanvasMapRadar
            apiRef={apiRef}
            api={api}
            isDarkTheme={isDarkTheme}
            onClose={close}
            onFit={fit}
            onDragChange={handleDragChange}
            onViewportChange={onViewportChange}
          />
        </div>
      )}
    </div>
  );
}
