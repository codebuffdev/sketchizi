/**
 * A beat twice a second that goes on in a hidden tab. Browsers let the timers of a tab nobody has looked at for five
 * minutes run once a minute; those of a worker keep their pace. Without workers it is an ordinary interval.
 */
const BEAT = 500;
const listeners = new Set();
let stop = null;
const beat = () => [...listeners].forEach((listener) => listener());

function start() {
  const byItself = () => { const id = setInterval(beat, BEAT); return () => clearInterval(id); };
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${BEAT})`], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = () => { if (url) URL.revokeObjectURL(url); worker.onmessage = beat; beat(); };
    worker.onerror = () => { worker.terminate(); if (stop) stop = byItself(); };
    return () => worker.terminate();
  } catch { return byItself(); }
}

/** Calls `listener` at every beat; returns the function that ends it. */
export function onBeat(listener) {
  listeners.add(listener);
  if (!stop) stop = start();
  return () => { listeners.delete(listener); if (!listeners.size && stop) { stop(); stop = null; } };
}
