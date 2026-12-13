/**
 * Asks for a file name with an in-app dialog instead of the browser's blocking window.prompt().
 *
 * `requestFileName()` returns a promise that resolves to the entered name, or null when the person cancels.
 * <FileNameDialogHost /> (mounted once in App) renders the dialog. When no host is mounted — unit tests, a
 * bare module import — it falls back to window.prompt so callers never hang.
 */
let host = null;

export function registerFileNameDialogHost(handler) {
  host = handler;
  return () => { if (host === handler) host = null; };
}

export function requestFileName(options = {}) {
  if (host) return host(options);
  if (typeof window !== "undefined" && typeof window.prompt === "function") {
    return Promise.resolve(window.prompt(options.title || "File name", options.defaultValue || ""));
  }
  return Promise.resolve(null);
}
