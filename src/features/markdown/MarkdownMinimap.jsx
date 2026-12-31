import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  MINIMAP_PAD, MINIMAP_WIDTH, hitsThumb, minimapLayout, minimapScaleX, minimapScaleY, scrollTopForPoint, scrollTopForThumbTop, wordBars,
} from "./minimapModel.js";
import { DRAWING_PICTURE_EVENT, paintDrawing, thumbnail } from "../page-drawing/drawingMiniature.js";

const cssVar = (el, name, fallback) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/** Paints the whole page as a miniature: headings bright, text as word-shaped bars, code / tables / images as blocks. */
function paint(canvas, { editor, article, root, scaleX, scaleY, width, height, repaint }) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const accent = cssVar(root, "--mdt-accent", "#c7cedb");
  const text = cssVar(root, "--mdt-text", "#e4e8ef");
  const muted = cssVar(root, "--mdt-text-2", "#8d96a6");
  const border = cssVar(root, "--mdt-border-strong", "rgba(255,255,255,.18)");

  const editorTop = editor.getBoundingClientRect().top;
  const articleRect = article.getBoundingClientRect();
  const articleStyle = getComputedStyle(article);
  const contentLeft = articleRect.left + (parseFloat(articleStyle.paddingLeft) || 0);
  const originY = -editorTop + editor.scrollTop; // converts a viewport y into a page y
  const px = (clientX) => MINIMAP_PAD + (clientX - contentLeft) * scaleX;
  const py = (clientY) => (clientY + originY) * scaleY;

  const bar = (x, y, w, h, color, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(w, 1), Math.max(h, 1));
  };
  /** Rounded bar: text and blocks read as soft shapes instead of hard-edged rectangles. */
  const pill = (x, y, w, h, color, alpha, radius = 1.5) => {
    const width = Math.max(w, 1.5);
    const height = Math.max(h, 1.5);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2)); else ctx.rect(x, y, width, height);
    ctx.fill();
  };
  const dot = (x, y, radius, color, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  /** Word bars for one block of text; `top` and `left` are viewport coordinates of its box. `color` may be a function of the word index. */
  const words = (str, box, { color, alpha, thick, charWidth, lineHeight, wrap = true }) => {
    const list = wordBars({ text: str, boxWidth: box.width, boxHeight: wrap ? box.height : 0, lineHeight, charWidth, wrap });
    list.forEach((b, i) => {
      pill(px(box.left + b.x), py(box.top + b.line * lineHeight + lineHeight * ((1 - thick) / 2)), b.width * scaleX, lineHeight * thick * scaleY, typeof color === "function" ? color(i) : color, alpha);
    });
  };

  for (const block of article.querySelectorAll(":scope > [data-block-id]")) {
    const r = block.getBoundingClientRect();
    if (!r.height) continue;
    const classes = block.classList;

    if (classes.contains("mdb-hr")) { bar(px(r.left), py(r.top + r.height / 2), r.width * scaleX, 1, border, 1); continue; }

    if (classes.contains("mdb-diagram-embed")) { // a canvas: its own drawing on a card
      const f = (block.querySelector(".mdb-diagram-frame") || block).getBoundingClientRect();
      pill(px(f.left), py(f.top), f.width * scaleX, f.height * scaleY, muted, 0.13, 3);
      const svg = block.querySelector(".sk-diagram-svg svg");
      if (svg) paintDrawing(ctx, svg, [scaleX, 0, 0, scaleY, px(0), py(0)], text, repaint);
      continue;
    }
    if (classes.contains("mdb-drawing")) { // its own lines, so it can be recognised
      const svg = block.querySelector(".mdb-drawing-picture svg");
      if (svg) paintDrawing(ctx, svg, [scaleX, 0, 0, scaleY, px(0), py(0)], text, repaint);
      else pill(px(r.left), py(r.top), r.width * scaleX, r.height * scaleY, muted, 0.13, 3);
      const caption = block.querySelector(".mdb-drawing-caption"), c = caption?.getBoundingClientRect();
      if (caption?.value) words(caption.value, c, { color: muted, alpha: 0.62, thick: 0.46, charWidth: 6.5, lineHeight: c.height, wrap: false });
      continue;
    }
    if (classes.contains("mdb-image")) {
      const img = block.querySelector(".mdb-image-frame > img"), small = img && thumbnail(img);
      const f = (img || block.querySelector(".mdb-image-frame") || block).getBoundingClientRect();
      if (small) { ctx.globalAlpha = 1; ctx.drawImage(small, px(f.left), py(f.top), f.width * scaleX, f.height * scaleY); }
      else pill(px(f.left), py(f.top), f.width * scaleX, f.height * scaleY, muted, 0.13, 3); // not loaded yet, or broken
      continue;
    }
    if (classes.contains("mdb-table")) {
      const t = (block.querySelector("table") || block).getBoundingClientRect();
      pill(px(t.left), py(t.top), t.width * scaleX, t.height * scaleY, muted, 0.16, 2);
      const header = block.querySelector("tr");
      if (header) { const h = header.getBoundingClientRect(); pill(px(h.left), py(h.top), h.width * scaleX, h.height * scaleY, muted, 0.18, 2); }
      for (const cell of block.querySelectorAll("th, td")) {
        const c = cell.getBoundingClientRect();
        const lh = 24;
        const isHeader = cell.tagName === "TH";
        words(cell.textContent, { left: c.left + 12, top: c.top + (c.height - lh) / 2, width: c.width - 24, height: lh }, { color: isHeader ? text : muted, alpha: isHeader ? 0.8 : 0.6, thick: 0.5, charWidth: 7.5, lineHeight: lh, wrap: false });
      }
      continue;
    }
    if (classes.contains("mdb-codeblock")) {
      pill(px(r.left), py(r.top), r.width * scaleX, r.height * scaleY, muted, 0.13, 3);
      const area = block.querySelector("textarea");
      if (area) {
        const a = area.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(area).lineHeight) || 21.6;
        (area.value || "").split("\n").forEach((line, i) => {
          const lead = (line.length - line.trimStart().length) * 8.1;
          // the first word of a line (keyword, call) is tinted, the rest stays quiet: reads like highlighted code
          words(line, { left: a.left + 16 + lead, top: a.top + 12 + i * lh, width: a.width - 32 - lead, height: lh }, { color: (n) => (n === 0 ? accent : muted), alpha: 0.8, thick: 0.55, charWidth: 8.1, lineHeight: lh, wrap: false });
        });
      }
      continue;
    }

    const heading = block.querySelector(".mdt-h");
    const edit = heading || block.querySelector(".mdb-edit");
    if (!edit) continue;
    const e = edit.getBoundingClientRect();
    const style = getComputedStyle(edit);
    const fontSize = parseFloat(style.fontSize) || 16;
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.75;
    if (classes.contains("mdb-quote")) pill(px(r.left), py(r.top), 2.5, r.height * scaleY, accent, 0.85, 1.2);
    const mark = classes.contains("mdb-li") ? block.querySelector('input[type="checkbox"], .mdt-marker') : null;
    if (mark) {
      const m = mark.getBoundingClientRect();
      const cx = px(m.left + m.width / 2), cy = py(e.top + lineHeight / 2);
      if (mark.tagName === "INPUT") pill(cx - 2.2, cy - 2.2, 4.4, 4.4, accent, mark.checked ? 0.9 : 0.4, 1.2);
      else dot(cx, cy, 1.5, accent, 0.85);
    }
    if (heading) {
      // H1 / H2 are tinted so the page's structure shows at a glance; deeper levels stay neutral.
      const level = Number(/^H(\d)$/.exec(edit.tagName)?.[1]) || 3;
      words(edit.textContent, e, level <= 2
        ? { color: accent, alpha: level === 1 ? 1 : 0.85, thick: level === 1 ? 0.9 : 0.78, charWidth: fontSize * 0.56, lineHeight }
        : { color: text, alpha: 0.85, thick: 0.68, charWidth: fontSize * 0.56, lineHeight });
    } else {
      words(edit.textContent, e, { color: muted, alpha: 0.62, thick: 0.46, charWidth: fontSize * 0.5, lineHeight });
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * VS Code style overview that lives inside the editor, on its right edge: a miniature of the whole page with a slider
 * for what is on screen. It stands in for the native scrollbar (hidden while it is open): click to jump, drag the
 * slider to scrub, scroll the wheel over it. Redraws when the text, the page size or the theme change.
 */
export default function MarkdownMinimap({ editorRef, articleRef, rootRef, version, theme }) {
  const trackRef = useRef(null);
  const canvasRef = useRef(null);
  const geoRef = useRef({ clientHeight: 0, docHeight: 0, trackHeight: 0, scaleY: 0, layout: minimapLayout({}) });
  const dragRef = useRef(null);
  const frameRef = useRef(0);
  const [view, setView] = useState({ thumbTop: 0, thumbHeight: 0, offset: 0, percent: 0, scrollable: false, cardHeight: 0 });
  const [tip, setTip] = useState(null); // { y, label }: the section under the pointer

  const measure = useCallback((redraw) => {
    const editor = editorRef.current;
    const article = articleRef.current;
    const track = trackRef.current;
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!editor || !article || !track || !canvas || !root) return;
    const docHeight = editor.scrollHeight;
    const clientHeight = editor.clientHeight;
    const trackHeight = track.clientHeight;
    const articleStyle = getComputedStyle(article);
    const contentWidth = article.getBoundingClientRect().width - (parseFloat(articleStyle.paddingLeft) || 0) - (parseFloat(articleStyle.paddingRight) || 0);
    const scaleX = minimapScaleX(contentWidth);
    const scaleY = minimapScaleY({ docHeight, scaleX });
    const layout = minimapLayout({ scrollTop: editor.scrollTop, clientHeight, docHeight, trackHeight, scaleY });
    geoRef.current = { clientHeight, docHeight, trackHeight, scaleY, layout };
    if (redraw) paint(canvas, { editor, article, root, scaleX, scaleY, width: track.clientWidth, height: Math.max(1, Math.ceil(layout.contentHeight)), repaint: () => article.dispatchEvent(new Event(DRAWING_PICTURE_EVENT)) });
    canvas.style.transform = `translateY(${-layout.offset}px)`;
    // The card is only as tall as the miniature (up to the space there is), so a short page gets a small card, not a column.
    const cardHeight = Math.round(Math.min(layout.contentHeight + 8, trackHeight));
    const next = { thumbTop: layout.thumbTop, thumbHeight: layout.thumbHeight, offset: layout.offset, percent: Math.round(layout.fraction * 100), scrollable: docHeight > clientHeight + 1, cardHeight };
    setView((prev) => (Math.abs(prev.thumbTop - next.thumbTop) < 0.25 && Math.abs(prev.thumbHeight - next.thumbHeight) < 0.25 && prev.percent === next.percent && prev.scrollable === next.scrollable && prev.cardHeight === next.cardHeight ? prev : next));
  }, [editorRef, articleRef, rootRef]);

  const schedule = useCallback((redraw) => {
    if (frameRef.current) { if (redraw) frameRef.current = -1; return; }
    frameRef.current = redraw ? -1 : 1;
    window.requestAnimationFrame(() => {
      const full = frameRef.current === -1;
      frameRef.current = 0;
      measure(full);
    });
  }, [measure]);

  // Text, block types or the theme changed: repaint the miniature.
  useLayoutEffect(() => { schedule(true); }, [version, theme, schedule]);

  useEffect(() => {
    const editor = editorRef.current;
    const article = articleRef.current;
    const track = trackRef.current;
    if (!editor) return undefined;
    const onScroll = () => schedule(false);
    const onResize = () => schedule(true);
    editor.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    article?.addEventListener(DRAWING_PICTURE_EVENT, onResize);
    article?.addEventListener("load", onResize, true); // its images; "load" does not bubble
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (observer) { [editor, article, track].forEach((el) => el && observer.observe(el)); }
    document.fonts?.ready?.then(() => schedule(true)).catch(() => {});
    schedule(true);
    return () => {
      editor.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      article?.removeEventListener(DRAWING_PICTURE_EVENT, onResize);
      article?.removeEventListener("load", onResize, true);
      observer?.disconnect();
    };
  }, [editorRef, articleRef, schedule]);

  const localY = (event) => event.clientY - trackRef.current.getBoundingClientRect().top;
  const layoutFor = (scrollTop) => minimapLayout({ ...geoRef.current, scrollTop });
  const onPointerDown = (event) => {
    const editor = editorRef.current;
    if (event.button !== 0 || !editor) return;
    event.preventDefault(); // keep the caret where it was in the page
    const y = localY(event);
    const now = geoRef.current.layout;
    let grab;
    if (hitsThumb(y, now)) grab = y - now.thumbTop;
    else {
      const to = scrollTopForPoint(y, now);
      editor.scrollTop = to;
      const after = layoutFor(to);
      grab = Math.min(Math.max(y - after.thumbTop, 0), after.thumbHeight);
    }
    dragRef.current = grab;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  /** The last heading at or above the page position under the pointer, so hovering the strip names the section. */
  const sectionAt = (y) => {
    const editor = editorRef.current;
    const article = articleRef.current;
    const { layout } = geoRef.current;
    if (!editor || !article || !(layout.scaleY > 0)) return "";
    const pageY = (y + layout.offset) / layout.scaleY;
    const editorTop = editor.getBoundingClientRect().top;
    let label = "";
    for (const h of article.querySelectorAll(".mdt-h")) {
      if (h.getBoundingClientRect().top - editorTop + editor.scrollTop > pageY) break;
      label = h.textContent.trim() || label;
    }
    return label;
  };
  const onPointerMove = (event) => {
    const editor = editorRef.current;
    if (!editor) return;
    if (dragRef.current === null) {
      const y = localY(event);
      const label = sectionAt(y);
      setTip(label ? { y, label } : null);
      return;
    }
    setTip(null);
    editor.scrollTop = scrollTopForThumbTop(localY(event) - dragRef.current, geoRef.current.layout);
  };
  const stopDrag = (event) => { dragRef.current = null; event.currentTarget.releasePointerCapture?.(event.pointerId); };
  const onWheel = (event) => { editorRef.current?.scrollBy({ top: event.deltaY, left: 0 }); };
  const onKeyDown = (event) => {
    const editor = editorRef.current;
    if (!editor) return;
    const page = editor.clientHeight * 0.9;
    const move = { ArrowUp: -40, ArrowDown: 40, PageUp: -page, PageDown: page }[event.key];
    if (move !== undefined) { event.preventDefault(); editor.scrollBy({ top: move }); }
    else if (event.key === "Home") { event.preventDefault(); editor.scrollTo({ top: 0 }); }
    else if (event.key === "End") { event.preventDefault(); editor.scrollTo({ top: editor.scrollHeight }); }
  };

  return (
    <aside className={`mdt-minimap${view.scrollable ? " is-scrollable" : ""}`} style={{ width: MINIMAP_WIDTH }} aria-label="Page minimap" data-testid="markdown-minimap">
      <div
        ref={trackRef} className="mdt-minimap-track" role="scrollbar" aria-orientation="vertical" tabIndex={0} aria-label="Scroll the page"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={stopDrag} onPointerCancel={stopDrag} onPointerLeave={() => setTip(null)} onWheel={onWheel} onKeyDown={onKeyDown}
      >
        <div className="mdt-minimap-card" style={{ height: view.cardHeight || undefined }}>
          <canvas ref={canvasRef} className="mdt-minimap-canvas" aria-hidden="true" />
          <div className="mdt-minimap-thumb" style={{ transform: `translateY(${view.thumbTop}px)`, height: view.thumbHeight }} aria-hidden="true" />
        </div>
      </div>
      {tip && <div className="mdt-minimap-tip" style={{ top: 12 + tip.y }} aria-hidden="true">{tip.label}</div>}
    </aside>
  );
}
