const NO_CACHE = {
  "cache-control": "no-store, no-cache, must-revalidate, private",
  pragma: "no-cache",
  "x-content-type-options": "nosniff",
};

function validServiceOrigin(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) return null;
    return url;
  } catch { return null; }
}

export async function proxyByodbRequest({ request, env, targetPath }) {
  const backendOrigin = validServiceOrigin(env.AUTH_SERVICE_ORIGIN);
  if (!backendOrigin) {
    return Response.json({ error: "Backend service is not configured.", code: "service_not_configured" }, { status: 503, headers: NO_CACHE });
  }
  const incoming = new URL(request.url);
  const upstream = new URL(targetPath, backendOrigin);
  upstream.search = incoming.search;
  const headers = new Headers();
  for (const name of ["accept", "content-type", "cookie", "x-sketchizi-db-config", "x-xsrf-token", "x-csrf-token"]) {
    const val = request.headers.get(name);
    if (val) headers.set(name, val);
  }
  const init = {
    method: request.method,
    headers,
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  };
  if (!["GET", "HEAD"].includes(request.method) && request.body !== null) {
    init.body = request.body;
    init.duplex = "half";
  }
  try {
    const res = await fetch(upstream, init);
    const outHeaders = new Headers(NO_CACHE);
    const ct = res.headers.get("content-type");
    if (ct) outHeaders.set("content-type", ct);
    if (res.status === 204 || res.status === 304) return new Response(null, { status: res.status, headers: outHeaders });
    return new Response(res.body, { status: res.status, headers: outHeaders });
  } catch {
    return Response.json({ error: "Could not reach backend BYODB router.", code: "byodb_upstream_unavailable" }, { status: 502, headers: NO_CACHE });
  }
}

export async function onRequest(context) {
  const incoming = new URL(context.request.url);
  return proxyByodbRequest({ ...context, targetPath: incoming.pathname });
}
