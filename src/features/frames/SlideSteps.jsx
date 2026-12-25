import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { canvasColorForDisplay } from "../navigation/canvasColors.js";
import { withoutComments } from "../comments/commentModel.js";
import { elementsOnFrame } from "./framePictures.js";
import { PRESENT_FIT_FACTOR, PRESENT_MAX_ZOOM } from "./frameModel.js";
import { hasSlideSteps, slideParts } from "./slideParts.js";

const FADE_MS = 220;
const MAX_PIXELS = 24e6; // of the sharper picture for a closer look
const LIVE = new Set(["embeddable", "iframe"]); // a playing video or page is not part of a picture

const onSlide = (api, frame) => withoutComments(elementsOnFrame(api.getSceneElements(), frame)).filter(({ id }) => id !== frame.id);

/**
 * How far the slide is: `advance(1 | -1)` shows or takes away a part and is false when the next slide is due. Going back
 * to a slide shows it whole, going on to one starts with its first part.
 */
export function useSlideSteps(apiRef, frame) {
  const version = apiRef.current?.getSceneElements?.() || null;
  const parts = useMemo(() => (hasSlideSteps(frame) && apiRef.current ? slideParts(onSlide(apiRef.current, frame)) : []), [apiRef, frame, version]);
  const [at, setAt] = useState({ id: null, shown: 1 });
  const backRef = useRef(false);
  const total = parts.length;
  const shown = Math.min(total, at.id === frame?.id ? at.shown : backRef.current ? total : 1);
  // Kept from the moment the slide opens, whichever way it was entered.
  useLayoutEffect(() => { if (frame) setAt((now) => (now.id === frame.id ? now : { id: frame.id, shown: backRef.current ? Infinity : 1 })); }, [frame]);
  const advance = (delta) => {
    backRef.current = delta < 0;
    if (total < 2 || (delta > 0 ? shown >= total : shown <= 1)) return false;
    setAt({ id: frame.id, shown: shown + delta });
    return true;
  };
  const restart = () => { backRef.current = false; setAt({ id: null, shown: 1 }); if (frame) setAt({ id: frame.id, shown: 1 }); };
  return { parts, shown, total, stepping: total > 1, advance, restart };
}

async function drawStep(api, frame, ids, { dark, background, scale }) {
  const { exportSceneToCanvas } = await import("../export/sceneExport.js");
  return exportSceneToCanvas({
    elements: api.getSceneElements().filter(({ id }) => id === frame.id || ids.has(id)), files: api.getFiles?.() || {}, exportingFrame: frame,
    getDimensions: (width, height) => ({ width: Math.round(width * scale), height: Math.round(height * scale), scale }),
    appState: { frameRendering: { enabled: true, clip: true, name: false, outline: false }, exportBackground: true, viewBackgroundColor: background, exportWithDarkMode: dark },
  });
}

/**
 * The slide with only its first parts, as a picture in the place of the canvas: the drawing itself is never changed, so
 * nothing is saved or sent to others. The next step is drawn ahead.
 */
export default function SlideSteps({ apiRef, frame, parts, shown, rect, isDarkTheme }) {
  const hostRef = useRef(null);
  const closeRef = useRef(null);
  const drawnRef = useRef({ key: "", steps: new Map() });
  const [view, setView] = useState(() => [window.innerWidth, window.innerHeight]);
  const api = apiRef.current;
  const background = /^#[\da-f]{6}$/i.test(api?.getAppState().viewBackgroundColor) ? api.getAppState().viewBackgroundColor : "#ffffff";
  const elements = onSlide(api, frame);
  // With everything on it, a slide with a video is the canvas itself again.
  const live = shown >= parts.length && elements.some(({ type }) => LIVE.has(type));
  const scale = Math.min((view[0] * PRESENT_FIT_FACTOR) / frame.width, (view[1] * PRESENT_FIT_FACTOR) / frame.height, PRESENT_MAX_ZOOM) * (window.devicePixelRatio || 1);
  const key = [frame.id, isDarkTheme, background, scale, ...elements.map(({ id, version }) => `${id}.${version}`)].join();

  useEffect(() => {
    const resize = () => setView([window.innerWidth, window.innerHeight]);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useLayoutEffect(() => {
    const app = document.querySelector(".app");
    if (live) return undefined;
    app?.setAttribute("data-slide-steps", "true");
    return () => app?.removeAttribute("data-slide-steps");
  }, [live]);

  useEffect(() => {
    let stopped = false;
    if (drawnRef.current.key !== key) drawnRef.current = { key, steps: new Map() };
    const { steps } = drawnRef.current;
    const step = (count) => {
      if (count < 1 || count > parts.length) return null;
      if (!steps.has(count)) steps.set(count, drawStep(api, frame, new Set(parts.slice(0, count).flat()), { dark: isDarkTheme, background, scale }).catch(() => null));
      return steps.get(count);
    };
    void (async () => {
      const canvas = await step(shown);
      const host = hostRef.current;
      if (stopped || !host) return;
      if (canvas && host.lastElementChild !== canvas) {
        const before = [...host.children].filter((child) => child !== canvas);
        host.append(canvas);
        const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        const fade = before.length && !calm ? canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" }) : null;
        const clear = () => { if (host.lastElementChild === canvas) for (const child of before) child.remove(); };
        if (fade) fade.finished.then(clear, () => {}); else clear();
      }
      for (const count of steps.keys()) if (Math.abs(count - shown) > 1) steps.delete(count);
      await step(shown + 1);
      if (!stopped) void step(shown - 1);
    })();
    return () => { stopped = true; };
    // `key` stands for the frame, what is on it and how it is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, shown, parts.length]);

  // A closer look gets a sharper picture once the zoom rests; until then the one there is grows with the slide.
  const closer = Math.round(((rect?.width || 0) / frame.width / (scale / (window.devicePixelRatio || 1))) * 10) / 10;
  useEffect(() => { closeRef.current?.replaceChildren(); }, [key, shown]);
  useEffect(() => {
    if (closer <= 1.2) { closeRef.current?.replaceChildren(); return undefined; }
    const sharper = scale * Math.min(closer, Math.sqrt(MAX_PIXELS / (frame.width * frame.height * scale * scale)));
    if (sharper <= scale * 1.1) return undefined;
    let stopped = false;
    const timer = window.setTimeout(() => {
      drawStep(api, frame, new Set(parts.slice(0, shown).flat()), { dark: isDarkTheme, background, scale: sharper })
        .then((canvas) => { if (!stopped) closeRef.current?.replaceChildren(canvas); }, () => {});
    }, 180);
    return () => { stopped = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, shown, closer]);

  if (live || !rect) return null;
  return <div className="sk-slide-steps" data-testid="slide-steps" data-shown={shown} style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, background: canvasColorForDisplay(background, isDarkTheme) }}><div ref={hostRef} /><div ref={closeRef} /></div>;
}
