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
/** For keyboard handlers: while the Dashboard covers the canvas, canvas shortcuts must leave the keys to it. */
export const isDashboardOpen = () => getSnapshot();
const getSnapshot = () => typeof document !== "undefined" && document.documentElement.getAttribute(ATTR) === "open";

export function useDashboardOpen() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

// ---------------------------------------------------------------------------
// Opening the Dashboard from anywhere in the editor.
//
// The Dashboard is the single place to browse Cloud / Postgres files. It is a
// full-screen overlay mounted by the header, so callers elsewhere in the app
// (startup chooser, native menu, cloud status bar, ...) ask for it through this
// tiny request channel instead of navigating to another URL. Open canvas tabs
// stay in memory because the page never reloads.
// ---------------------------------------------------------------------------
const REQUEST_EVENT = "sketchizi:open-dashboard";

/** `/?dashboard=1` opens the Dashboard on load (deep link, OAuth return, legacy bookmarks). */
export const DASHBOARD_QUERY_PARAM = "dashboard";
export const DASHBOARD_RETURN_URL = `/?${DASHBOARD_QUERY_PARAM}=1`;

export function requestOpenDashboard() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(REQUEST_EVENT));
}

/** Subscribes to open requests. Returns the unsubscribe function. */
export function subscribeDashboardRequests(handler) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(REQUEST_EVENT, handler);
  return () => window.removeEventListener(REQUEST_EVENT, handler);
}

/** True for the retired standalone `/workspace` page URL (and anything beneath it). */
export function isLegacyWorkspacePath(pathname) {
  return typeof pathname === "string" && /^\/workspace(?:\/|$)/.test(pathname);
}

/**
 * Reads and removes the `?dashboard=1` deep-link marker so a refresh does not
 * reopen the Dashboard. Returns true when the marker was present.
 */
export function consumeDashboardDeepLink() {
  if (typeof window === "undefined") return false;
  const url = new URL(window.location.href);
  if (url.searchParams.get(DASHBOARD_QUERY_PARAM) !== "1") return false;
  url.searchParams.delete(DASHBOARD_QUERY_PARAM);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  return true;
}
