import "./tailwind.css";
// Recover open tabs when a deployment removes a lazy-loaded, hashed Vite chunk.
// This commonly happens when an editor tab stays open across a new deployment.
if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    // The payload is the import error; its message names the file, so each file gets its own retry.
    const failedAsset = String(event.payload?.message || "unknown");
    const retryKey = `sketchizi:preload-retry:${failedAsset}`;
    let alreadyRetried;
    try {
      alreadyRetried = window.sessionStorage.getItem(retryKey) === "1";
      if (!alreadyRetried) window.sessionStorage.setItem(retryKey, "1");
    } catch {
      // Without session storage we cannot guarantee a single retry.
      return;
    }
    if (alreadyRetried) return;
    event.preventDefault();
    window.location.reload();
  });
}

import React from "react";
import ReactDOM from "react-dom/client";
import "@excalidraw/excalidraw/index.css";
// Kalam (the default text font), JetBrains Mono and Zed Mono ship with the app, so text never waits on Google Fonts.
import "@fontsource/kalam/300.css";
import "@fontsource/kalam/400.css";
import "@fontsource/kalam/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "./assets/fonts/zed-mono/zed-mono.css";
import "./assets/fonts/ibm-plex-mono/ibm-plex-mono.css"; // Notebook pages
import "./styles.css";
import "./styles/window-controls-overlay.css";
import "./styles/icon-panel-v2.css";
import "./styles/icon-panel-compact.css";
import "./styles/canvas-feedback-overlays.css";
import "./styles/viewport-centered-modal.css";
import "./styles/link-picker.css";
import "./styles/grid-spotlight.css";
import "./styles/text-context-dock.css";
import "./styles/ai-ask-redesign.css";
import App from "./App.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import PhoneAccessGate from "./PhoneAccessGate.jsx";
import { installGlobalErrorHandlers } from "./logging/logger";
import { installResponsiveShell } from "./features/device/responsiveShell.js";
import OfflineStatusLayer from "./features/offline/OfflineStatusLayer.jsx";
import { startOfflineSync } from "./features/offline/startOfflineSync.js";
import { registerServiceWorker } from "./pwa/registerServiceWorker.js";
import { applyTitleBarColor } from "./features/navigation/titleBarColors.js";
import { DASHBOARD_RETURN_URL, isLegacyWorkspacePath } from "./features/workspace/dashboardOpenState.js";

// Reviews, feedback, admin and join-team pages: never needed by the editor.
const CommunityApp = React.lazy(() => import("./features/community/CommunityApp.jsx"));

installGlobalErrorHandlers();
installResponsiveShell();

// The standalone /workspace page was retired: the Dashboard is an overlay inside the
// editor. Old bookmarks, OAuth return URLs and cached links are mapped onto the
// Dashboard deep link before the app mounts, keeping any other query/hash intact.
if (typeof window !== "undefined" && isLegacyWorkspacePath(window.location.pathname)) {
  const url = new URL(window.location.href);
  const target = new URL(DASHBOARD_RETURN_URL, window.location.origin);
  url.searchParams.forEach((value, key) => { if (!target.searchParams.has(key)) target.searchParams.set(key, value); });
  window.history.replaceState(window.history.state, "", target.pathname + target.search + url.hash);
}

function RootApp() {
  const communityRoute = /^\/(reviews|feedback|admin|join-team)(?:\/|$)/.test(window.location.pathname);
  if (communityRoute) return <React.Suspense fallback={null}><CommunityApp /></React.Suspense>;
  return <PhoneAccessGate><App /></PhoneAccessGate>;
}

// Installable + opens offline (service worker), and the background replay of changes made without a connection.
registerServiceWorker();
startOfflineSync();

ReactDOM.createRoot(document.getElementById("root")).render(<ErrorBoundary><RootApp /></ErrorBoundary>);

// Offline / sync / install status lives in its own root so it can never take the editor down with it.
const offlineHost = document.createElement("div");
offlineHost.id = "offline-status-root";
document.body.appendChild(offlineHost);
ReactDOM.createRoot(offlineHost).render(<ErrorBoundary><OfflineStatusLayer /></ErrorBoundary>);

// Keep the window buttons' background in step with the app theme (used by the installed desktop app).
new MutationObserver((changes) => {
  const app = changes.map((c) => c.target).find((t) => t.classList?.contains("app"));
  if (app) applyTitleBarColor(app.classList.contains("theme-dark"));
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
