import { FRAME_STYLE } from "@excalidraw/common";

/**
 * How a frame looks: its outline and its name. The editor reads this one object for the canvas and for exported pictures,
 * so both match. In dark mode it turns the outline into its dark counterpart (#6c798c) itself.
 */
Object.assign(FRAME_STYLE, {
  strokeWidth: 1.5,
  strokeColor: "#7c8ba1",
  nameColorLightTheme: "#475569",
  nameColorDarkTheme: "#cbd5e1",
  nameFontSize: 13,
  nameOffsetY: 6,
});
