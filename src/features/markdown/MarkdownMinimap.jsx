import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  MINIMAP_PAD, MINIMAP_WIDTH, hitsThumb, minimapScaleX, minimapScaleY, scrollTopForPointer, textLineBars, thumbGeometry,
} from "./minimapModel.js";

const cssVar = (el, name, fallback) => getComputedStyle(el).getPropertyValue(name).trim() || fallback;

/** Paints the whole page as a miniature: headings bright, text as grey bars, code / tables / images as blocks. */
function paint(canvas, { editor, article, root, scaleX, scaleY, width, height }) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const accent = cssVar(root, "--mdt-accent", "#7c9cff");
  const text = cssVar(root, "--mdt-text", "#e4e8ef");
  const muted = cssVar(root, "--mdt-text-2", "#8d96a6");
  const border = cssVar(root, "--mdt-border-strong", "rgba(255,255,255,.18)");

  const editorTop = editor.getBoundingClientRect().top;
  const articleRect = article.getBoundingClientRect();
  const originY = -editorTop + editor.scrollTop; // converts a viewport y into a page y
  const px = (clientX) => MINIMAP_PAD + (clientX - articleRect.left) * scaleX;
  const py = (clientY) => (clientY + originY) * scaleY;

  const bar = (x, y, w, h, color, alpha) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(w, 1), Math.max(h, 1));
  };

  const blocks = article.querySelectorAll(":scope > [data-block-id]");
  for (const block of blocks) {
    const r = block.getBoundingClientRect();
    if (!r.height) continue;
    const classes = block.classList;

    if (classes.contains("mdb-hr")) { bar(px(r.left), py(r.top + r.height / 2), r.width * scaleX, 1, border, 1); continue; }

    if (classes.contains("mdb-image")) {
      const frame = block.querySelector(".mdb-image-frame") || block;
      const f = frame.getBoundingClientRect();
      bar(px(f.left), py(f.top), f.width * scaleX, f.height * scaleY, accent, 0.35);
      continue;
    }
    if (classes.contains("mdb-table")) {
      const wrap = (block.querySelector("table") || block).getBoundingClientRect();
      bar(px(wrap.left), py(wrap.top), wrap.width * scaleX, wrap.height * scaleY, muted, 0.22);
      for (const row of block.querySelectorAll("tr")) {
        const rr = row.getBoundingClientRect();
        bar(px(rr.left), py(rr.top), rr.width * scaleX, 1, border, 1);
      }
      continue;
    }
    if (classes.contains("mdb-codeblock")) {
      bar(px(r.left), py(r.top), r.width * scaleX, r.height * scaleY, muted, 0.16);
      const area = block.querySelector("textarea");
      if (area) {
        const a = area.getBoundingClientRect();
        const lines = (area.value || "").split("\n");
        const lh = parseFloat(getComputedStyle(area).lineHeight) || 21.6;
        const cw = 8.1;
        lines.forEach((line, i) => {
          const len = line.trim().length;
          if (!len) return;
          const lead = (line.length - line.trimStart().length) * cw;
          bar(px(a.left + 16 + lead), py(a.top + 12 + i * lh + lh * 0.2), Math.min(len * cw, a.width - 32) * scaleX, lh * 0.6 * scaleY, accent, 0.7);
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
    const bars = textLineBars({ chars: (edit.textContent || "").length, boxWidth: e.width, boxHeight: e.height, lineHeight, charWidth: fontSize * (heading ? 0.58 : 0.5) });
    const quote = classes.contains("mdb-quote");
    if (quote) bar(px(r.left), py(r.top), 2, r.height * scaleY, accent, 0.8);
    const mark = classes.contains("mdb-li") ? block.querySelector('input[type="checkbox"], .mdt-marker') : null;
    if (mark) {
      const m = mark.getBoundingClientRect();
      bar(px(m.left), py(e.top + lineHeight * 0.3), Math.max(m.width * scaleX, 2), lineHeight * 0.4 * scaleY, accent, 0.8);
    }
    const color = heading ? text : muted;
    const alpha = heading ? 0.95 : 0.6;
    const thick = heading ? 0.8 : 0.5;
    for (const b of bars) {
      bar(px(e.left), py(e.top + b.line * lineHeight + lineHeight * ((1 - thick) / 2)), b.width * scaleX, lineHeight * thick * scaleY, color, alpha);
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Right-edge overview of the page, VS Code style: a miniature of every block with a slider showing what is on screen.
 * Click anywhere to jump, drag the slider to scrub. Redraws when the text, the page size or the theme change.
 */
export default function MarkdownMinimap({ editorRef, articleRef, rootRef, version, theme }) {
  const trackRef = useRef(null);
  const canvasRef = useRef(null);
  const geoRef = useRef({ scaleY: 0, clientHeight: 0, docHeight: 0 });
  const dragRef = useRef(null);
  const frameRef = useRef(0);
  const [thumb, setThumb] = useState({ top: 0, height: 0 });
  const [scrollable, setScrollable] = useState(false);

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
    const scaleX = minimapScaleX(article.getBoundingClientRect().width);
    const scaleY = minimapScaleY({ docHeight, trackHeight, scaleX });
    geoRef.current = { scaleY, clientHeight, docHeight };
    if (redraw) paint(canvas, { editor, article, root, scaleX, scaleY, width: track.clientWidth, height: trackHeight });
    const next = thumbGeometry({ scrollTop: editor.scrollTop, clientHeight, docHeight, scaleY });
    setThumb((prev) => (Math.abs(prev.top - next.top) < 0.25 && Math.abs(prev.height - next.height) < 0.25 ? prev : next));
    setScrollable(docHeight > clientHeight + 1);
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
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (observer) { [editor, article, track].forEach((el) => el && observer.observe(el)); }
    document.fonts?.ready?.then(() => schedule(true)).catch(() => {});
    schedule(true);
    return () => {
      editor.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [editorRef, articleRef, schedule]);

  const localY = (event) => event.clientY - trackRef.current.getBoundingClientRect().top;
  const scrollToPointer = (y, grab) => {
    const editor = editorRef.current;
    if (!editor) return;
    const { scaleY, clientHeight, docHeight } = geoRef.current;
    editor.scrollTop = scrollTopForPointer({ y, scaleY, clientHeight, docHeight, grab });
  };
  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); // keep the caret where it was in the page
    const y = localY(event);
    const current = thumbGeometry({ scrollTop: editorRef.current?.scrollTop || 0, ...geoRef.current });
    const grab = hitsThumb(y, current) ? y - current.top : current.height / 2;
    dragRef.current = grab;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    scrollToPointer(y, grab);
  };
  const onPointerMove = (event) => { if (dragRef.current !== null) scrollToPointer(localY(event), dragRef.current); };
  const stopDrag = (event) => { dragRef.current = null; event.currentTarget.releasePointerCapture?.(event.pointerId); };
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
    <aside className={`mdt-minimap${scrollable ? " is-scrollable" : ""}`} style={{ width: MINIMAP_WIDTH }} aria-label="Page minimap" data-testid="markdown-minimap">
      <div
        ref={trackRef} className="mdt-minimap-track" role="scrollbar" aria-orientation="vertical" tabIndex={0} aria-label="Scroll the page"
        aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.round((thumb.top / Math.max(geoRef.current.scaleY * Math.max(geoRef.current.docHeight - geoRef.current.clientHeight, 1), 1)) * 100) || 0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={stopDrag} onPointerCancel={stopDrag} onKeyDown={onKeyDown}
      >
        <canvas ref={canvasRef} className="mdt-minimap-canvas" aria-hidden="true" />
        <div className="mdt-minimap-thumb" style={{ transform: `translateY(${thumb.top}px)`, height: thumb.height }} aria-hidden="true" />
      </div>
    </aside>
  );
}
