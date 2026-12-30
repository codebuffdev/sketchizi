import { ICON_LIBRARY_MARK } from "../../features/icon-library/iconLibraryMark.js";
import React, { memo } from "react";
import { HIGHLIGHTER_DEFAULTS } from "./primaryDockModel.js";
import { STAMP_KINDS, stampSvg } from "../../features/canvas/stamps.js";

/**
 * One distinct 24x24 glyph per dock child (no shared or fallback icons).
 * Stroke is applied by <DockIcon/>: 1.75px, currentColor, round caps/joins.
 */
export const DOCK_ICONS = {
  icons: <path d={ICON_LIBRARY_MARK} />,
  select: <><path d="m5 3 14 11-6 .8-2.6 5.2L5 3Z" /><path d="m12 15 3.5 4" /></>,
  lasso: <><path d="M12 4c5 0 8 2.2 8 5s-3 5-8 5-8-2.2-8-5 3-5 8-5Z" strokeDasharray="2.6 2.2" /><path d="M7 13.2c-.7 2.7-.2 4.8 1.6 5.5 1.5.6 3.2-.6 3.2-2.1 0-1.2-1.5-1.8-2.3-.8-.7.8-.2 2.3 1.4 3.2" /></>,
  hand: <path d="M8 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v6c0 4-2.5 6-6 6h-2c-2 0-3.5-1-4.5-2.5L4 14a1.7 1.7 0 0 1 2.5-2.2L8 13" />,
  rectangle: <rect x="4" y="5.5" width="16" height="13" rx="0" />,
  "rounded-rectangle": <rect x="4" y="5.5" width="16" height="13" rx="4" />,
  ellipse: <circle cx="12" cy="12" r="8" />,
  diamond: <path d="m12 3 9 9-9 9-9-9 9-9Z" />,
  triangle: <path d="M12 4 21 19H3L12 4Z" />,
  hexagon: <path d="M7.5 4.5h9L21 12l-4.5 7.5h-9L3 12l4.5-7.5Z" />,
  cylinder: <><ellipse cx="12" cy="6.5" rx="7" ry="2.5" /><path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" /></>,
  funnel: <path d="M3.5 5h17L14 12.5V19l-4 1.5v-8L3.5 5Z" />,
  cloud: <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.7 4.45 4.45 0 0 0 7 18.5Z" />,
  person: <><circle cx="12" cy="7.5" r="3.8" /><path d="M4.5 20.5c0-4 3.3-6.3 7.5-6.3s7.5 2.3 7.5 6.3Z" /></>,
  queue: <><path d="M17.5 6h-11C5.1 6 4 8.7 4 12s1.1 6 2.5 6h11" /><ellipse cx="17.5" cy="12" rx="2.5" ry="6" /></>,
  document: <path d="M4.5 4.5h15v13.2c-3.8-2.4-6 3-9.2 2.2-2.2-.5-3.4-2.2-5.8-1.4Z" />,
  "speech-bubble": <path d="M6.5 4.5h11a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H12L7.5 20.5v-4h-1a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z" />,
  templates: <><rect x="3.5" y="4" width="17" height="6" rx="1.5" /><rect x="3.5" y="13" width="7" height="7" rx="1.5" /><rect x="13.5" y="13" width="7" height="7" rx="1.5" /></>,
  table: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M3.5 9.8h17M3.5 14.4h17M9.8 9.8V19" /></>,
  comment: <><path d="M12 3.5a8.5 8.5 0 1 1-4.2 15.9L3.5 20.5l1.1-4.2A8.5 8.5 0 0 1 12 3.5Z" /><path d="M8.5 10.3h7M8.5 13.8h4.5" /></>,
  "stamp-check": <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="m8.2 12.4 2.6 2.6 5-5.4" /></>,
  "stamp-cross": <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="m9 9 6 6M15 9l-6 6" /></>,
  "stamp-question": <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M9.8 9.7a2.3 2.3 0 1 1 3.3 2.1c-.8.4-1.1.8-1.1 1.7M12 16.2h.01" /></>,
  "stamp-star": <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z" />,
  "stamp-number": <><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="m10.3 9.6 2.2-1.4v7.6" /></>,
  bucketfill: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z" fill="currentColor" stroke="none" /></>,
  "draw-to-shape": <><path d="M4 18c2-8 5-11 8-8s4 6 8 2" /><path d="M15 5h5v5" /><rect x="4" y="17" width="4" height="4" rx="1" /></>,
  arrow: <><path d="M4 20 19 5" /><path d="M9 5h10v10" /></>,
  "double-arrow": <><path d="m5 19 14-14" /><path d="M5 14v5h5" /><path d="M14 5h5v5" /></>,
  "curved-arrow": <><path d="M4.5 19.5C5 11 9.5 6.5 18 6" /><path d="m14.5 3.5 3.5 2.5-2.5 3.5" /></>,
  "elbow-arrow": <><path d="M4 19V8h15" /><path d="m15.5 4.5 3.5 3.5-3.5 3.5" /></>,
  "dashed-arrow": <><path d="M3 12h3M9 12h3M15 12h3" /><path d="m16.5 7.5 4.5 4.5-4.5 4.5" /></>,
  line: <path d="M4 20 20 4" />,
  "dashed-line": <path d="M4 20l2.6-2.6M9.2 14.8l2.6-2.6M14.2 9.8l2.6-2.6M19 5l1-1" />,
  "dotted-line": <path d="M4.5 19.5h.01M8.5 15.5h.01M12.5 11.5h.01M16.5 7.5h.01M20 4h.01" strokeWidth="2.6" />,
  "smart-line": <><path d="M5 18V9h14" /><circle cx="5" cy="18.5" r="1.6" fill="currentColor" stroke="none" /><circle cx="19" cy="9" r="1.6" fill="currentColor" stroke="none" /></>,
  pin: <><path d="M9 4h6l-1 5 3 3v1.5H7V12l3-3-1-5Z" /><path d="M12 13.5V20" /></>,
  pen: <><path d="M4 20l1.1-4.6L16.3 4.2a2.2 2.2 0 0 1 3.1 0l.4.4a2.2 2.2 0 0 1 0 3.1L8.6 18.9 4 20Z" /><path d="m14 6.5 3.5 3.5" /></>,
  "mouse-pen": <><rect x="11.5" y="3" width="8.5" height="12.5" rx="4.25" /><path d="M15.75 6v2.5" /><path d="M3.5 13.5c-.5 4.5 2 7 5 6.5s3.5-2.5 7.5-1" /></>,
  highlighter: <><path d="m14.5 4.5 5 5L10 19l-5.5 1 1-5.5 9-10Z" /><path d="m9.5 8.5 6 6" /><path d="M3.5 22h9" /></>,
  text: <><path d="M5 7V5h14v2" /><path d="M12 5v14" /><path d="M9 19h6" /></>,
  "sticky-note": <><path d="M5 4h14v10.5L13.5 20H5V4Z" /><path d="M13.5 20v-5.5H19" /></>,
  "code-block": <><path d="m8.5 8-4 4 4 4" /><path d="m15.5 8 4 4-4 4" /><path d="m13.5 5.5-3 13" /></>,
  "markdown-box": <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M6.5 15V9l2.5 3 2.5-3v6" /><path d="M16 9v6m-2-2 2 2 2-2" /></>,
  image: <><rect x="3.5" y="4" width="17" height="16" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m5 17 5-5 3 3 2-2 4 4" /></>,
  frame: <><path d="M8 3v18M16 3v18M3 8h18M3 16h18" /></>,
  eraser: <><path d="m7 16 8-10a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3l-8 9H9l-5-5a2 2 0 0 1 0-3l3-4" /><path d="m11 20 8 0" /></>,
  laser: <><path d="m4 20 8-8" /><circle cx="15.5" cy="8.5" r="2.5" /><path d="M15.5 2.5v1.5M21.5 8.5H20M19.7 4.3l-1 1M11.3 4.3l1 1" /></>,
  more: <><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" /></>,
  "hide-tools": <path d="m6 9 6 6 6-6" />,
  "show-tools": <path d="m6 15 6-6 6 6" />,
  "ai-assist": <><path d="m11 3 1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8L11 3Z" /><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></>,
  layers: <path d="m12 4 8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />,
  embed: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="m9.5 10-2 2 2 2M14.5 10l2 2-2 2" /></>,
  todo: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" /></>,
  library: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><path d="M16.75 13.5v6.5M13.5 16.75H20" /></>,
};

