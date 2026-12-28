import { useSyncExternalStore } from "react";

const query = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 767.98px)") : null;
const subscribe = (listener) => { query?.addEventListener("change", listener); return () => query?.removeEventListener("change", listener); };

/** A phone, or a window as narrow as one. */
export const useNarrowPage = () => useSyncExternalStore(subscribe, () => Boolean(query?.matches), () => false);
