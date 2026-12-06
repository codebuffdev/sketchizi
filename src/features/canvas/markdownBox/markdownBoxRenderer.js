import { drawMarkdownBox, layoutMarkdownBox, mermaidBlocksOf } from "./markdownBoxLayout.js";
import { normalizeMdTheme } from "./markdownBoxTheme.js";
import { peekMermaid, renderMermaid } from "./mermaidRender.js";
import { pickRenderScale } from "../codeBlock/codeBlockRenderer.js";

/** Render every ```mermaid block in `source` (cached), so layout can stay synchronous. */
export async function prepareDiagrams(source, theme) {
  const blocks = mermaidBlocksOf(source);
  await Promise.all(blocks.map((block) => renderMermaid(block.code, theme)));
  return blocks.map((block) => (peekMermaid(block.code, theme)?.image ? "1" : "0")).join("");
}

/** Rasterise a box to a PNG data URL. PNG, not SVG: Excalidraw colour-inverts SVG images in its dark theme. */
export async function renderMarkdownBoxImage({ source, theme, width, style, ...text }, { dpr } = {}) {
  const normalizedTheme = normalizeMdTheme(theme);
  const diagramState = await prepareDiagrams(source, normalizedTheme);
  const probe = document.createElement("canvas").getContext("2d");
  const layout = layoutMarkdownBox(probe, source, { width, theme: normalizedTheme, style, text, diagrams: (code) => peekMermaid(code, normalizedTheme) });
  const scale = pickRenderScale(layout.width, layout.height, dpr);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(layout.width * scale);
  canvas.height = Math.ceil(layout.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  drawMarkdownBox(ctx, layout);
  let dataURL;
  try {
    dataURL = canvas.toDataURL("image/png");
  } catch {
    // A diagram tainted the canvas (it used <foreignObject>): repaint with the source shown instead.
    const safe = layoutMarkdownBox(probe, source, { width, theme: normalizedTheme, style, text, diagrams: () => null });
    const retry = document.createElement("canvas");
    retry.width = Math.ceil(safe.width * scale);
    retry.height = Math.ceil(safe.height * scale);
    const rctx = retry.getContext("2d");
    rctx.scale(scale, scale);
    drawMarkdownBox(rctx, safe);
    dataURL = retry.toDataURL("image/png");
    return { dataURL, width: safe.width, height: safe.height, diagramState: diagramState.replace(/1/g, "0") };
  }
  return { dataURL, width: layout.width, height: layout.height, diagramState };
}
