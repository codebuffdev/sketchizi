// Cloudflare Pages gateway for the Notion integration: /api/notion/* -> the unified backend.
// Same rules as the Workspace gateway: same-origin + CSRF (cookie == header) for every mutating request, a strict
// path allow-list, JSON bodies (or a raw image for /api/notion/assets), no caching. OAuth redirects (/connect,
// /callback) pass through: Notion's own URL stays external, backend-local redirects are rewritten to this origin so
// the session cookie keeps working. Notion tokens never pass through here; they stay on the backend.

const NO_CACHE = {
  "cache-control": "no-store, no-cache, must-revalidate, private",
  pragma: "no-cache",
  "x-content-type-options": "nosniff",
  vary: "Cookie, Origin",
};

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

function validServiceOrigin(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return null;
    return url;
  } catch { return null; }
}

function backendPath(pathname) {
  const prefix = "/api/notion";
  if (!pathname.startsWith(prefix + "/")) return null;
  const suffix = pathname.slice(prefix.length);
  if (!/^[A-Za-z0-9/_-]{1,200}$/.test(suffix) || suffix.split("/").some((part) => part === "." || part === "..")) return null;
  return prefix + suffix;
}

function getCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator >= 0 && part.slice(0, separator).trim() === name) {
      const value = part.slice(separator + 1).trim();
      try { return decodeURIComponent(value); } catch { return value; }
    }
  }
  return "";
}

function validCsrf(request) {
  const cookie = getCookie(request.headers.get("cookie"), "XSRF-TOKEN");
  const header = request.headers.get("x-xsrf-token") || request.headers.get("x-csrf-token") || "";
  return Boolean(cookie && header && cookie.length === header.length && cookie === header);
}

function sameOrigin(request, incoming, env) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== incoming.origin) return false;
  if (env.PUBLIC_FRONTEND_ORIGIN) {
    try { return new URL(env.PUBLIC_FRONTEND_ORIGIN).origin === origin; } catch { return false; }
  }
  return true;
}

function jsonError(status, message, code, requestId) {
  return Response.json({ error: message, code, requestId }, { status, headers: { ...NO_CACHE, "x-request-id": requestId } });
}

export async function onRequest({ request, env }) {
  const requestId = crypto.randomUUID();
  const fail = (status, message, code) => jsonError(status, message, code, requestId);
  const incoming = new URL(request.url);
  const targetPath = backendPath(incoming.pathname);
  if (!targetPath) return fail(400, "Invalid Notion API path.", "invalid_path");
  if (!["GET", "POST", "DELETE"].includes(request.method)) return fail(405, "Method not allowed.", "method_not_allowed");

  const backendOrigin = validServiceOrigin(env.AUTH_SERVICE_ORIGIN);
  if (!backendOrigin) return fail(503, "Sketchizi backend is not configured.", "service_not_configured");

  const mutating = request.method !== "GET";
  if (mutating) {
    if (!sameOrigin(request, incoming, env)) return fail(403, "Cross-origin Notion requests are not allowed.", "origin_rejected");
    if (!validCsrf(request)) return fail(403, "The security token is missing or expired. Refresh and try again.", "csrf_rejected");
    const contentType = (request.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
    const isAssetUpload = request.method === "POST" && targetPath === "/api/notion/assets";
    if (request.body && contentType) {
      if (isAssetUpload ? !IMAGE_TYPES.includes(contentType) : contentType !== "application/json") {
        return fail(415, isAssetUpload ? "Only PNG, JPEG, GIF and WebP images can be published." : "Notion requests must use JSON.", "unsupported_media_type");
      }
    }
  }

  const upstream = new URL(targetPath, backendOrigin);
  upstream.search = incoming.search;
  const headers = new Headers();
  for (const name of ["accept", "content-type", "content-length", "x-xsrf-token", "x-csrf-token"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) headers.set("cookie", cookieHeader);
  headers.set("x-request-id", requestId);

  // Uploads and live-document syncs (which may write many blocks at Notion's rate limit) get more time.
  const uploads = request.method === "POST" && (targetPath === "/api/notion/assets" || targetPath === "/api/notion/snapshots" || targetPath === "/api/notion/live/sync");
  try {
    const init = { method: request.method, headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(uploads ? 60000 : 30000) };
    if (mutating && request.body) {
      init.body = request.body;
      init.duplex = "half";
    }
    const response = await fetch(upstream, init);
    const responseHeaders = new Headers(NO_CACHE);
    for (const name of ["content-type", "location", "set-cookie", "x-request-id"]) {
      const values = name === "set-cookie" && typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get(name)];
      for (const value of values) if (value) responseHeaders.append(name, value);
    }
    const location = responseHeaders.get("location");
    if (location) {
      try {
        const target = new URL(location, backendOrigin);
        // Keep Notion's authorization URL and the frontend URL as they are; bring backend-local redirects back here.
        if (target.origin === backendOrigin.origin) responseHeaders.set("location", `${incoming.origin}${target.pathname}${target.search}${target.hash}`);
      } catch { /* leave malformed values unchanged */ }
    }
    if (response.status === 204 || response.status === 304) return new Response(null, { status: response.status, headers: responseHeaders });
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return fail(502, "Sketchizi backend is temporarily unavailable.", "backend_unavailable");
  }
}
