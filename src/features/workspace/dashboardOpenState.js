import { useSyncExternalStore } from "react";

// The Postgres Workspace Dashboard lives in the header tree while the canvas
// (and its primary dock) lives elsewhere. This tiny store lets the canvas know
// the dashboard is open so it can unmount the floating dock underneath it.
const ATTR = "data-sketchizi-dashboard";
const EVENT = "sketchizi:dashboard-open-change";

export function setDashboardOpen(open) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (open) root.setAttribute(ATTR, "open"); else root.removeAttribute(ATTR);
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (callback) => {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
};
const getSnapshot = () => typeof document !== "undefined" && document.documentElement.getAttribute(ATTR) === "open";

export function useDashboardOpen() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
