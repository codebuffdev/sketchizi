import { STORAGE_MODES } from "../../services/storage/storageTargets.js";

/** Status chip for a target card: which one is active, and whether the others are configured / reachable. */
export function describeTargetStatus(mode, activeMode, health, customConfigured) {
  if (mode === activeMode) return { label: "Active", tone: "active" };
  if (mode === STORAGE_MODES.CUSTOM) {
    if (!customConfigured) return { label: "Not configured", tone: "idle" };
    if (health?.status === "connected") return { label: "Configured · connected", tone: "ok" };
    if (health?.status === "unavailable") return { label: "Configured · unavailable", tone: "warn" };
    return { label: "Configured", tone: "idle" };
  }
  return { label: "Available", tone: "idle" };
}
