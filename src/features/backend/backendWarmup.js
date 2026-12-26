const HEALTH_URL = "/api/ai/warmup";
const TOTAL_STARTUP_TIMEOUT_MS = 180_000; // a start took 105 seconds when it was measured
const ATTEMPT_TIMEOUT_MS = 8_000;
const RETRY_DELAY_MS = 1_200;
const READY_CACHE_MS = 15_000;

let readinessPromise = null;
let readyUntil = 0;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createWarmupError(message, code, status) {
  const error = new Error(message);
  error.code = code;
  if (status) error.status = status;
  return error;
}

async function requestHealth(deadline) {
  const remaining = Math.max(1, deadline - Date.now());
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(ATTEMPT_TIMEOUT_MS, remaining));
  try {
    const response = await fetch(HEALTH_URL, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (response.ok) return true;

    if (response.status === 503) {
      const payload = await response.clone().json().catch(() => null);
      if (payload?.code === "ai_service_not_configured") {
        throw createWarmupError(
          payload?.error || "The AI service is not configured.",
          "backend_warmup_rejected",
          response.status,
        );
      }
    }

    // Configuration, route, and authorization errors will not be fixed by waiting
    // for Render to start. Fail fast instead of leaving the user waiting for minutes.
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      throw createWarmupError(
        "Sketchizi could not reach the backend readiness endpoint. Please refresh and try again.",
        "backend_warmup_rejected",
        response.status,
      );
    }
    return false;
  } catch (error) {
    if (error?.code === "backend_warmup_rejected") throw error;
    // Network failures and per-attempt timeouts are expected while a free Render
    // service is waking. The outer loop retries them until its overall deadline.
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitUntilReady(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await requestHealth(deadline)) {
      readyUntil = Date.now() + READY_CACHE_MS;
      return { ready: true };
    }
    const remaining = deadline - Date.now();
    if (remaining > 0) await delay(Math.min(RETRY_DELAY_MS, remaining));
  }
  throw createWarmupError(
    "Sketchizi services are taking longer than expected to start. Please try again.",
    "backend_startup_timeout",
  );
}

/**
 * Wakes the shared Render backend and waits until its public health endpoint is
 * ready. Concurrent callers share one readiness loop. A short cache prevents
 * the login and AI flows from issuing duplicate probes immediately after wakeup.
 */
export function ensureBackendReady({ timeoutMs = TOTAL_STARTUP_TIMEOUT_MS, force = false } = {}) {
  if (!force && readyUntil > Date.now()) return Promise.resolve({ ready: true, cached: true });
  if (readinessPromise) return readinessPromise;

  let sharedPromise;
  sharedPromise = waitUntilReady(timeoutMs).finally(() => {
    if (readinessPromise === sharedPromise) readinessPromise = null;
  });
  readinessPromise = sharedPromise;
  return sharedPromise;
}

/** Best-effort page-load wake-up; a later user action can retry if this fails. */
export function wakeBackendOnPageLoad() {
  void ensureBackendReady().catch(() => {
    // Do not block drawing or show a startup error just because the warm-up failed.
    // Login and AI actions call ensureBackendReady again and surface actionable errors.
  });
}


const PERIODIC_WARMUP_INTERVAL_MS = 14 * 60 * 1000;
const PERIODIC_WARMUP_TIMEOUT_MS = 10_000;

/**
 * Sends a lightweight same-origin warm-up request periodically while the app is
 * mounted. This is best-effort only: browsers can suspend background timers and
 * the request cannot guarantee that a Render Free service remains awake.
 */
export function startPeriodicBackendWarmup({ intervalMs = PERIODIC_WARMUP_INTERVAL_MS } = {}) {
  let stopped = false;
  let requestInFlight = false;

  const trigger = async () => {
    if (stopped || requestInFlight) return;
    requestInFlight = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PERIODIC_WARMUP_TIMEOUT_MS);
    try {
      const response = await fetch(HEALTH_URL, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        const payload = await response.clone().json().catch(() => null);
        if (response.status === 503 && payload?.code === "ai_service_not_configured") {
          stopped = true;
          clearInterval(intervalId);
          return;
        }
        console.warn("Sketchizi backend warm-up returned HTTP", response.status);
      }
    } catch (error) {
      // Best effort: never let a warm-up failure affect the editor or collaboration.
      if (!stopped) console.warn("Sketchizi backend warm-up request failed.", error);
    } finally {
      clearTimeout(timeout);
      requestInFlight = false;
    }
  };

  void trigger();
  const intervalId = setInterval(() => { void trigger(); }, intervalMs);
  return () => {
    stopped = true;
    clearInterval(intervalId);
  };
}
