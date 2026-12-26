// Words and panels for the boards that are not boxes and arrows. Pure.
import { INK, MUTED, TONES, cardPart, measureText, textPart } from "../../devops/diagramParts.js";

export const word = (x, y, text, size = 15, color = MUTED, extra) => textPart(x, y, text, size, color, extra);
export const middle = (x, y, text, size, color, extra) => word(x - measureText(text, size) / 2, y - size * 0.62, text, size, color, extra);
export const heading = (title, about) => [word(80, 30, title, 28, INK), word(80, 68, about)];
export const panel = (x, y, width, height, title, tone, lines, size = 16) => [
  cardPart({ x, y, width, height }, tone), word(x + 22, y + 14, title, 21, TONES[tone][0]), word(x + 22, y + 52, lines.join("\n"), size, INK, { lineHeight: 1.6 }),
];
