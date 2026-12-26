// A canvas picture inside a page. Pictures are saved as the canvas has them (mostly on white); in a dark page they are
// turned dark while they are shown, the way the canvas itself does it, so the saved picture stays the same for everyone.

/** The color behind a picture, or "" when it has none. */
export function pictureBackground(svg) {
  const backdrop = svg.querySelector(":scope > rect");
  return backdrop?.getAttribute("fill") || "";
}

/** Whether a color is a light one. A picture without a background is shown on white, so no color counts as light. */
export function isLightColor(color) {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(String(color).trim())?.[1];
  if (!hex) return !/^(black|rgb\((?:\s*\d{1,2}\s*,){2}\s*\d{1,2}\s*\))$/i.test(String(color).trim());
  const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex;
  const [red, green, blue] = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 > 128;
}
