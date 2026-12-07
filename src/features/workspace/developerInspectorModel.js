// Pure helpers for the Developer Studio Inspector (no React, importable by node tests).
export const DEFAULT_SIDECAR_URL = "http://localhost:8090";

export const PRIVATE_HOST_HINT = "Hosted backend routing cannot reach localhost or private LAN addresses. Use the Local Sidecar tab for local Docker Postgres, or enter a publicly reachable host.";

/** Replaces the password in a postgresql:// URI with bullets. The raw URI is never altered. */
export function maskDbUri(uri) {
  const value = String(uri || "");
  const match = value.match(/^(postgres(?:ql)?:\/\/[^:@/?#\s]*:)(.*)(@[^@/?#]*(?:[/?#].*)?)$/i);
  if (!match || !match[2]) return value;
  return `${match[1]}••••••••${match[3]}`;
}

function isPrivateHost(host) {
  return host === "localhost" || host === "0.0.0.0" || host === "::1" || host === "[::1]" || /\.local$/.test(host)
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host)
    || /^\[?f[cd][0-9a-f]{2}:/i.test(host) || /^\[?fe80:/i.test(host);
}

/** Returns an error message for unusable URIs, or "" when the URI looks valid. */
export function validateByodbUri(uri, usingSidecar) {
  const value = String(uri || "").trim();
  if (!value) return "Enter a PostgreSQL connection URI (postgresql://...).";
  if (/^jdbc:/i.test(value)) return "Use a postgresql:// URI rather than a jdbc: URL.";
  if (!/^postgres(ql)?:\/\//i.test(value)) return "The URI must start with postgresql://";
  if (/\s/.test(value)) return "The URI contains whitespace. Percent-encode special password characters (e.g., @ -> %40, # -> %23, space -> %20).";
  if (value.includes("#")) return "The URI contains an unencoded #, which starts a URL fragment. Percent-encode it in the password as %23.";
  const authority = value.replace(/^postgres(ql)?:\/\//i, "").split(/[/?]/)[0];
  if ((authority.match(/@/g) || []).length > 1) return "The credentials contain an unencoded @. Percent-encode it in the password as %40.";
  let parsed;
  try {
    parsed = new URL(value.replace(/^postgres:\/\//i, "postgresql://"));
  } catch {
    return "Could not parse the PostgreSQL URI. Check host, port, database name, and percent-encoded password characters.";
  }
  if (!parsed.hostname) return "The PostgreSQL URI is missing a host name.";
  if (isPrivateHost(parsed.hostname.toLowerCase()) && !usingSidecar) return PRIVATE_HOST_HINT;
  return "";
}

function safeDecode(v) { try { return decodeURIComponent(v); } catch { return v; } }

/** Credential-free metadata for the live URI micro-pills, or null when the URI cannot be parsed. */
export function inspectDbUri(uri) {
  const value = String(uri || "").trim();
  if (!/^postgres(ql)?:\/\//i.test(value) || /\s/.test(value)) return null;
  let parsed;
  try { parsed = new URL(value.replace(/^postgres:\/\//i, "postgresql://")); } catch { return null; }
  if (!parsed.hostname) return null;
  const host = parsed.hostname.toLowerCase();
  const sslmode = (parsed.searchParams.get("sslmode") || parsed.searchParams.get("ssl") || "").toLowerCase();
  const sslOn = Boolean(sslmode) && !["disable", "allow", "false", "0"].includes(sslmode);
  return {
    host,
    port: parsed.port || "5432",
    db: safeDecode(parsed.pathname.replace(/^\//, "")) || "—",
    ssl: sslOn ? sslmode : "off",
    sslOn,
    isPublic: !isPrivateHost(host),
  };
}

/** One-line success summary: "✓ Verified · PostgreSQL 18.7 · 142 ms". */
export function formatVerifiedLine(health) {
  const parts = ["✓ Verified"];
  if (health?.postgresVersion) parts.push(`PostgreSQL ${String(health.postgresVersion).replace(/^PostgreSQL\s+/i, "").split(/\s/)[0]}`);
  if (health?.latencyMs != null) parts.push(`${health.latencyMs} ms`);
  return parts.join(" · ");
}

export function schemaNote(health) {
  const ready = health?.schemaReady ?? health?.schemaCurrent;
  if (ready === true) return "Schema up to date";
  const missing = Array.isArray(health?.missingTables) && health.missingTables.length ? ` (${health.missingTables.join(", ")})` : "";
  return `Missing schema tables will be created on entry${missing}`;
}

export function buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri }) {
  const raw = String(err?.message || "");
  if (isSidecar) {
    return [
      raw || `Could not reach the local sidecar at ${cleanEndpoint || DEFAULT_SIDECAR_URL}.`,
      "Hint: run `docker ps` to confirm sketchizi-sidecar is up, then open the Docker Run Guide (More info & full setup guide) and check `curl http://localhost:8090/actuator/health`.",
      "If `curl` works but the browser fails, Chrome/Edge may be blocking this site from reaching localhost: click the icon left of the address bar, open Site settings, turn on `Apps on device` (Local network access), choose Allow if prompted, then reload and Test Connection again. Check the console for a `loopback` or mixed-content error.",
    ];
  }
  return [
    raw || "Could not verify connection to the external PostgreSQL target.",
    cleanDbUri
      ? "Check host/port reachability from the public internet, TLS parameters such as `?sslmode=require`, and percent-encoding of special characters in credentials."
      : "Provide a valid `postgresql://` connection URI.",
    "Local Docker database? Use the Local Sidecar tab.",
  ];
}


/** "PostgreSQL 16.4 on x86" / "16.4" -> "16"; unknown -> "". */
export function postgresMajor(health) {
  const match = String(health?.postgresVersion || "").match(/(\d+)(?:\.\d+)?/);
  return match ? match[1] : "";
}

/**
 * Footer status row. Pure so every state in the flow is testable:
 *   Ready to verify -> Testing connection... -> Connected . Postgres 16 healthy (+ "Active" once entered).
 * A failure shows the error text with the "fail" tone and never the Active badge.
 */
export function deriveConnectionStatus({ verifying = false, error = "", isVerified = false, health = null, active = false } = {}) {
  if (verifying) return { tone: "pending", label: "Testing connection...", badge: "" };
  if (error) return { tone: "fail", label: error, badge: "" };
  if (isVerified) {
    const major = postgresMajor(health);
    return { tone: "ok", label: `Connected · Postgres${major ? ` ${major}` : ""} healthy`, badge: active ? "Active ✓" : "" };
  }
  return { tone: "idle", label: "Ready to verify", badge: active ? "Active ✓" : "" };
}
