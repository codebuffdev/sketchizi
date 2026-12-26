import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fetchCurrentUser, fetchCurrentUserWhenAwake, invalidateCurrentUserCache } from "../src/features/auth/authClient.js";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

test("service worker bypasses authentication, AI, and Workspace API cache handling", async () => {
  const source = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
  assert.match(source, /"\/api\/auth"/);
  assert.match(source, /"\/api\/ai"/);
  assert.match(source, /"\/api\/workspace"/);
  assert.match(source, /Personalized APIs must always reach the network/);
  assert.match(source, /Never cache sessions,[\s\S]*?diagram context/);
});

test("auth client uses same-origin endpoints and does not persist credentials", async () => {
  const source = await readFile(new URL("../src/features/auth/authClient.js", import.meta.url), "utf8");
  assert.match(source, /"\/api\/auth\/me"/);
  assert.match(source, /"\/api\/auth\/logout"/);
  assert.match(source, /"\/api\/auth\/providers"/);
  assert.match(source, /startGitHubSignIn/);
  assert.match(source, /credentials: "same-origin"/);
  assert.doesNotMatch(source, /localStorage|sessionStorage/);
});


test("concurrent auth checks share one request and one caller can cancel independently", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  let resolveResponse;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url) === "/api/ai/warmup") return jsonResponse({ status: "UP" });
    assert.equal(String(url), "/api/auth/me");
    assert.equal(options.credentials, "same-origin");
    requests += 1;
    return new Promise((resolve) => { resolveResponse = resolve; });
  };
  invalidateCurrentUserCache();
  try {
    const cancelledCaller = new AbortController();
    const first = fetchCurrentUser(cancelledCaller.signal);
    const second = fetchCurrentUser();
    cancelledCaller.abort();
    await assert.rejects(first, (error) => error.name === "AbortError");
    for (let attempt = 0; attempt < 10 && !resolveResponse; attempt += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(requests, 1);

    resolveResponse(jsonResponse({ authenticated: true, user: { id: "account-1", name: "Test" } }));
    assert.deepEqual(await second, { authenticated: true, user: { id: "account-1", name: "Test" } });
    assert.deepEqual(await fetchCurrentUser(), { authenticated: true, user: { id: "account-1", name: "Test" } });
    assert.equal(requests, 1, "the warm in-memory cache should avoid a second fetch");
  } finally {
    invalidateCurrentUserCache();
    globalThis.fetch = originalFetch;
  }
});

test("auth status cache can be invalidated after an authentication change", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async (url) => {
    if (String(url) === "/api/ai/warmup") return jsonResponse({ status: "UP" });
    requests += 1;
    return jsonResponse({ authenticated: false, user: null }, 401);
  };
  invalidateCurrentUserCache();
  try {
    await fetchCurrentUser();
    await fetchCurrentUser();
    assert.equal(requests, 1, "anonymous status should be briefly cached");
    invalidateCurrentUserCache();
    await fetchCurrentUser();
    assert.equal(requests, 2, "an auth change must force a fresh status lookup");
  } finally {
    invalidateCurrentUserCache();
    globalThis.fetch = originalFetch;
  }
});

test("AI Ask marks authentication before waiting for conversation creation", async () => {
  const source = await readFile(new URL("../src/features/ai/AiAskPanel.jsx", import.meta.url), "utf8");
  const authenticatedIndex = source.indexOf('setAuth({ status: "authenticated", user, error: "" });');
  const conversationIndex = source.indexOf("ensureConversation(user.id).catch(() => {});");
  assert.notEqual(authenticatedIndex, -1);
  assert.notEqual(conversationIndex, -1);
  assert.ok(authenticatedIndex < conversationIndex, "authenticated UI should render before conversation initialization finishes");
  assert.match(source, /aiApiRequestWithTimeout\("\/conversations"[\s\S]*?12000\)/);
});


test("auth status timeout allows for a Render cold start instead of failing after eight seconds", async () => {
  const source = await readFile(new URL("../src/features/auth/authClient.js", import.meta.url), "utf8");
  assert.match(source, /AUTH_CHECK_TIMEOUT_MS = 12_000/);
  assert.match(source, /Promise\.race\(\[check, timeout\]\)/);
  const authCheck = source.slice(source.indexOf("async function requestCurrentUser()"), source.indexOf("export function fetchCurrentUser"));
  assert.doesNotMatch(authCheck, /ensureBackendReady|\/api\/ai\/warmup/);
  assert.match(source, /AUTHENTICATED_CACHE_MS = 60_000/);
});

