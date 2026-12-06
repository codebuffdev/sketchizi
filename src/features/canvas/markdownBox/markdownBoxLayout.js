/**
 * Layout + painter for a committed Markdown Text Box. `layoutMarkdownBox` turns Markdown into draw ops using
 * only ctx.measureText, so it is unit-testable with a fake context; `drawMarkdownBox` replays them.
 */
import { parseBlocks, parseInline } from "./markdownParse.js";
import { MD_FONT_MONO, MD_FONT_SANS, MD_METRICS, STICKY_METRICS, clampMdWidth, getMdTheme, normalizeMdTheme } from "./markdownBoxTheme.js";
import { MARKDOWN_TINTS, SPATIAL_FONTS, normalizeMarkdownVariantData, stickyPalette } from "../spatialText/spatialTextModel.js";
import { mermaidKey } from "./mermaidRender.js";
import { languageForFilename } from "../codeBlock/codeLanguages.js";
import { getCodeTheme, isItalicToken } from "../codeBlock/codeSyntaxTheme.js";
import { tokenizeCode } from "../codeBlock/codeTokenizer.js";

const M = MD_METRICS;

function fontFor(run, size, weight, family = MD_FONT_SANS) {
  if (run.code) return `${run.italic ? "italic " : ""}400 ${(size * M.codeScale).toFixed(2)}px ${MD_FONT_MONO}`;
  const w = weight && weight > 400 ? weight : run.bold ? 700 : 400;
  return `${run.italic ? "italic " : ""}${w} ${size}px ${family}`;
}

/** Break styled runs into lines no wider than maxWidth. Each line: { segs: [{ text, run, font, width }], width }. */
export function wrapRuns(ctx, runs, maxWidth, size, weight, family = MD_FONT_SANS) {
  const lines = [];
  let line = { segs: [], width: 0 };
  const flush = () => { lines.push(line); line = { segs: [], width: 0 }; };
  const place = (text, run) => {
    const font = fontFor(run, size, weight, family);
    ctx.font = font;
    const width = ctx.measureText(text).width + (run.code ? 6 : 0);
    const last = line.segs[line.segs.length - 1];
    if (last && last.run === run) { last.text += text; last.width += width; } else line.segs.push({ text, run, font, width });
    line.width += width;
  };
  const measure = (text, run) => { ctx.font = fontFor(run, size, weight, family); return ctx.measureText(text).width + (run.code ? 6 : 0); };
  for (const run of runs) {
    for (const token of run.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) { if (line.segs.length) place(" ", run); continue; }
      const w = measure(token, run);
      if (line.width + w > maxWidth && line.segs.length) {
        // A trailing space never hangs past the edge.
        const tail = line.segs[line.segs.length - 1];
        if (tail.text.endsWith(" ")) { tail.text = tail.text.trimEnd(); line.width = line.segs.reduce((s, g) => s + measure(g.text, g.run), 0); }
        flush();
      }
      if (w > maxWidth) {
        let chunk = "";
        for (const ch of token) {
          if (chunk && line.width + measure(chunk + ch, run) > maxWidth) { place(chunk, run); flush(); chunk = ""; }
          chunk += ch;
        }
        if (chunk) place(chunk, run);
      } else place(token, run);
    }
  }
  if (line.segs.length || !lines.length) flush();
  const tail = lines[lines.length - 1].segs;
  if (tail.length && tail[tail.length - 1].text.endsWith(" ")) tail[tail.length - 1].text = tail[tail.length - 1].text.trimEnd();
  return lines;
}

/**
 * @param {object} ctx        2D context (only measureText + font are used)
 * @param {string} source     Markdown
 * @param {object} options    { width, theme, diagrams: (code) => entry|null|undefined }
 * @returns {{ width, height, ops, theme }}   ops are in content coordinates (origin = inside padding)
 */
