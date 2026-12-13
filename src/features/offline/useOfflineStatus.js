import { useCallback, useEffect, useState } from "react";
import { getOfflineLayer } from "./runtime.js";

const EMPTY = { scope: null, entries: [], counts: { total: 0, pending: 0, failed: 0, paused: 0, blocked: 0 } };

/** What is waiting to sync, whether the browser is online, and whether the engine is running right now. */
export function useOfflineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [running, setRunning] = useState(false);
  const [runningKey, setRunningKey] = useState("");

  const refresh = useCallback(async () => {
    const layer = getOfflineLayer();
    try {
      const scope = await layer.getScope();
      if (!scope) { setSnapshot((current) => (current.scope === null && !current.entries.length ? current : EMPTY)); return; }
      const [entries, counts] = await Promise.all([layer.outbox.list({ scope }), layer.outbox.counts(scope)]);
      setSnapshot({ scope, entries, counts });
    } catch { /* the badge is informational: never break the app */ }
  }, []);

  useEffect(() => {
    const layer = getOfflineLayer();
    refresh();
    const unsubscribe = layer.outbox.subscribe(refresh);
    const goOnline = () => { setOnline(true); refresh(); };
    const goOffline = () => { setOnline(false); refresh(); };
    const onSync = () => refresh();
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener("sketchizi:offline-sync", onSync);
    window.addEventListener("sketchizi:auth-changed", onSync);
    const readEngine = (state = layer.engine?.state()) => { setRunning(Boolean(state?.running)); setRunningKey(state?.current || ""); };
    // The engine announces when it starts/finishes an entry: "syncing" is what it is doing, not a guess from the queue.
    const unsubscribeEngine = layer.engine?.subscribe?.((state) => { readEngine(state); if (!state.running) refresh(); }) || (() => {});
    const timer = window.setInterval(() => { refresh(); readEngine(); }, 4000);
    return () => {
      unsubscribe();
      unsubscribeEngine();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("sketchizi:offline-sync", onSync);
      window.removeEventListener("sketchizi:auth-changed", onSync);
      window.clearInterval(timer);
    };
  }, [refresh]);

  return { online, running, runningKey, refresh, ...snapshot, degraded: Boolean(getOfflineLayer().store.degraded) };
}

export { describeEntryName as describeEntry } from "./syncNotices.js";
