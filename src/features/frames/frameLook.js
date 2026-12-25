import { FRAME_STYLE } from "@excalidraw/common";

/**
 * How a frame looks: its outline and its name. The editor reads this one object for the canvas and for exported pictures,
 * so both match. In dark mode it turns the outline into its dark counterpart (#576476) itself.
 */
Object.assign(FRAME_STYLE, {
  strokeWidth: 1,
  strokeColor: "#94a3b8",
  radius: 6,
  nameColorLightTheme: "#64748b",
  nameColorDarkTheme: "#94a3b8",
  nameFontSize: 12,
  nameOffsetY: 5,
});