export function layoutMarkdownBox(ctx, source, { width = M.defaultWidth, theme = "light", diagrams = () => null, style = null } = {}) {
  const st = normalizeMarkdownVariantData(style || {});
  const sticky = st.variant === "sticky";
  const metricPad = sticky ? STICKY_METRICS : M;
  const border = sticky ? STICKY_METRICS.border : M.border;
  const outerWidth = clampMdWidth(width);
  const contentWidth = Math.max(40, outerWidth - 2 * (border + metricPad.paddingX));
  const baseSize = st.fontSize;
  const sizeRatio = baseSize / M.fontSize;
  const LH = Math.round(M.lineHeight * sizeRatio);
  const family = SPATIAL_FONTS[st.fontFamily].stack;
  const basePalette = getMdTheme(theme);
  const sp = sticky ? stickyPalette(st.stickyColor, normalizeMdTheme(theme)) : null;
  const palette = sticky ? {
    ...basePalette,
    text: sp.ink, heading: sp.ink, muted: `${sp.ink}99`, headingRule: `${sp.ink}33`, quoteBar: sp.edge, quoteTint: `${sp.ink}12`,
    inlineCodeBg: `${sp.ink}1F`, inlineCodeText: sp.ink, codeBg: `${sp.ink}14`, codeBorder: `${sp.ink}2E`, tableBorder: `${sp.ink}33`, tableHead: `${sp.ink}14`,
  } : basePalette;
  const codePalette = getCodeTheme(normalizeMdTheme(theme));
  const ops = [];
  let y = 0;
  const blocks = parseBlocks(source);

  const textLines = (runs, x0, maxWidth, { size = baseSize, lh = LH, color = palette.text, weight = 0, align = st.textAlign } = {}) => {
    const lines = wrapRuns(ctx, runs, maxWidth, size, weight, family);
    for (const line of lines) {
      let x = x0 + (align === "center" ? (maxWidth - line.width) / 2 : align === "right" ? maxWidth - line.width : 0);
      for (const seg of line.segs) {
        ops.push({ kind: "text", x, y: y + lh / 2, text: seg.text, font: seg.font, color: seg.run.code ? palette.inlineCodeText : seg.run.href ? palette.link : color, bg: seg.run.code ? palette.inlineCodeBg : null, strike: seg.run.strike, underline: Boolean(seg.run.href || seg.run.underline), width: seg.width, lh });
        x += seg.width;
      }
      y += lh;
    }
    return lines.length;
  };

  blocks.forEach((block, index) => {
    if (index > 0) y += M.blockGap;
    if (block.type === "heading") {
      const size = Math.round(baseSize * M.headingScale[block.level - 1] * 100) / 100;
      const lh = Math.round(size * M.headingLineHeight);
      textLines(parseInline(block.text), 0, contentWidth, { size, lh, weight: M.headingWeight[block.level - 1], color: palette.heading });
      if (block.level === 1) { ops.push({ kind: "rule", x: 0, y: y + 4, width: contentWidth, color: palette.headingRule }); y += 6; }
    } else if (block.type === "paragraph") {
      textLines(parseInline(block.text), 0, contentWidth);
    } else if (block.type === "list") {
      const counters = [];
      block.items.forEach((item) => {
        const indent = item.depth * M.listIndent;
        let marker = "•";
        if (item.ordered) { counters[item.depth] = (counters[item.depth] ?? (item.number || 1) - 1) + 1; marker = `${counters[item.depth]}.`; counters.length = item.depth + 1; }
        else counters.length = Math.min(counters.length, item.depth);
        if (item.checked !== null) marker = item.checked ? "☑" : "☐";
        ops.push({ kind: "text", x: indent, y: y + LH / 2, text: marker, font: fontFor({ bold: item.ordered }, baseSize, 0, family), color: palette.text, bg: null, width: 0 });
        const start = y;
        textLines(parseInline(item.text), indent + M.listIndent, contentWidth - indent - M.listIndent, { color: item.checked ? palette.muted : palette.text, align: "left" });
        y = Math.max(y, start + LH);
      });
    } else if (block.type === "quote") {
      const top = y;
      y += M.quotePadY;
      block.text.split("\n").forEach((line) => { textLines(parseInline(line || " "), M.quotePadLeft, contentWidth - M.quotePadLeft - 8); });
      y += M.quotePadY;
      ops.unshift({ kind: "rect", x: 0, y: top, width: contentWidth, height: y - top, fill: palette.quoteTint, radius: 4 });
      ops.push({ kind: "rect", x: 0, y: top, width: M.quoteBar, height: y - top, fill: palette.quoteBar, radius: 2 });
    } else if (block.type === "code" || (block.type === "mermaid" && !diagramReady(block, diagrams, theme))) {
      const label = block.type === "mermaid" ? "mermaid" : block.lang;
      const lang = languageForFilename(`x.${block.lang}`);
      const size = baseSize * M.codeScale;
      const lh = Math.round(M.codeLineHeight * sizeRatio);
      const lines = (block.code || "").split("\n");
      const tokens = tokenizeCode(block.code, block.type === "mermaid" ? "plain" : lang);
      const height = lines.length * lh + 2 * M.codePad;
      ops.push({ kind: "box", x: 0, y, width: contentWidth, height, fill: palette.codeBg, stroke: palette.codeBorder, radius: M.codeRadius });
      tokens.forEach((row, r) => {
        let col = 0;
        const charW = (() => { ctx.font = `400 ${size}px ${MD_FONT_MONO}`; return ctx.measureText("M").width; })();
        for (const token of row) {
          if (token.text.trim()) ops.push({ kind: "text", x: M.codePad + col * charW, y: y + M.codePad + r * lh + lh / 2, text: token.text, font: `${isItalicToken(token.type) ? "italic " : ""}400 ${size}px ${MD_FONT_MONO}`, color: codePalette.tokens[token.type] || codePalette.tokens.plain, bg: null, width: 0, clipWidth: contentWidth - M.codePad });
          col += token.text.length;
        }
      });
      if (label) ops.push({ kind: "text", x: contentWidth - M.codePad, y: y + 11, text: label, font: `600 10px ${MD_FONT_SANS}`, color: palette.muted, bg: null, width: 0, align: "right" });
      y += height;
    } else if (block.type === "mermaid") {
      const entry = diagrams(block.code, theme);
      const scale = Math.min(1, contentWidth / entry.width, M.mermaidMaxHeight / entry.height);
      const w = Math.round(entry.width * scale);
      const h = Math.round(entry.height * scale);
      ops.push({ kind: "image", image: entry.image, x: Math.round((contentWidth - w) / 2), y, width: w, height: h });
      y += h;
    } else if (block.type === "table") {
      const columns = block.header.length;
      const colW = contentWidth / columns;
      const rowsAll = [block.header, ...block.rows];
      const tableTop = y;
      rowsAll.forEach((row, r) => {
        const heights = [];
        const rowTop = y;
        const mark = ops.length;
        row.forEach((cell, c) => {
          const saveY = y;
          y = rowTop + M.tableCellPadY;
          const n = textLines(parseInline(cell, r === 0 ? { bold: true } : {}), c * colW + M.tableCellPadX, colW - 2 * M.tableCellPadX, { align: block.align[c] });
          heights.push(n * LH + 2 * M.tableCellPadY);
          y = saveY;
        });
        const h = Math.max(...heights, LH + 2 * M.tableCellPadY);
        ops.splice(mark, 0, { kind: "rect", x: 0, y: rowTop, width: contentWidth, height: h, fill: r === 0 ? palette.tableHead : "transparent", radius: 0 });
        if (r < rowsAll.length - 1) ops.push({ kind: "rule", x: 0, y: rowTop + h - 1, width: contentWidth, color: palette.tableBorder, weight: 1 });
        y = rowTop + h;
      });
      for (let c = 1; c < columns; c += 1) ops.push({ kind: "vrule", x: c * colW, y: tableTop, height: y - tableTop, color: palette.tableBorder });
      ops.push({ kind: "frame", x: 0, y: tableTop, width: contentWidth, height: y - tableTop, color: palette.tableBorder, radius: 4 });
    } else if (block.type === "hr") {
      ops.push({ kind: "rule", x: 0, y: y + 8, width: contentWidth, color: palette.headingRule, weight: 1.5 });
      y += 16;
    }
  });

  const contentHeight = Math.max(y, LH);
  const naturalHeight = Math.ceil(contentHeight + 2 * (border + metricPad.paddingY));
  const height = sticky ? Math.max(STICKY_METRICS.minHeight, naturalHeight) : naturalHeight;
  const tint = !sticky && st.surfaceTint !== "none" ? MARKDOWN_TINTS[st.surfaceTint][normalizeMdTheme(theme)] : null;
  return {
    width: outerWidth, height, ops, theme: normalizeMdTheme(theme),
    pad: { x: border + metricPad.paddingX, y: border + metricPad.paddingY },
    surface: sticky
      ? { kind: "sticky", fill: sp.fill, edge: sp.edge, radius: STICKY_METRICS.radius, peel: STICKY_METRICS.peel }
      : { kind: "markdown", fill: palette.surface, tint, radius: M.radius },
  };
}

