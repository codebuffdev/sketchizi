/**
 * How many pixels at the top of a canvas the floating bar covers (src/styles/slim-bar.css). `canvasTop` is where the canvas starts
 * in the window. 0 on phones and under the title bar of the installed app, where the canvas starts below the bar.
 */
export function barRoom(canvasTop = 0) {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function" || !document.documentElement) return 0;
  const style = getComputedStyle(document.documentElement);
  const bottom = (parseFloat(style.getPropertyValue("--bar-top")) || 0) + (parseFloat(style.getPropertyValue("--bar-h")) || 0);
  return Math.max(0, bottom - (canvasTop || 0));
}
