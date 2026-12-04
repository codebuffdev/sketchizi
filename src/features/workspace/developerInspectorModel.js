// Pure helpers for the Developer Studio Inspector (no React, importable by node tests).
export const DEFAULT_SIDECAR_URL = "http://localhost:8090";

const PRIVATE_HOST_HINT = "Hosted backend routing cannot reach localhost or private LAN addresses. Use Option 2 · Local Sidecar for local Docker Postgres, or enter a publicly reachable host.";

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

/** Structured telemetry rows for a successful health probe. */
export function buildHealthSteps(health, { isSidecar, target }) {
  const schemaReady = health?.schemaReady ?? health?.schemaCurrent;
  return [
    { id: "route", state: "ok", label: isSidecar ? "Sidecar reachable" : "BYODB router reached external Postgres", detail: target },
    { id: "version", state: health?.postgresVersion ? "ok" : "warn", label: "PostgreSQL version", detail: health?.postgresVersion ? String(health.postgresVersion) : "not reported" },
    { id: "latency", state: health?.latencyMs != null ? "ok" : "warn", label: "Latency", detail: health?.latencyMs != null ? `${health.latencyMs} ms` : "not reported" },
    {
      id: "schema",
      state: schemaReady === true ? "ok" : "warn",
      label: "Schema",
      detail: schemaReady === true
        ? "Up to date"
        : `Missing tables will be created on entry${Array.isArray(health?.missingTables) && health.missingTables.length ? ` (${health.missingTables.join(", ")})` : ""}`,
    },
  ];
}

export function buildFailureHints(err, { isSidecar, cleanEndpoint, cleanDbUri }) {
  const raw = String(err?.message || "");
  if (isSidecar) {
    return [
      raw || `Could not reach the local sidecar at ${cleanEndpoint || DEFAULT_SIDECAR_URL}.`,
      "Confirm the sidecar container is running (`docker compose up -d --build`) and answers on /api/health/db.",
      "If the page is served over https, the browser may block an http://localhost sidecar; check the console for mixed-content errors.",
    ];
  }
  return [
    raw || "Could not verify connection to the external PostgreSQL target.",
    cleanDbUri
      ? "Check host/port reachability from the public internet, TLS parameters such as `?sslmode=require`, and percent-encoding of special characters in credentials."
      : "Provide a valid `postgresql://` connection URI.",
    "Local Docker database? Switch to Option 2 · Local Sidecar.",
  ];
}