function diagramReady(block, diagrams, theme) {
  const entry = diagrams(block.code, theme);
  return Boolean(entry && entry.image);
}

/** Does this source contain ```mermaid blocks? (the async step before layout) */
export const mermaidBlocksOf = (source) => parseBlocks(source).filter((block) => block.type === "mermaid");

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Sticky: hairline edge, soft inner shade and the peeled bottom-right corner (cut-out + folded flap). */
export function drawStickySurface(ctx, w, h, surface) {
  ctx.save();
  roundedRect(ctx, 0.5, 0.5, w - 1, h - 1, surface.radius);
  ctx.lineWidth = 1;
  ctx.strokeStyle = surface.edge;
  ctx.stroke();
  const s = surface.peel;
  // Cut the corner away so the flap reads as lifted paper (the PNG is transparent there).
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.moveTo(w - s, h); ctx.lineTo(w, h - s); ctx.lineTo(w, h); ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  // Folded flap: darker tinted triangle mirrored across the diagonal.
  ctx.beginPath();
  ctx.moveTo(w - s, h); ctx.lineTo(w, h - s); ctx.lineTo(w - s, h - s); ctx.closePath();
  ctx.fillStyle = surface.edge;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.strokeStyle = surface.edge;
  ctx.stroke();
  ctx.restore();
}

