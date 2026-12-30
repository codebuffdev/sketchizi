/**
 * One drawing for each kind of canvas, on a 24 by 24 field: the welcome page, tabs, files, search, the + menu and the link
 * picker all take theirs from here. Its color is --ti in canvas-tabs-graphite.css, the same as on the welcome page.
 */
export const KIND_ICONS = Object.freeze({
  canvas: "M12 12 C10 9 8.3 7.5 6.3 7.5 a4.5 4.5 0 0 0 0 9 C8.3 16.5 10 15 12 12 C14 9 15.7 7.5 17.7 7.5 a4.5 4.5 0 0 1 0 9 C15.7 16.5 14 15 12 12",
  thinking: "M8 9.5 h8 v5 h-8 z M8 12 H3 M16 12 H21 M9.5 9.5 L6 4 M14.5 9.5 L18 4 M9.5 14.5 L6 20 M14.5 14.5 L18 20",
  "system-design": "M9 3 h6 v5 h-6 z M3 16 h6 v5 h-6 z M15 16 h6 v5 h-6 z M12 8 V12 M6 16 V12 H18 V16",
  network: "M12 3 a4 4 0 1 0 .01 0 M12 11 V15 M5 18 V15 H19 V18 M3 18 h4 v3 h-4 z M10 18 h4 v3 h-4 z M17 18 h4 v3 h-4 z M12 15 V18",
  todo: "M4 5 h16 v14 h-16 z M8 12 l3 3 l5 -6",
  markdown: "M7 3 h12 v18 h-12 z M4 7 h5 M4 12 h5 M4 17 h5 M12 8 h4 M12 12 h4",
});

/** The kind whose icon a stored mode has: old boards with frames ("frames") are Infinity canvases. */
export const iconKind = (mode) => (Object.hasOwn(KIND_ICONS, mode) ? mode : "canvas");
