import { useCallback, useEffect, useState } from "react";
import { getOfflineLayer } from "./runtime.js";

const EMPTY = { scope: null, entries: [], counts: { total: 0, pending: 0, failed: 0, paused: 0 } };

/** What is waiting to sync, whether the browser is online, and whether the engine is running right now. */
export function useOfflineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const [snapshot, setSnapshot] = useState(EMPTY);
  const [running, setRunning] = useState(false);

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
    const timer = window.setInterval(() => { refresh(); setRunning(Boolean(layer.engine?.state().running)); }, 4000);
    return () => {
      unsubscribe();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("sketchizi:offline-sync", onSync);
      window.removeEventListener("sketchizi:auth-changed", onSync);
      window.clearInterval(timer);
    };
  }, [refresh]);

  return { online, running, refresh, ...snapshot, degraded: Boolean(getOfflineLayer().store.degraded) };
}

export const describeEntry = (entry) => {
  if (entry.kind === "save") return entry.name || "Diagram";
  if (entry.kind === "create") return entry.name || "New diagram";
  return "Diagram details";
};
