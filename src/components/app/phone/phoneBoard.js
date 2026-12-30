import { useEffect, useRef, useSyncExternalStore } from "react";

/** A System Design tab draws with the same row as every canvas, but adds parts and tests them: it tells the row what to show here. */
let board = null;
const listeners = new Set();
const set = (next) => { board = next; listeners.forEach((listener) => listener()); };
export const usePhoneBoard = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => board);

/** `config`: { parts: [{id,label,icon}], onAdd(id), more: [{icon,label,hint,run,disabled}], test: {on,ready,run} | null }. `key` says when it changed. */
export function useOfferPhoneBoard(config, key) {
  const latest = useRef(config);
  latest.current = config;
  const active = Boolean(config);
  useEffect(() => {
    if (!active) return undefined;
    const now = latest.current;
    set({
      parts: now.parts,
      onAdd: (id) => latest.current?.onAdd(id),
      more: now.more.map((item, index) => ({ ...item, run: () => latest.current?.more[index]?.run() })),
      test: now.test && { ...now.test, run: () => latest.current?.test?.run() },
    });
    return undefined;
  }, [active, key]);
  useEffect(() => (active ? () => set(null) : undefined), [active]);
}
