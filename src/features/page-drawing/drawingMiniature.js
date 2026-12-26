/** Sent by a drawing on the page when its picture has changed. */
export const DRAWING_PICTURE_EVENT = "sketchizi:drawing-picture";

const known = new WeakMap(); // every change of a drawing makes a new picture, so a picture is read once

/** The lines of a drawing's picture and the boxes of its texts and images, in the picture's own units. */
function readPicture(svg) {
  if (known.has(svg)) return known.get(svg);
  const toPicture = svg.getScreenCTM()?.inverse();
  if (!toPicture) return null; // not laid out yet
  const lines = new Path2D(), boxes = new Path2D();
  for (const shape of svg.querySelectorAll("path, text, use, image")) {
    if (shape.closest("defs, mask, clipPath, symbol")) continue;
    const at = shape.getScreenCTM();
    if (!at) continue;
    const matrix = toPicture.multiply(at);
    if (shape.tagName === "path") lines.addPath(new Path2D(shape.getAttribute("d") || ""), matrix);
    else {
      const { x, y, width, height } = shape.getBBox(), box = new Path2D();
      const inset = shape.tagName === "text" ? height * 0.25 : 0; // a text reads as a bar, like the page's own
      box.rect(x, y + inset, width, height - inset * 2);
      boxes.addPath(box, matrix);
    }
  }
  const picture = { lines, boxes };
  known.set(svg, picture);
  return picture;
}

/** Draws the picture into a miniature of the page; `toMiniature` leads from the window to the miniature. */
export function paintDrawing(ctx, svg, toMiniature, color) {
  const picture = readPicture(svg), at = svg.getScreenCTM();
  if (!picture || !at) return;
  const matrix = new DOMMatrix(toMiniature).multiply(at);
  const lines = new Path2D(), boxes = new Path2D();
  lines.addPath(picture.lines, matrix);
  boxes.addPath(picture.boxes, matrix);
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8; // the real width would be too thin to see
  ctx.stroke(lines);
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = color;
  ctx.fill(boxes);
}
