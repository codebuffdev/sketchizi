/**
 * The one place the service worker is registered (it used to be registered from two unrelated modules).
 * Idempotent. Reports lifecycle moments as window events so the UI can show "ready for offline" / "new version":
 *   sketchizi:pwa  { type: "offline-ready" | "update-ready" | "update-activated" }
 */
const UPDATE_CHECK_MS = 60 * 60 * 1000;
const WARM_FLAG = "sketchizi.sw.warmed";

let registrationPromise = null;

const announce = (type) => {
  try { window.dispatchEvent(new CustomEvent("sketchizi:pwa", { detail: { type } })); } catch { /* ignore */ }
};

export function registerServiceWorker({ log = () => {} } = {}) {
  if (registrationPromise) return registrationPromise;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);

  registrationPromise = (async () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let registration;
    try {
      // `updateViaCache: "none"` makes the browser fetch service-worker.js itself fresh, so a deployment is noticed.
      registration = await navigator.serviceWorker.register("/service-worker.js", { scope: "/", updateViaCache: "none" });
    } catch (error) {
      log(error);
      registrationPromise = null;
      return null;
    }

    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state !== "installed") return;
        announce(navigator.serviceWorker.controller ? "update-ready" : "offline-ready");
      });
    });

    let reloadedForUpdate = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // The first claim after a fresh install is not an update.
      if (!hadController || reloadedForUpdate) return;
      reloadedForUpdate = true;
      announce("update-activated");
    });

    if (registration.active && !hadController) announce("offline-ready");

    // Warm code-split features once per version, when the browser is idle.
    const warm = () => {
      try {
        if (window.sessionStorage.getItem(WARM_FLAG) === "1") return;
        window.sessionStorage.setItem(WARM_FLAG, "1");
      } catch { /* fine without the flag */ }
      navigator.serviceWorker.ready.then((ready) => ready.active?.postMessage({ type: "WARM_CACHE" })).catch(() => {});
    };
    const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 4000));
    if (document.readyState === "complete") idle(warm); else window.addEventListener("load", () => idle(warm), { once: true });

    let lastCheck = Date.now();
    const check = () => { lastCheck = Date.now(); registration.update().catch(() => {}); };
    window.setInterval(check, UPDATE_CHECK_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck > 10 * 60 * 1000) check();
    });
    return registration;
  })();
  return registrationPromise;
}

/** Applies a waiting worker (the new version) and reloads once it has taken over. */
export async function applyServiceWorkerUpdate() {
  const registration = await navigator.serviceWorker?.getRegistration?.();
  const waiting = registration?.waiting;
  if (!waiting) { window.location.reload(); return; }
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
  waiting.postMessage({ type: "SKIP_WAITING" });
}