test("header exposes a status retry when authentication lookup is unavailable", async () => {
  const source = await readFile(new URL("../src/features/auth/AuthenticationControl.jsx", import.meta.url), "utf8");
  assert.match(source, /const retryAuthStatus = async \(\) =>/);
  assert.match(source, /invalidateCurrentUserCache\(\);[\s\S]*fetchCurrentUser\(\)/);
  assert.match(source, /auth\.status === "unavailable" && <button[^>]*onClick=\{retryAuthStatus\}/);
});


test("a successful authentication check clears a stale OAuth login error", async () => {
  const source = await readFile(new URL("../src/features/auth/AuthenticationControl.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(authenticated\) setLoginError\(""\)/);
  assert.match(source, /const handleGoogleSignIn = async \(\) => \{[\s\S]*?setLoginError\(""\);[\s\S]*?await startGoogleSignIn/);
});


test("stale OAuth errors are invalidated, cleared on confirmed auth, and hidden for authenticated users", async () => {
  const source = await readFile(new URL("../src/features/auth/AuthenticationControl.jsx", import.meta.url), "utf8");
  assert.match(source, /if \(returnedFromLoginFailure\) \{[\s\S]*?invalidateCurrentUserCache\(\);/);
  assert.match(source, /useEffect\(\(\) => \{\s*if \(auth\.status === "authenticated"\) setLoginError\(""\);\s*\}, \[auth\.status\]\)/);
  assert.match(source, /loginError && auth\.status !== "authenticated" && <span className="auth-inline-error"/);
  assert.match(source, /loginError && auth\.status !== "authenticated" && <p className="auth-dialog-notice"/);
});


test("GitHub sign-in is available as a separate same-origin OAuth entry point", async () => {
  const source = await readFile(new URL("../src/features/auth/authClient.js", import.meta.url), "utf8");
  assert.match(source, /export async function startGitHubSignIn/);
  assert.match(source, /window\.location\.assign\(`\/api\/auth\/login\/github\?returnTo=/);
  assert.match(source, /export async function fetchAuthProviders/);
});

test("unconfigured authentication service 503 resolves as anonymous while real 502 outage rejects", async () => {
  const originalFetch = globalThis.fetch;
  invalidateCurrentUserCache();
  try {
    globalThis.fetch = async () => jsonResponse({ authenticated: false, error: "Authentication service is not configured." }, 503);
    assert.deepEqual(await fetchCurrentUser(), { authenticated: false, user: null });

    invalidateCurrentUserCache();
    globalThis.fetch = async () => jsonResponse({ authenticated: false, error: "Authentication gateway upstream failed." }, 502);
    await assert.rejects(fetchCurrentUser(), (error) => error.code === "auth_status_unavailable" && error.status === 502);
  } finally {
    invalidateCurrentUserCache();
    globalThis.fetch = originalFetch;
  }
});


test("a sleeping backend is waited for and the sign-in check then answers by itself", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let awake = false;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url) === "/api/ai/warmup") { awake = true; return jsonResponse({ ready: true }); }
    return awake ? jsonResponse({ authenticated: true, user: { id: "u1" } }) : jsonResponse({ error: "Authentication service is temporarily unavailable." }, 502);
  };
  invalidateCurrentUserCache();
  try {
    let waking = 0;
    const result = await fetchCurrentUserWhenAwake({ onWaking: () => { waking += 1; } });
    assert.equal(result.user.id, "u1");
    assert.equal(waking, 1);
    assert.deepEqual(calls, ["/api/auth/me", "/api/ai/warmup", "/api/auth/me"]);
  } finally {
    invalidateCurrentUserCache();
    globalThis.fetch = originalFetch;
  }
});

test("a check that failed for another reason is not mistaken for a sleeping backend", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return jsonResponse({ error: "no" }, 500); };
  invalidateCurrentUserCache();
  try {
    await assert.rejects(fetchCurrentUserWhenAwake({ onWaking: () => assert.fail("not asleep") }), (error) => error.status === 500);
    assert.deepEqual(calls, ["/api/auth/me"]);
  } finally {
    invalidateCurrentUserCache();
    globalThis.fetch = originalFetch;
  }
});
