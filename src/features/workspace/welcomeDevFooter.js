// Pure view-model for the docked Developer status bar on the "Start with" welcome screen (no React, node-testable).
import { STORAGE_MODES } from "../../services/storage/storageTargets.js";

/** ":8090" for http://localhost:8090, or "" when the endpoint has no explicit port (hosted / external URI). */
export function endpointPortLabel(url) {
  const value = String(url || "").trim();
  if (!value) return "";
  try {
    // A bare "localhost:9000" parses as a URL scheme, so give scheme-less input one before reading the port.
    const port = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`).port;
    return port ? `:${port}` : "";
  } catch {
    return "";
  }
}

/**
 * @param {{ mode?: string, url?: string }} input  active storage mode + saved Custom Postgres sidecar URL
 * @returns dot tone, storage readout, CTA label and the header badge text (null unless Developer Mode is active)
 */
export function deriveWelcomeDevFooter({ mode = STORAGE_MODES.LOCAL, url = "" } = {}) {
  const connected = mode === STORAGE_MODES.CUSTOM;
  const port = endpointPortLabel(url);
  const storage = connected
    ? (port ? `Custom Postgres (${port})` : "Custom Postgres")
    : mode === STORAGE_MODES.CLOUD ? "Cloud Workspace" : "Local Browser Storage";
  return {
    connected,
    dot: connected ? "on" : "off",
    storage,
    tagline: "Go limitless with BYODB",
    cta: connected ? "Manage Dev Mode" : "Configure Dev Mode",
    badge: connected ? (port ? `Postgres ${port} Active` : "Postgres Active") : null,
    // The "open an existing remote file" card follows the active storage: dev storage while Developer Mode is connected.
    openRemote: connected
      ? { label: "Open Dev Storage", hint: port ? `Browse Postgres ${port}` : "Browse your Postgres database", icon: "database" }
      : { label: "Open Cloud File", hint: "Browse your Cloud Workspace", icon: "cloud" },
  };
}
