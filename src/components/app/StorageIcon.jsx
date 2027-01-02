import { useEffect, useRef, useState } from "react";
import { onCanvasTabsSaved } from "../../persistence.js";

const SHAPES = {
  browser: ["M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 9h18", "M12 11.8v2.3M12 16.4h.01", "m8.8 14 2.3 2.2 4.2-4.4"],
  cloud: ["M7 19h10a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.2 9.9 4.6 4.6 0 0 0 7 19Z", "M12 10.6v3.2M12 16.4h.01", "m8.8 13.9 2.3 2.2 4.2-4.4"],
  database: ["M4 6.5v11C4 19.4 7.6 21 12 21s8-1.6 8-3.5v-11M4 6.5a8 3.3 0 1 0 16 0a8 3.3 0 1 0-16 0", "M12 12.4v3M12 18h.01", "m8.8 15 2.3 2.2 4.2-4.4"],
  files: ["M3 6h6l2 2.5h10V19H3z", "M12 11v3M12 16.4h.01", "m8.8 13.7 2.3 2.2 4.2-4.4"],
};
const PLAY_MS = 2200; // storage-icon.css plays 2.1 s
const QUIET_MS = 6000; // auto-save runs after nearly every change: one page now and then is enough

/** A new, empty canvas is written too, but there is nothing in it to save yet. */
const hasContent = (tab) => Boolean((tab.type && tab.type !== "canvas") || tab.snapshot?.elements?.length);

/** Goes up by one each time the open tab was written to where it is kept; 0 while nothing plays. Opening or switching to a tab is not a save. */
function useSaved({ tabId, place, cloudState, fileDirty }) {
  const [playing, setPlaying] = useState(0);
  const last = useRef({ at: -QUIET_MS, count: 0 });
  const before = useRef({});
  const play = useRef(() => {
    const now = performance.now();
    if (now - last.current.at < QUIET_MS) return;
    last.current = { at: now, count: last.current.count + 1 };
    setPlaying(last.current.count);
  }).current;

  useEffect(() => {
    if (place !== "browser") return undefined;
    return onCanvasTabsSaved(({ ok, changed = [] }) => { if (ok && changed.some((tab) => tab.id === tabId && hasContent(tab))) play(); });
  }, [place, tabId, play]);

  useEffect(() => {
    const was = before.current;
    before.current = { tabId, place, cloudState, fileDirty };
    if (was.tabId !== tabId || was.place !== place) { setPlaying(0); return; }
    if (place === "files" ? was.fileDirty && !fileDirty : place !== "browser" && cloudState === "saved" && ["waiting", "pending", "saving"].includes(was.cloudState)) play();
  }, [tabId, place, cloudState, fileDirty, play]);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setTimeout(() => setPlaying(0), PLAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing]);
  return playing;
}

/**
 * Where the open tab is kept: this browser, the cloud, the person's own database or a file. It has no colour while all is well;
 * `mark` is "off" (no connection), "late" (the file is older than the tab) or "bad" (not saved). A page goes in when it was saved.
 */
export default function StorageIcon({ tabId, place, mark = "", cloudState = "", fileDirty = false }) {
  const playing = useSaved({ tabId, place, cloudState, fileDirty });
  const [outline, warning, tick] = SHAPES[place];
  const saved = playing > 0 && !mark;
  return (
    <svg key={saved ? playing : 0} className={`storage-icon is-${place}${mark ? ` is-${mark}` : ""}${saved ? " is-saved-now" : ""}`} data-place={place} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={outline} />
      {place === "database" && mark !== "bad" && <path className="storage-icon-ring" d="M4 12c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5" />}
      {mark === "bad" && <path d={warning} />}
      {mark === "off" && <><path className="storage-icon-gap" d="m4 4 16 17" /><path d="m4 4 16 17" /></>}
      {saved && <><path className="storage-icon-page" d="M8.6 6.2h4.6l2.4 2.4v6.6H8.6Z" /><path className="storage-icon-tick" pathLength="10" d={tick} /></>}
    </svg>
  );
}
