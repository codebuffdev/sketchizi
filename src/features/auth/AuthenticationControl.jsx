import useOnePanel from "../navigation/onePanel.js";
import { Suspense, lazy, useEffect, useState, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { fetchAuthProviders, fetchCurrentUser, fetchCurrentUserWhenAwake, fetchGitHubRepositoryConnection, invalidateCurrentUserCache, disconnectGitHubRepositoryConnection, signOut, startGitHubRepositoryConnection, startGitHubSignIn, startGoogleSignIn } from "./authClient.js";
import { ROLE_PRIVILEGES, USER_ROLES, resolveUserRole } from "../../config/privileges.js";
import { AdminBuildStrip, RolePill } from "./ProfileIdentity.jsx";
import AdminDiagnosticsModal from "../../components/AdminDiagnosticsModal.jsx";
import NotionIntegrationSettings, { takeNotionOAuthResult } from "../notion/NotionIntegrationSettings.jsx";
import { notionClient } from "../notion/notionClient.js";
import "../notion/notion-menu-status.css";

/** Reduces the server's Notion status to what the account menu shows next to "Notion". */
function describeNotionMenuStatus(state) {
  if (state.loading && !state.status) return { kind: "loading", label: "Checking…" };
  const status = state.status;
  if (!status) return null; // unreachable or signed out: show nothing rather than a wrong state
  if (!status.configured) return { kind: "unavailable", label: "Unavailable" };
  if (status.connected) return { kind: "connected", label: "Connected", title: status.workspaceName ? `Connected to ${status.workspaceName}` : "Connected" };
  if (status.needsReconnect) return { kind: "reconnect", label: "Reconnect" };
  return { kind: "connect", label: "Connect" };
}

// Admin-only and rarely opened: keep it out of the main bundle for everyone else.
const QuotaInspectorModal = lazy(() => import("../admin/quotaInspector/QuotaInspectorModal.jsx"));

const WAKING_NOTE = "The server was asleep and is starting. This can take up to two minutes; you can keep drawing.";

/**
 * `handlesAuthRequired` (default true): whether this instance opens its dialog on the global
 * "sketchizi:auth-required" event. The welcome screen mounts a second control beside the app header's,
 * and passes false so only one dialog opens.
 */
export default function AuthenticationControl({ getElementCount, handlesAuthRequired = true }) {
  const [auth, setAuth] = useState({ status: "loading", user: null, error: "" });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  useOnePanel("account", profileMenuOpen, () => setProfileMenuOpen(false));
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [quotasOpen, setQuotasOpen] = useState(false);
  // Settings → Integrations → Notion. Reopens with the result after Notion's authorization page sends the user back.
  const [notionSettings, setNotionSettings] = useState(() => {
    const result = takeNotionOAuthResult("notionSettings");
    return result ? { message: result } : null;
  });
  const [notionState, setNotionState] = useState({ status: null, loading: false });
  const [loginError, setLoginError] = useState("");
  // Keep both sign-in choices visible while provider discovery is unavailable.
  // A successful provider response below still hides any provider not configured.
  const [providers, setProviders] = useState({ google: true, github: true });
  const [busy, setBusy] = useState(false);
  const [githubConnection, setGithubConnection] = useState({ loading: false, connected: false, authorizationAvailable: false, githubLogin: "" });
  const [githubConnectionBusy, setGithubConnectionBusy] = useState(false);
  const [githubConnectionMessage, setGithubConnectionMessage] = useState("");
  const [signInContext, setSignInContext] = useState({ message: "Sign in to use account-based features. Your canvas and collaboration remain available without signing in.", returnTo: "" });

  useEffect(() => {
    const openForHost = (event) => {
      setSignInContext({
        message: event.detail?.message || "Sign in to host a collaboration. Joining an existing collaboration remains available without signing in.",
        returnTo: event.detail?.returnTo || "/?startCollaboration=1",
      });
      setDialogOpen(true);
    };
    if (handlesAuthRequired) window.addEventListener("sketchizi:auth-required", openForHost);
    // The header and the welcome screen each mount a control: when one signs out, the other re-reads the session.
    const syncFromOtherInstance = () => {
      invalidateCurrentUserCache();
      fetchCurrentUser()
        .then(({ authenticated, user }) => setAuth({ status: authenticated ? "authenticated" : "anonymous", user, error: "" }))
        .catch(() => { /* keep the current state; the focus/visibility recheck will retry */ });
    };
    window.addEventListener("sketchizi:auth-changed", syncFromOtherInstance);
    const currentUrl = new URL(window.location.href);
    const repoConnected = currentUrl.searchParams.get("githubRepoConnected");
    const repoError = currentUrl.searchParams.get("githubRepoError");
    if (repoConnected === "true") setGithubConnectionMessage("GitHub repository access connected successfully.");
    if (repoError) {
      const messages = {
        not_configured: "GitHub repository access is not configured yet.",
        authorization_denied: "GitHub repository authorization was cancelled.",
        invalid_state: "GitHub authorization could not be verified. Please try again.",
        session_expired: "Your Sketchizi session expired during GitHub authorization. Sign in again and retry.",
        github_profile_unavailable: "Could not verify the GitHub account returned by GitHub.",
        connection_failed: "Could not connect GitHub repository access. Please try again.",
        sign_in_required: "Sign in to Sketchizi before connecting GitHub repositories.",
      };
      setGithubConnectionMessage(messages[repoError] || "GitHub repository connection failed.");
    }
    if (repoConnected || repoError) {
      currentUrl.searchParams.delete("githubRepoConnected");
      currentUrl.searchParams.delete("githubRepoError");
      window.history.replaceState(window.history.state, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
    }
    const returnedAuthError = currentUrl.searchParams.get("authError");
    const returnedFromLoginFailure = returnedAuthError === "login_failed" || returnedAuthError === "github_not_configured";
    if (returnedFromLoginFailure) {
      // OAuth redirects may resume a page from the browser back/forward cache.
      // Do not let an anonymous status cached before the redirect mask a valid
      // server-managed session established during the sign-in round trip.
      invalidateCurrentUserCache();
      setLoginError(returnedAuthError === "github_not_configured" ? "GitHub sign-in is not configured yet. Please use Google or contact the Sketchizi administrator." : "Sign-in failed. Please try again.");
      currentUrl.searchParams.delete("authError");
      window.history.replaceState(window.history.state, "", currentUrl.pathname + currentUrl.search + currentUrl.hash);
    }
    const controller = new AbortController();
    fetchAuthProviders().then(setProviders).catch(() => { /* Keep Google sign-in available if provider discovery is unavailable. */ });
    fetchCurrentUserWhenAwake({ signal: controller.signal, onWaking: () => setAuth({ status: "waking", user: null, error: "" }) })
      .then(({ authenticated, user }) => {
        setAuth({ status: authenticated ? "authenticated" : "anonymous", user, error: "" });
        // An old OAuth failure flag can remain in component state after a later
        // successful sign-in. A confirmed authenticated session wins over it.
        if (authenticated) {
          setLoginError("");
        }
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setAuth({ status: "unavailable", user: null, error: error.message || "Sign-in status is temporarily unavailable. You can keep using Sketchizi." });
        }
      });
    return () => {
      controller.abort();
      window.removeEventListener("sketchizi:auth-required", openForHost);
      window.removeEventListener("sketchizi:auth-changed", syncFromOtherInstance);
    };
  }, [handlesAuthRequired]);

  useEffect(() => {
    if (auth.status !== "authenticated") {
      setGithubConnection({ loading: false, connected: false, authorizationAvailable: false, githubLogin: "" });
      return undefined;
    }
    let active = true;
    setGithubConnection((current) => ({ ...current, loading: true }));
    fetchGitHubRepositoryConnection()
      .then((connection) => { if (active) setGithubConnection({ loading: false, connected: connection.connected === true, authorizationAvailable: connection.authorizationAvailable === true, githubLogin: connection.githubLogin || "" }); })
      .catch(() => { if (active) setGithubConnection({ loading: false, connected: false, authorizationAvailable: false, githubLogin: "" }); });
    return () => { active = false; };
  }, [auth.status]);

  const handleConnectGitHubRepositories = async () => {
    if (githubConnectionBusy) return;
    setGithubConnectionBusy(true);
    setGithubConnectionMessage("");
    try { await startGitHubRepositoryConnection(window.location.pathname + window.location.search + window.location.hash); }
    catch (error) { setGithubConnectionMessage(error.message || "Could not start GitHub authorization."); setGithubConnectionBusy(false); }
  };

  const handleDisconnectGitHubRepositories = async () => {
    if (githubConnectionBusy) return;
    setGithubConnectionBusy(true);
    setGithubConnectionMessage("");
    try {
      await disconnectGitHubRepositoryConnection();
      setGithubConnection({ ...githubConnection, connected: false, githubLogin: "" });
      setGithubConnectionMessage("GitHub repository access disconnected.");
    } catch (error) { setGithubConnectionMessage(error.message || "Could not disconnect GitHub."); }
    finally { setGithubConnectionBusy(false); }
  };

  // Keep the invariant declarative as well as in the request callbacks: an
  // authenticated account must never display a stale OAuth failure banner.
  useEffect(() => {
    if (auth.status === "authenticated") setLoginError("");
  }, [auth.status]);

  useEffect(() => {
    if (!dialogOpen) return undefined;
    // Shared handler: editor shortcuts cannot take Escape first.
    return closeOnEscape(() => setDialogOpen(false));
  }, [dialogOpen]);

  useLayoutEffect(() => {
    if (!dialogOpen || typeof document === "undefined") return undefined;
    // Lock document scrolling while the body-level modal is open. Without this,
    // mobile viewport changes can scroll the focused close button into view and
    // make a fixed backdrop appear displaced from the visual viewport.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [dialogOpen]);

  useLayoutEffect(() => {
    if (!profileMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest(".auth-account-control")) return;
      setProfileMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setProfileMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    // Editor shortcuts can consume keydown before this listener is reached.
    window.addEventListener("keyup", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyDown, true);
    };
  }, [profileMenuOpen]);

  // Refresh the Notion connection whenever the account menu opens or the Notion settings close (connect/disconnect there).
  const notionSettingsOpen = Boolean(notionSettings);
  useEffect(() => {
    if (!profileMenuOpen || notionSettingsOpen || auth.status !== "authenticated") return undefined;
    const controller = new AbortController();
    setNotionState((current) => ({ ...current, loading: true }));
    notionClient.status(controller.signal)
      .then((status) => { if (!controller.signal.aborted) setNotionState({ status, loading: false }); })
      .catch((error) => { if (error?.name !== "AbortError" && !controller.signal.aborted) setNotionState({ status: null, loading: false }); });
    return () => controller.abort();
  }, [profileMenuOpen, notionSettingsOpen, auth.status]);

  const retryAuthStatus = async () => {
    invalidateCurrentUserCache();
    setAuth({ status: "loading", user: null, error: "" });
    try {
      const { authenticated, user } = await fetchCurrentUserWhenAwake({ onWaking: () => setAuth({ status: "waking", user: null, error: "" }) });
      setAuth({ status: authenticated ? "authenticated" : "anonymous", user, error: "" });
      if (authenticated) setLoginError("");
    } catch (error) {
      setAuth({ status: "unavailable", user: null, error: error.message || "Sign-in status is temporarily unavailable. You can keep using Sketchizi." });
    }
  };

  // A second tab can open while the auth backend is waking or a prior
  // status request failed. Recheck when this tab becomes active instead of
  // leaving the header stuck in "Auth unavailable" until a manual retry.
  useEffect(() => {
    if (auth.status === "authenticated") return undefined;
    let checking = false;
    const recheckWhenActive = async () => {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      invalidateCurrentUserCache();
      try {
        const { authenticated, user } = await fetchCurrentUserWhenAwake({ onWaking: () => setAuth((current) => current.status === "authenticated" ? current : { status: "waking", user: null, error: "" }) });
        setAuth({ status: authenticated ? "authenticated" : "anonymous", user, error: "" });
        if (authenticated) setLoginError("");
      } catch (error) {
        if (error.name !== "AbortError") {
          setAuth((current) => current.status === "authenticated" ? current : {
            status: "unavailable",
            user: null,
            error: error.message || "Sign-in status is temporarily unavailable. You can keep using Sketchizi.",
          });
        }
      } finally {
        checking = false;
      }
    };
    window.addEventListener("focus", recheckWhenActive);
    document.addEventListener("visibilitychange", recheckWhenActive);
    return () => {
      window.removeEventListener("focus", recheckWhenActive);
      document.removeEventListener("visibilitychange", recheckWhenActive);
    };
  }, [auth.status]);

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setLoginError("");
    setAuth((current) => ({ ...current, error: "" }));
    try {
      await startGoogleSignIn(signInContext.returnTo || undefined);
    } catch (error) {
      setAuth((current) => ({
        ...current,
        error: error.message || "Sketchizi services are starting. Please try again.",
      }));
    } finally {
      setBusy(false);
    }
  };

  const handleGitHubSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setLoginError("");
    setAuth((current) => ({ ...current, error: "" }));
    try {
      await startGitHubSignIn(signInContext.returnTo || undefined);
    } catch (error) {
      setAuth((current) => ({ ...current, error: error.message || "Sketchizi services are starting. Please try again." }));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOut();
      setAuth({ status: "anonymous", user: null, error: "" });
      window.dispatchEvent(new CustomEvent("sketchizi:auth-changed"));
    } catch (error) {
      setAuth((current) => ({ ...current, error: error.message || "Sign-out failed." }));
    } finally { setBusy(false); }
  };

  // A transformed application shell can become the containing block for
  // position: fixed. Portal to body so the backdrop and dialog are centered
  // against the actual viewport, independent of editor/header transforms.
  const accountRole = resolveUserRole(auth.user);

    const dialogHost = typeof document !== "undefined" ? document.body : null;

  return (
    <div className="auth-control-root">
      {auth.status === "loading" ? (
        <span className="auth-control-loading" role="status" aria-label="Checking sign-in status" title="Checking sign-in status">
          <span className="auth-loading-spinner" aria-hidden="true" />
        </span>
      ) : auth.status === "authenticated" ? (
        <div className="auth-account-control">
          <button
            type="button"
            className="auth-account-trigger"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            aria-label="Open account menu"
            title={auth.user?.email || auth.user?.name || "Account"}
            onClick={() => setProfileMenuOpen((open) => !open)}
          >
            {auth.user?.picture ? <img className="auth-account-avatar" src={auth.user.picture} alt="" referrerPolicy="no-referrer" /> : <span className="auth-account-avatar auth-account-avatar-fallback" aria-hidden="true">{(auth.user?.name || auth.user?.email || "U").slice(0, 1).toUpperCase()}</span>}
          </button>
          {profileMenuOpen && (
            <div className="auth-account-menu" role="menu" aria-label="Account menu">
              <div className="auth-account-menu-heading">
                <div className="auth-account-menu-name-row">
                  <strong>{auth.user?.name || "Signed in"}</strong>
                  <RolePill role={accountRole} />
                </div>
                {auth.user?.email && <span>{auth.user.email}</span>}
                <span className="auth-account-plan-summary">{ROLE_PRIVILEGES[accountRole].summary}</span>
              </div>
              {/* Hidden unless the auth backend reports GitHub repo OAuth is configured (or the user is already connected / just returned from OAuth with a message). */}
              {(githubConnection.authorizationAvailable || githubConnection.connected || githubConnectionMessage) && (
                <div className="auth-github-repository-section">
                  <strong>GitHub repositories</strong>
                  {githubConnection.loading ? <span className="auth-github-repository-status">Checking connection…</span> : githubConnection.connected ? <span className="auth-github-repository-status">Connected as @{githubConnection.githubLogin}{ROLE_PRIVILEGES[accountRole].limits.githubPublicOnly ? " · Public repo only" : ""}</span> : <span className="auth-github-repository-status">{!githubConnection.authorizationAvailable ? "Not configured" : ROLE_PRIVILEGES[accountRole].limits.githubPublicOnly ? "Public repo only" : "Not connected"}</span>}
                  {githubConnection.authorizationAvailable && !githubConnection.connected && <><span className="auth-github-repository-status">GitHub will ask you to authorize repository access, which may include private repositories. Sketchizi stores the token encrypted on its server; it is never sent to the browser.</span><button className="auth-account-menu-item" type="button" role="menuitem" onClick={handleConnectGitHubRepositories} disabled={githubConnectionBusy}>{githubConnectionBusy ? "Connecting…" : "Connect GitHub repositories"}</button></>}
                  {githubConnection.connected && <button className="auth-account-menu-item" type="button" role="menuitem" onClick={handleDisconnectGitHubRepositories} disabled={githubConnectionBusy}>{githubConnectionBusy ? "Disconnecting…" : "Disconnect GitHub"}</button>}
                  {githubConnectionMessage && <span className="auth-github-repository-status" role="status">{githubConnectionMessage}</span>}
                </div>
              )}
              <div className="auth-github-repository-section">
                <strong>Integrations</strong>
                <button className="auth-account-menu-item notion-menu-row" type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); setNotionSettings({ message: null }); }}>
                  <span className="notion-menu-text">
                    <span className="notion-menu-label">Notion</span>
                    {notionState.status?.connected && notionState.status.workspaceName ? <span className="notion-menu-workspace">{notionState.status.workspaceName}</span> : null}
                  </span>
                  {(() => {
                    const info = describeNotionMenuStatus(notionState);
                    return info ? <span className={`notion-menu-status is-${info.kind}`} data-testid="notion-menu-status" title={info.title || info.label}>{info.label}</span> : null;
                  })()}
                </button>
              </div>
              <AdminBuildStrip role={accountRole} onOpenDiagnostics={() => { setProfileMenuOpen(false); setDiagnosticsOpen(true); }} onOpenQuotas={() => { setProfileMenuOpen(false); setQuotasOpen(true); }} />
              <button className="auth-account-menu-item" type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); handleSignOut(); }} disabled={busy}>
                <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3H4.8A1.8 1.8 0 0 0 3 4.8v10.4A1.8 1.8 0 0 0 4.8 17H8" /><path d="M11 6l4 4-4 4M15 10H7" /></svg>
                <span>{busy ? "Signing out…" : "Sign out"}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <button className="auth-header-button auth-header-sign-in-icon" type="button" aria-label="Sign in" title={auth.status === "waking" ? WAKING_NOTE : auth.status === "unavailable" ? "The account server cannot be reached. Press to try again" : "Sign in"} onClick={() => { if (auth.status === "unavailable") retryAuthStatus(); setSignInContext({ message: "Sign in to use account-based features. Your canvas and collaboration remain available without signing in.", returnTo: "" }); setDialogOpen(true); }}>
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 20c.7-3.2 3.2-5 7-5s6.3 1.8 7 5" />
          </svg>
        </button>
      )}

      {loginError && auth.status !== "authenticated" && <span className="auth-inline-error" role="status">{loginError}</span>}
      {auth.error && <span className="auth-inline-error" role="status" title={auth.error}>Auth unavailable</span>}
      {auth.status === "waking" && <span className="auth-inline-error" role="status" title={WAKING_NOTE}>Waking up…</span>}
      {auth.status === "unavailable" && <button
          className="auth-header-button is-icon-only"
          type="button"
          onClick={retryAuthStatus}
          title="Retry checking your sign-in session"
          aria-label="Retry checking your sign-in session"
        >
          <svg viewBox="0 0 512 512" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d="M275 0 262 3 257 10 255 64 207 69 158 86 122 108 84 144 64 172 48 204 37 240 32 279 35 324 47 367 64 401 90 436 128 470 164 491 196 503 242 511 295 508 332 498 375 477 404 455 433 424 453 393 472 346 479 305 475 293 466 288 391 290 385 296 373 341 355 369 320 399 274 415 237 415 207 407 175 388 147 357 130 316 128 271 140 231 159 203 177 186 201 171 226 162 255 159 257 213 266 222 278 222 383 116 381 103Z" />
          </svg>
        </button>
      }
      {dialogOpen && dialogHost && createPortal(
        <div className="auth-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false); }}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">
            <button type="button" className="auth-dialog-close" aria-label="Close sign-in dialog" autoFocus onClick={() => setDialogOpen(false)}>×</button>
            <div className="auth-dialog-mark" aria-hidden="true">S</div>
            <h2 id="auth-dialog-title">Sign in to Sketchizi</h2>
            <p>{signInContext.message}</p>
            {loginError && auth.status !== "authenticated" && <p className="auth-dialog-notice" role="status">{loginError}</p>}
            {auth.error && <p className="auth-dialog-notice" role="status">{auth.error}</p>}
            {auth.status === "waking" && <p className="auth-dialog-notice" role="status">{WAKING_NOTE}</p>}
            <button className="auth-google-button" type="button" onClick={handleGoogleSignIn} disabled={busy}>
              <svg aria-hidden="true" viewBox="0 0 48 48" width="19" height="19"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 3.01 13.22l7.98 6.19C12.88 13.72 18.01 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.64 5.93c4.46-4.12 7.13-10.19 7.13-17.58Z"/><path fill="#FBBC05" d="M10.99 28.59A14.4 14.4 0 0 1 10.22 24c0-1.59.27-3.13.76-4.59L3.01 13.22A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 3.01 10.78l7.98-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.87l-7.64-5.93c-2.12 1.42-4.83 2.27-8.26 2.27-5.99 0-11.12-4.22-13.01-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
              {busy ? "Starting Sketchizi services…" : "Continue with Google"}
            </button>
            {providers.github && (
              <button className="auth-google-button auth-github-button" type="button" onClick={handleGitHubSignIn} disabled={busy}>
                <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.55.1.76-.24.76-.53v-2.08c-3.1.67-3.76-1.31-3.76-1.31-.5-1.28-1.23-1.62-1.23-1.62-1.01-.69.08-.68.08-.68 1.12.08 1.7 1.15 1.7 1.15.99 1.69 2.6 1.2 3.23.92.1-.72.39-1.2.7-1.48-2.48-.28-5.09-1.24-5.09-5.53 0-1.22.44-2.22 1.15-3-.12-.28-.5-1.42.11-2.96 0 0 .94-.3 3.05 1.14a10.6 10.6 0 0 1 5.55 0c2.11-1.44 3.05-1.14 3.05-1.14.61 1.54.23 2.68.11 2.96.72.78 1.15 1.78 1.15 3 0 4.3-2.61 5.24-5.1 5.52.4.35.75 1.03.75 2.08V22c0 .29.2.63.76.52A11.1 11.1 0 0 0 12 .9Z" /></svg>
                {busy ? "Redirecting to GitHub…" : "Continue with GitHub"}
              </button>
            )}
            <p className="auth-dialog-footnote">Sign in securely with Google or GitHub. Repository access is a separate permission.</p>
          </section>
        </div>,
        dialogHost
      )}
      {diagnosticsOpen && accountRole === USER_ROLES.ADMIN && auth.status === "authenticated" && (
        <AdminDiagnosticsModal role={accountRole} open onClose={() => setDiagnosticsOpen(false)} getElementCount={getElementCount} />
      )}
      {quotasOpen && accountRole === USER_ROLES.ADMIN && auth.status === "authenticated" && (
        <Suspense fallback={null}>
          <QuotaInspectorModal role={accountRole} open onClose={() => setQuotasOpen(false)} />
        </Suspense>
      )}
      {notionSettings && auth.status === "authenticated" && (
        <NotionIntegrationSettings
          initialMessage={notionSettings.message}
          isDarkTheme={typeof document === "undefined" || !document.querySelector(".app.theme-light")}
          onClose={() => setNotionSettings(null)}
        />
      )}
    </div>
  );
}