/** Paint a laid-out box at the origin: translucent rounded surface, then the content ops. */
export function drawMarkdownBox(ctx, layout) {
  const palette = getMdTheme(layout.theme);
  const surface = layout.surface || { kind: "markdown", fill: palette.surface, tint: null, radius: M.radius };
  roundedRect(ctx, 0, 0, layout.width, layout.height, surface.radius);
  ctx.fillStyle = surface.fill;
  ctx.fill();
  if (surface.tint) { ctx.fillStyle = surface.tint; ctx.fill(); }
  if (surface.kind === "sticky") drawStickySurface(ctx, layout.width, layout.height, surface);
  ctx.save();
  const pad = layout.pad || { x: M.border + M.paddingX, y: M.border + M.paddingY };
  ctx.translate(pad.x, pad.y);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const op of layout.ops) {
    if (op.kind === "rect") {
      if (op.fill === "transparent") continue;
      roundedRect(ctx, op.x, op.y, op.width, op.height, op.radius || 0);
      ctx.fillStyle = op.fill;
      ctx.fill();
    } else if (op.kind === "box") {
      roundedRect(ctx, op.x + 0.5, op.y + 0.5, op.width - 1, op.height - 1, op.radius);
      ctx.fillStyle = op.fill; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = op.stroke; ctx.stroke();
    } else if (op.kind === "rule") {
      ctx.fillStyle = op.color;
      ctx.fillRect(op.x, op.y, op.width, op.weight || 1);
    } else if (op.kind === "text") {
      ctx.font = op.font;
      const align = op.align === "right" ? "right" : "left";
      ctx.textAlign = align;
      if (op.bg) {
        ctx.fillStyle = op.bg;
        roundedRect(ctx, op.x, op.y - op.lh / 2 + 3, op.width, op.lh - 6, 4);
        ctx.fill();
      }
      ctx.fillStyle = op.color;
      ctx.fillText(op.text, op.bg ? op.x + 3 : op.x, op.y);
      if (op.underline || op.strike) {
        const w = ctx.measureText(op.text).width;
        ctx.fillRect(op.x, op.strike ? op.y : op.y + 8, w, 1);
      }
      ctx.textAlign = "left";
    } else if (op.kind === "vrule") {
      ctx.fillStyle = op.color;
      ctx.fillRect(op.x, op.y, 1, op.height);
    } else if (op.kind === "frame") {
      roundedRect(ctx, op.x + 0.5, op.y + 0.5, op.width - 1, op.height - 1, op.radius);
      ctx.lineWidth = 1; ctx.strokeStyle = op.color; ctx.stroke();
    } else if (op.kind === "image" && op.image) {
      ctx.drawImage(op.image, op.x, op.y, op.width, op.height);
    }
  }
  ctx.restore();
}
