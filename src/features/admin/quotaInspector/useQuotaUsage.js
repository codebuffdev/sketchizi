import { useCallback, useEffect, useState } from "react";
import { DEFAULT_QUOTA_RANGE, QUOTA_RANGES, normalizeUsagePayload } from "./quotaModel.js";

export const USAGE_URL = "/api/admin/usage";

/** forbidden: not an admin / signed out. unavailable: this backend has no usage endpoint. failed: anything else. */
export function classifyUsageFailure(status) {
  if (status === 401 || status === 403) return "forbidden";
  if (status === 404 || status === 405 || status === 501 || status === 502 || status === 503) return "unavailable";
  return "failed";
}

export async function fetchUsage(range, signal) {
  const safeRange = QUOTA_RANGES.includes(range) ? range : DEFAULT_QUOTA_RANGE;
  const response = await fetch(`${USAGE_URL}?range=${encodeURIComponent(safeRange)}`, {
    credentials: "include", cache: "no-store", headers: { accept: "application/json" }, signal,
  });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.kind = classifyUsageFailure(response.status);
    error.status = response.status;
    throw error;
  }
  // A static host or the Vite dev server answers unknown /api paths with index.html and a 200.
  if (!/json/i.test(response.headers.get("content-type") || "")) {
    const error = new Error("Non-JSON response");
    error.kind = "unavailable";
    error.status = response.status;
    throw error;
  }
  const data = normalizeUsagePayload(await response.json());
  if (!data.valid) {
    const error = new Error("Unexpected payload");
    error.kind = "failed";
    throw error;
  }
  return data;
}

/**
 * Loads usage only while `active`. Keeps the previous data on screen while a refresh or a range
 * change is in flight, and aborts superseded requests so a slow 30d response can't overwrite 24h.
 */
export function useQuotaUsage({ active, range }) {
  const [state, setState] = useState({ status: "loading", data: null, error: null });
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    setState((prev) => ({ status: "loading", data: prev.data, error: null }));
    fetchUsage(range, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setState({ status: "ready", data, error: null }); },
      (error) => {
        if (controller.signal.aborted || error?.name === "AbortError") return;
        setState((prev) => ({ status: "error", data: prev.data, error: { kind: error?.kind || "failed", status: error?.status ?? null } }));
      },
    );
    return () => controller.abort();
  }, [active, range, nonce]);

  return { ...state, refresh };
}

export default useQuotaUsage;
