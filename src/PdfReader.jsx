import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, PanelBottom, X } from 'lucide-react';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

async function paint(doc, n, targetCanvas, cssWidth, maxDpr = 2) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const scale = (cssWidth / base.width) * Math.min(window.devicePixelRatio || 1, maxDpr);
  const vp = page.getViewport({ scale });
  const off = document.createElement('canvas');
  off.width = Math.floor(vp.width);
  off.height = Math.floor(vp.height);
  const task = page.render({ canvas: off, viewport: vp });
  await task.promise;
  // draw in one go so the visible canvas never flashes blank
  targetCanvas.width = off.width;
  targetCanvas.height = off.height;
  targetCanvas.getContext('2d').drawImage(off, 0, 0);
}

function Thumb({ doc, n, ratio, active, onClick }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: '400px' });
    io.observe(wrap.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (seen && doc) paint(doc, n, canvas.current, 200, 1.5).catch(() => {});
  }, [seen, doc, n]);
  useEffect(() => {
    if (active) wrap.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [active]);
  return (
    <button ref={wrap} className={active ? 'rd-thumb is-active' : 'rd-thumb'} style={{ aspectRatio: ratio }} onClick={onClick} aria-label={`Go to page ${n}`}>
      <canvas ref={canvas} />
      <span>{String(n).padStart(2, '0')}</span>
    </button>
  );
}

export default function PdfReader({ p, onClose }) {
  const root = useRef(null);
  const stage = useRef(null);
  const canvas = useRef(null);
  const touch = useRef(null);
  const [doc, setDoc] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [progress, setProgress] = useState(0);
  const [page, setPage] = useState(1);
  const [ratio, setRatio] = useState(780 / 540);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [strip, setStrip] = useState(true);
  const [full, setFull] = useState(false);
  const [rendering, setRendering] = useState(false);

  // load document
  useEffect(() => {
    let dead = false;
    const task = pdfjs.getDocument(p.pdf);
    task.onProgress = ({ loaded, total }) => total && !dead && setProgress(loaded / total);
    task.promise
      .then(async (d) => {
        if (dead) return;
        const first = await d.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setRatio(vp.width / vp.height);
        setDoc(d);
        setStatus('ready');
      })
      .catch(() => !dead && setStatus('error'));
    return () => { dead = true; task.destroy(); };
  }, [p.pdf]);

  // body scroll lock
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // measure stage
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [status, strip]);

  const total = doc?.numPages || 0;
  const go = useCallback((n) => setPage((cur) => Math.min(Math.max(1, typeof n === 'function' ? n(cur) : n), total || 1)), [total]);

  // fit page into stage
  const maxW = Math.max(box.w - 32, 0), maxH = Math.max(box.h - 32, 0);
  const fitW = Math.min(maxW, maxH * ratio);
  const fitH = fitW / ratio;

  // render current page
  useEffect(() => {
    if (!doc || !fitW) return;
    let dead = false;
    setRendering(true);
    paint(doc, page, canvas.current, fitW).then(() => !dead && setRendering(false)).catch(() => {});
    [page + 1, page - 1].forEach((n) => n >= 1 && n <= doc.numPages && doc.getPage(n).catch(() => {}));
    return () => { dead = true; };
  }, [doc, page, Math.round(fitW)]);

  // keyboard
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { document.fullscreenElement ? document.exitFullscreen() : onClose(); }
      else if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go((c) => c + 1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go((c) => c - 1); }
      else if (e.key === 'Home') go(1);
      else if (e.key === 'End') go(total);
      else if (e.key.toLowerCase() === 'f') toggleFull();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, total, onClose]);

  useEffect(() => {
    const h = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen?.());

  const onTouchStart = (e) => { touch.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touch.current == null) return;
    const dx = e.changedTouches[0].clientX - touch.current;
    if (Math.abs(dx) > 50) go((c) => c + (dx < 0 ? 1 : -1));
    touch.current = null;
  };

  return (
    <div className="reader" ref={root} role="dialog" aria-modal="true" aria-label={`${p.title} — research paper`}>
      <header className="rd-bar">
        <div className="rd-title">
          <span>{p.id} / 06</span>
          <strong>{p.title}</strong>
        </div>
        <div className="rd-count">{status === 'ready' ? <><b>{String(page).padStart(2, '0')}</b> / {String(total).padStart(2, '0')}</> : ''}</div>
        <div className="rd-actions">
          {status === 'ready' && <>
            <a href={p.pdf} download aria-label="Download PDF" title="Download PDF"><Download size={17} /></a>
            <button onClick={() => setStrip(!strip)} aria-label="Toggle page strip" title="Page strip" className={strip ? 'on' : ''}><PanelBottom size={17} /></button>
            <button onClick={toggleFull} aria-label="Fullscreen" title="Fullscreen (F)">{full ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>
          </>}
          <button onClick={onClose} aria-label="Close" title="Close (Esc)"><X size={19} /></button>
        </div>
        <div className="rd-progress"><i style={{ width: status === 'ready' ? `${(page / total) * 100}%` : `${progress * 100}%` }} /></div>
      </header>

      {status === 'loading' && <div className="rd-state"><span className="rd-pulse" />LOADING PAPER… {progress > 0 && `${Math.round(progress * 100)}%`}</div>}
      {status === 'error' && (
        <div className="rd-state rd-missing">
          <span>PAPER NOT ADDED YET</span>
          <p>Place the PDF at <code>public{p.pdf}</code> and it will appear here automatically.</p>
        </div>
      )}

      {status === 'ready' && <>
        <div className="rd-stage" ref={stage} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className={rendering ? 'rd-page is-busy' : 'rd-page'} style={{ width: fitW, height: fitH }}>
            <canvas ref={canvas} style={{ width: '100%', height: '100%' }} />
            <button className="rd-hit rd-prev" onClick={() => go((c) => c - 1)} disabled={page === 1} aria-label="Previous page"><span><ChevronLeft size={22} /></span></button>
            <button className="rd-hit rd-next" onClick={() => go((c) => c + 1)} disabled={page === total} aria-label="Next page"><span><ChevronRight size={22} /></span></button>
          </div>
        </div>
        {strip && (
          <div className="rd-strip">
            {Array.from({ length: total }, (_, i) => (
              <Thumb key={i} doc={doc} n={i + 1} ratio={ratio} active={page === i + 1} onClick={() => go(i + 1)} />
            ))}
          </div>
        )}
        <div className="rd-hint">← → TO NAVIGATE · F FULLSCREEN · ESC TO CLOSE</div>
      </>}
    </div>
  );
}
