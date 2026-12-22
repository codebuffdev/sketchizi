// The part of CanvasRenderingContext2D that Sketchizi's canvas painters use, writing SVG markup instead of pixels.
// It lets an exported SVG reuse the exact painter that draws the screen. Pure strings: text measuring is injected.

const n = (value) => String(Math.round((Number(value) || 0) * 1000) / 1000);
// eslint-disable-next-line no-control-regex
const xmlText = (value) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const xmlAttr = (value) => xmlText(value).replace(/"/g, "&quot;");

/** "#rrggbbaa" / "rgba()" -> { color, alpha }: many SVG viewers only read plain colors plus an opacity attribute. */
export function splitColor(value) {
  const text = String(value ?? "").trim();
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(text);
  if (hex) return { color: `#${hex[1]}`, alpha: parseInt(hex[2], 16) / 255 };
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(text);
  if (!rgb) return { color: text, alpha: 1 };
  const color = `#${rgb.slice(1, 4).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("")}`;
  return { color, alpha: rgb[4] === undefined ? 1 : Number(rgb[4]) };
}

export function colorAttrs(name, value, mapColor = (color) => color) {
  const { color, alpha } = splitColor(mapColor(value));
  return ` ${name}="${xmlAttr(color)}"${alpha < 1 ? ` ${name}-opacity="${n(alpha)}"` : ""}`;
}

export function createSvgContext({ measureText, mapColor }) {
  const groups = []; // { transform, items }: consecutive shapes with one transform share a <g>
  const stack = [];
  let transform = "";
  let path = "";
  let point = [0, 0];
  const defaults = {
    globalAlpha: 1, fillStyle: "#000000", strokeStyle: "#000000", lineWidth: 1, lineCap: "butt", lineJoin: "miter",
    font: "10px sans-serif", textBaseline: "alphabetic", textAlign: "left",
  };

  const emit = (markup) => {
    const last = groups[groups.length - 1];
    if (last?.transform === transform) last.items.push(markup);
    else groups.push({ transform, items: [markup] });
  };
  const alpha = () => (ctx.globalAlpha < 1 ? ` opacity="${n(ctx.globalAlpha)}"` : "");
  const strokeAttrs = () => `${colorAttrs("stroke", ctx.strokeStyle, mapColor)} stroke-width="${n(ctx.lineWidth)}"`
    + `${ctx.lineCap === "butt" ? "" : ` stroke-linecap="${ctx.lineCap}"`}${ctx.lineJoin === "miter" ? "" : ` stroke-linejoin="${ctx.lineJoin}"`}`;
  const text = (value, x, y, paint) => {
    const [, size, family] = /([\d.]+)px\s+(.+)$/.exec(ctx.font) || [, "10", "sans-serif"];
    const weight = /^(\d{3}|bold)\s/.exec(ctx.font)?.[1];
    // Same quote-free family list Excalidraw writes, which is also what svgFontEmbed.js looks up.
    emit(`<text x="${n(x)}" y="${n(y)}" font-family="${xmlAttr(family.replace(/["']/g, ""))}" font-size="${n(size)}px"`
      + `${weight ? ` font-weight="${weight}"` : ""} style="white-space: pre;" xml:space="preserve"${paint}${alpha()}>${xmlText(value)}</text>`);
  };

  const ctx = {
    ...defaults,
    save() { stack.push([transform, Object.fromEntries(Object.keys(defaults).map((key) => [key, ctx[key]]))]); },
    restore() {
      const saved = stack.pop();
      if (saved) { transform = saved[0]; Object.assign(ctx, saved[1]); }
    },
    translate(x, y) { transform += `translate(${n(x)} ${n(y)})`; },
    rotate(radians) { transform += `rotate(${n((radians * 180) / Math.PI)})`; },
    measureText: (value) => measureText(ctx.font, value),
    beginPath() { path = ""; },
    moveTo(x, y) { path += `M${n(x)} ${n(y)}`; point = [x, y]; },
    lineTo(x, y) { path += `L${n(x)} ${n(y)}`; point = [x, y]; },
    /** Rounds the right-angled corner at (x1, y1), the only kind the painters draw. */
    arcTo(x1, y1, x2, y2, radius) {
      const unit = (dx, dy) => { const length = Math.hypot(dx, dy) || 1; return [dx / length, dy / length]; };
      const from = unit(point[0] - x1, point[1] - y1);
      const to = unit(x2 - x1, y2 - y1);
      const sweep = from[0] * to[1] - from[1] * to[0] < 0 ? 1 : 0;
      const end = [x1 + to[0] * radius, y1 + to[1] * radius];
      path += `L${n(x1 + from[0] * radius)} ${n(y1 + from[1] * radius)}`
        + `A${n(radius)} ${n(radius)} 0 0 ${sweep} ${n(end[0])} ${n(end[1])}`;
      point = end;
    },
    closePath() { path += "Z"; },
    fill() { if (path) emit(`<path d="${path}"${colorAttrs("fill", ctx.fillStyle, mapColor)}${alpha()}/>`); },
    stroke() { if (path) emit(`<path d="${path}" fill="none"${strokeAttrs()}${alpha()}/>`); },
    fillRect(x, y, width, height) {
      emit(`<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}"${colorAttrs("fill", ctx.fillStyle, mapColor)}${alpha()}/>`);
    },
    fillText(value, x, y) { text(value, x, y, colorAttrs("fill", ctx.fillStyle, mapColor)); },
    strokeText(value, x, y) { text(value, x, y, ` fill="none"${strokeAttrs()}`); },
    toMarkup: () => groups.map(({ transform: value, items }) => `<g${value ? ` transform="${value}"` : ""}>${items.join("")}</g>`).join(""),
  };
  return ctx;
}
