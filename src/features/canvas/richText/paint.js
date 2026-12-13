// Canvas painter for formatted text. It draws ON TOP of Excalidraw's own render of the same text, so it only
// adds what Excalidraw cannot: tinted pills / callout / code panels, faux-bold, colored or re-colored
// glyphs, strikethrough lines and checkboxes. Glyph advance widths are never changed (bold is a stroke,
// code is a tint), so the overlay always lines up with Excalidraw's layout.

import { rgba } from "./charModel.js";
import { fontStringFor, layoutRich, needsRichPaint } from "./layout.js";

export const EMERALD = "#10b981";
export const EMERALD_SOFT = "#34d399";

let sharedContext = null;
export function measureFor(element) {
  if (!sharedContext) sharedContext = document.createElement("canvas").getContext("2d");
  sharedContext.font = fontStringFor(element);
  const ctx = sharedContext;
  return (text) => ctx.measureText(text).width;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function baselineOffset(ctx, fontSize, lineHeight) {
  const m = ctx.measureText("Hg");
  const ascent = m.fontBoundingBoxAscent ?? fontSize * 0.8;
  const descent = m.fontBoundingBoxDescent ?? fontSize * 0.2;
  return ascent + (lineHeight - ascent - descent) / 2;
}

export const hasRichPaint = (elements) => elements.some(needsRichPaint);

/**
 * @param {CanvasRenderingContext2D} ctx  already scaled scene -> pixels
 * @param {{ skipId?: string|null, background?: string|null }} options
 *   background: the canvas color, used to blank checkbox glyphs and to fade ticked items.
 */
export function paintRichText(ctx, elements, { skipId = null, background = null } = {}) {
  for (const element of elements) {
    if (element.id === skipId || !needsRichPaint(element)) continue;
    const layout = layoutRich(element, measureFor(element));
    if (!layout) continue;
    const fontSize = Number(element.fontSize) || 20;
    ctx.save();
    ctx.globalAlpha = (Number(element.opacity) || 100) / 100;
    ctx.translate(element.x + element.width / 2, element.y + element.height / 2);
    if (element.angle) ctx.rotate(element.angle);
    ctx.translate(-element.width / 2, -element.height / 2);
    ctx.font = fontStringFor(element);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    const base = baselineOffset(ctx, fontSize, layout.lineHeight);

    // 1. node badge (soft translucent pill behind / around the whole text block)
    if (layout.badge) {
      const padX = Math.max(8, fontSize * 0.5), padY = Math.max(5, fontSize * 0.3);
      roundRect(ctx, -padX, -padY, element.width + padX * 2, element.height + padY * 2, Math.max(8, fontSize * 0.5));
      ctx.fillStyle = rgba(layout.badge.color, 0.16); ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(layout.badge.color, 0.3); ctx.stroke();
    }

    // 2. line blocks: callout / code panels spanning consecutive lines
    for (let i = 0; i < layout.lines.length;) {
      const kind = layout.lines[i].block;
      if (kind !== "callout" && kind !== "code") { i++; continue; }
      let j = i;
      while (j + 1 < layout.lines.length && layout.lines[j + 1].block === kind) j++;
      const top = layout.lines[i].y - 2, height = (j - i + 1) * layout.lineHeight + 4;
      const left = -10, width = element.width + 20;
      if (kind === "callout") {
        ctx.fillStyle = rgba(EMERALD, 0.09); roundRect(ctx, left, top, width, height, 4); ctx.fill();
        ctx.fillStyle = EMERALD; roundRect(ctx, left, top, 3, height, 1.5); ctx.fill();
      } else {
        ctx.fillStyle = "rgba(100, 116, 139, 0.12)"; roundRect(ctx, left, top, width, height, 6); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = rgba(EMERALD, 0.35); ctx.stroke();
      }
      i = j + 1;
    }

    // 3. segments
    for (const line of layout.lines) {
      const y = line.y + base;
      const itemDone = line.checkbox?.done;
      for (const seg of line.segments) {
        const { attrs } = seg;
        const x = line.offsetX + seg.x;
        if (attrs.code) {
          roundRect(ctx, x - 2, line.y + layout.lineHeight * 0.12, seg.width + 4, layout.lineHeight * 0.76, 4);
          ctx.fillStyle = rgba(EMERALD, 0.12); ctx.fill();
          ctx.lineWidth = 1; ctx.strokeStyle = rgba(EMERALD, 0.38); ctx.stroke();
        }
        const bold = attrs.bold || layout.nodeBold;
        const recolor = attrs.color && attrs.color !== layout.base;
        if ((recolor || bold) && seg.text.trim()) {
          ctx.fillStyle = attrs.color || layout.base;
          ctx.fillText(seg.text, x, y);
          if (bold) {
            ctx.lineWidth = fontSize * 0.045; ctx.lineJoin = "round";
            ctx.strokeStyle = attrs.color || layout.base;
            ctx.strokeText(seg.text, x, y);
          }
        }
        if ((attrs.strike || itemDone) && seg.text.trim() && !(line.checkbox && seg.text.trim().length <= 1 && seg.x === line.checkbox.x)) {
          const sy = line.y + layout.lineHeight * 0.55;
          ctx.beginPath(); ctx.moveTo(x, sy); ctx.lineTo(x + seg.width, sy);
          ctx.lineWidth = Math.max(1, fontSize * 0.07); ctx.strokeStyle = itemDone && !attrs.strike ? "rgba(100,116,139,.9)" : (attrs.color || layout.base); ctx.stroke();
        }
      }
      // ticked item: fade the base text underneath (needs the canvas color; without it only the strike shows)
      if (itemDone && background && background !== "transparent" && line.segments.length) {
        const from = line.offsetX + line.checkbox.x + line.checkbox.width;
        ctx.save(); ctx.globalAlpha *= 0.55; ctx.fillStyle = background;
        ctx.fillRect(from, line.y + 1, Math.max(0, line.width - line.checkbox.x - line.checkbox.width) + 2, layout.lineHeight - 2);
        ctx.restore();
      }
      // 4. checkbox
      if (line.checkbox) {
        const { x: bx, width: bw, done } = line.checkbox;
        const size = Math.min(bw * 0.95, fontSize * 0.78);
        const cx = line.offsetX + bx + (bw - size) / 2, cy = line.y + (layout.lineHeight - size) / 2;
        if (background && background !== "transparent") {
          ctx.fillStyle = background; ctx.fillRect(line.offsetX + bx - 1, line.y + 1, bw + 2, layout.lineHeight - 2);
        }
        roundRect(ctx, cx, cy, size, size, size * 0.24);
        if (done) { ctx.fillStyle = EMERALD; ctx.fill(); } else { ctx.lineWidth = 1.6; ctx.strokeStyle = EMERALD; ctx.stroke(); }
        if (done) {
          ctx.beginPath(); ctx.moveTo(cx + size * 0.24, cy + size * 0.52); ctx.lineTo(cx + size * 0.43, cy + size * 0.7); ctx.lineTo(cx + size * 0.76, cy + size * 0.3);
          ctx.lineWidth = Math.max(1.6, size * 0.14); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#fff"; ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}