/** Wide samples for the menus of arrows, lines and pens: 44x20, drawn as the tool draws. */
const DOCK_SAMPLES = {
  arrow: <><path d="M2 10h39" /><path d="m35 4.5 6 5.5-6 5.5" /></>,
  "double-arrow": <><path d="M3 10h38" /><path d="m35 4.5 6 5.5-6 5.5M9 4.5 3 10l6 5.5" /></>,
  "curved-arrow": <><path d="M2.5 17C8 7.5 20 5 41 7.5" /><path d="m35.8 2 5.2 5.5-6.6 4.3" /></>,
  "elbow-arrow": <><path d="M2.5 16H20V6.5h21" /><path d="m35.5 1.5 5.5 5-5.5 5" /></>,
  "dashed-arrow": <><path d="M2 10h39" strokeDasharray="5.5 5" /><path d="m35 4.5 6 5.5-6 5.5" /></>,
  line: <path d="M2 10h40" />,
  "dashed-line": <path d="M2 10h40" strokeDasharray="6 5.3" />,
  "dotted-line": <path d="M2.5 10h39" strokeDasharray="0.01 4.87" strokeWidth="2.2" />,
  "smart-line": <><path d="M4 15.5h16v-11h20" /><circle cx="4" cy="15.5" r="2.2" fill="currentColor" stroke="none" /><circle cx="40" cy="4.5" r="2.2" fill="currentColor" stroke="none" /></>,
  pen: <path d="M2.5 15C7 5 11 3 14.5 8.5s6 9 10 3S31 4.5 34 8.5s5 3 7.5.5" />,
  "mouse-pen": <path d="M2.5 13.5C9 1.5 17 3 19.5 9.5S30 18 41.5 5.5" />,
  highlighter: <path d="M5.5 10h33" stroke={HIGHLIGHTER_DEFAULTS.strokeColor} strokeWidth="8" />,
};

/** The sample of a tool that draws a line, or null. */
export function dockSample(name) {
  return DOCK_SAMPLES[name] ? (
    <svg className="sketchizi-tool-sidebar-sample" viewBox="0 0 44 20" width="44" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {DOCK_SAMPLES[name]}
    </svg>
  ) : null;
}

/** The stamp as it lands on the canvas, or null. */
export function dockStamp(kind, look) {
  return STAMP_KINDS.includes(kind) ? (
    <svg className="sketchizi-tool-sidebar-stamp" viewBox="0 0 34 34" width="24" height="24" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: stampSvg(kind, look) }} />
  ) : null;
}

export const DockIcon = memo(function DockIcon({ name, size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {DOCK_ICONS[name]}
    </svg>
  );
});
