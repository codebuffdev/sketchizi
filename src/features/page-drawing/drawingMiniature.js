/** Sent by a drawing on the page when its picture has changed. */
export const DRAWING_PICTURE_EVENT = "sketchizi:drawing-picture";

const known = new WeakMap(); // every change of a drawing makes a new picture, so a picture is read once

const THUMB = 320, thumbnails = new WeakMap();
/** A small copy of an <img>, so that repainting the miniature never scales a photo again. Null while it is loading or when it is broken. */
export function thumbnail(img) {
  if (!img.complete || !img.naturalWidth) return null;
  const known = thumbnails.get(img);
  if (known?.src === img.currentSrc) return known.canvas;
  const scale = Math.min(1, THUMB / Math.max(img.naturalWidth, img.naturalHeight)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  thumbnails.set(img, { src: img.currentSrc, canvas });
  return canvas;
}

/** An image of the picture: what it shows, where it is, and the part a crop leaves. Null when `shape` is something else. */
function readImage(shape, svg, toPicture, matrix) {
  const image = shape.tagName === "image" ? shape : svg.querySelector(`[id="${CSS.escape((shape.getAttribute("href") || "").slice(1))}"] image`);
  const href = image?.getAttribute("href") || image?.getAttribute("xlink:href");
  if (!href) return null;
  const sizeOf = (name) => { const own = image.getAttribute(name) || ""; return own && !own.endsWith("%") ? parseFloat(own) : parseFloat(shape.getAttribute(name)) || 0; };
  const cropped = shape.closest('[mask^="url(#mask-image-crop"]'), rect = cropped && svg.querySelector(`[id="${CSS.escape(cropped.getAttribute("mask").slice(5, -1))}"] rect`);
  let clip = null;
  if (rect) {
    const part = new Path2D();
    part.rect(...["x", "y", "width", "height"].map((name) => Number(rect.getAttribute(name))));
    clip = new Path2D();
    clip.addPath(part, toPicture.multiply(cropped.getScreenCTM()));
  }
  const img = new Image();
  img.src = href;
  return { img, matrix, clip, x: Number(shape.getAttribute("x")) || 0, y: Number(shape.getAttribute("y")) || 0, width: sizeOf("width"), height: sizeOf("height") };
}

/** The lines of a drawing's picture, the boxes of its texts, and its images, in the picture's own units. */
function readPicture(svg) {
  if (known.has(svg)) return known.get(svg);
  const toPicture = svg.getScreenCTM()?.inverse();
  if (!toPicture) return null; // not laid out yet
  const lines = new Path2D(), boxes = new Path2D(), images = [];
  for (const shape of svg.querySelectorAll("path, text, use, image")) {
    if (shape.closest("defs, mask, clipPath, symbol")) continue;
    const at = shape.getScreenCTM();
    if (!at) continue;
    const matrix = toPicture.multiply(at);
    if (shape.tagName === "path") lines.addPath(new Path2D(shape.getAttribute("d") || ""), matrix);
    else {
      const image = shape.tagName === "text" ? null : readImage(shape, svg, toPicture, matrix);
      if (image) { images.push(image); continue; }
      const { x, y, width, height } = shape.getBBox(), box = new Path2D();
      const inset = shape.tagName === "text" ? height * 0.25 : 0; // a text reads as a bar, like the page's own
      box.rect(x, y + inset, width, height - inset * 2);
      boxes.addPath(box, matrix);
    }
  }
  const picture = { lines, boxes, images };
  known.set(svg, picture);
  return picture;
}

/** Draws the picture into a miniature of the page; `toMiniature` leads from the window to the miniature; `repaint` is called when an image has loaded. */
export function paintDrawing(ctx, svg, toMiniature, color, repaint) {
  const picture = readPicture(svg), at = svg.getScreenCTM();
  if (!picture || !at) return;
  const matrix = new DOMMatrix(toMiniature).multiply(at);
  const lines = new Path2D(), boxes = new Path2D();
  lines.addPath(picture.lines, matrix);
  boxes.addPath(picture.boxes, matrix);
  ctx.globalAlpha = 1;
  for (const { img, matrix: own, clip, x, y, width, height } of picture.images) {
    const small = thumbnail(img);
    if (!small) { if (!img.complete) img.onload = repaint; continue; }
    ctx.save();
    if (clip) { const part = new Path2D(); part.addPath(clip, matrix); ctx.clip(part); }
    const { a, b, c, d, e, f } = matrix.multiply(own);
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(small, x, y, width, height);
    ctx.restore();
  }
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8; // the real width would be too thin to see
  ctx.stroke(lines);
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = color;
  ctx.fill(boxes);
}
