// Single place that decides whether the account is at its cloud-diagram cap.
//
// /limits reports { admin, diagramCount, diagramLimit }. Free accounts get a finite cap. A missing
// diagramLimit keeps the historical default of 3. An explicit null, a negative number or a non-finite
// value (Infinity) means "no cap", so a higher plan is never blocked by a client-side fallback.

export const DEFAULT_DIAGRAM_LIMIT = 3;

export function resolveDiagramLimit(limits) {
  if (!limits || limits.admin) return Infinity;
  const raw = limits.diagramLimit;
  if (raw === undefined) return DEFAULT_DIAGRAM_LIMIT;
  if (raw === null) return Infinity;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return Infinity;
  return Math.floor(value);
}

export function isAtDiagramLimit(limits) {
  if (!limits) return false;
  const limit = resolveDiagramLimit(limits);
  return Number.isFinite(limit) && Number(limits.diagramCount || 0) >= limit;
}

export function diagramLimitMessage(limits, action = "creating another") {
  const limit = resolveDiagramLimit(limits);
  const cap = Number.isFinite(limit) ? limit : DEFAULT_DIAGRAM_LIMIT;
  return `You can save up to ${cap} diagrams in Cloud Workspace. Delete a diagram before ${action}.`;
}

/** Friendly text for a server-side diagram_limit_reached error (payload carries requiredRole / currentRole). */
export function describeDiagramLimitError(payload) {
  const base = typeof payload?.error === "string" && payload.error
    ? payload.error
    : "Your Cloud Workspace diagram limit has been reached.";
  const required = typeof payload?.requiredRole === "string" ? payload.requiredRole.toLowerCase() : "";
  const current = typeof payload?.currentRole === "string" ? payload.currentRole.toLowerCase() : "";
  if (/upgrade|\bpro\b/i.test(base)) return base; // the server text already explains the upgrade
  if (required && current && required !== current) return `${base} Upgrade from ${current.toUpperCase()} to ${required.toUpperCase()} for more diagrams.`;
  if (required && !current) return `${base} ${required.toUpperCase()} is required for more diagrams.`;
  return base;
}
